import { test } from "node:test";
import assert from "node:assert/strict";
import { WorkspaceAnalyzer } from "../src/unit/workspace-analyzer";
import { PackageUnits } from "../src/unit/package-units";

const pass = (name: string, tags: string, includes: string[], marker: string) => [
  "        Pass",
  "        {",
  `            Name "${name}"`,
  ...(tags ? [`            Tags { "LightMode" = "${tags}" }`] : []),
  "            HLSLPROGRAM",
  ...includes.map((file) => `            #include "${file}"`),
  `            float ${marker};`,
  "            ENDHLSL",
  "        }",
];

const HOST = [
  'Shader "Test/Host"',
  "{",
  "    SubShader",
  "    {",
  ...pass("ShadowCaster", "ShadowCaster", ["A.hlsl", "B.hlsl", "E.hlsl"], "inShadow"),
  ...pass("ForwardLit", "UniversalForward", ["A.hlsl", "C.hlsl", "D.hlsl", "F.hlsl"], "inForward"),
  ...pass("Meta", "Meta", ["A.hlsl", "E.hlsl"], "inMeta"),
  ...pass("Other", "", ["C.hlsl"], "inOther"),
  "    }",
  "}",
].join("\n");

function units() {
  const analyzer = new WorkspaceAnalyzer({ fetchSource: async () => null });
  analyzer.setDocument("Assets/Host.shader", HOST);
  for (const name of ["A", "B", "C", "D", "E", "F"]) analyzer.setDocument(`Assets/${name}.hlsl`, `float from${name};`);
  return new PackageUnits(analyzer);
}

test("the unit limit evicts the least recently used profile without clearing the others", async () => {
  const analyzer = new WorkspaceAnalyzer({ fetchSource: async () => null });
  const file = "Assets/Lib.hlsl";
  analyzer.setDocument(file, "float value;");
  const units = new PackageUnits(analyzer, { maxEntries: 2 });
  const a = await units.analyze(file, ["A"]);
  const b = await units.analyze(file, ["B"]);
  assert.ok(a && b && a !== b);
  assert.equal(await units.analyze(file, ["A"]), a);
  await units.analyze(file, ["C"]);
  assert.equal(await units.analyze(file, ["A"]), a);
  assert.notEqual(await units.analyze(file, ["B"]), b);
});

test("host passes: the passes that include a header, the index rule's pick, and a chosen pass", async () => {
  const packageUnits = units();
  const shader = "Assets/Host.shader";
  const a = await packageUnits.hostPass("Assets/A.hlsl", { shader, pass: null });
  assert.deepEqual(a.choices.map((c) => [c.subShader, c.pass, c.label, c.fileCount]), [
    [0, 0, "ShadowCaster", 3],
    [0, 1, "ForwardLit (UniversalForward)", 4],
    [0, 2, "Meta", 2],
  ]);
  // A Forward pass first, even with more files.
  assert.equal(a.auto?.label, "ForwardLit (UniversalForward)");
  // No Forward pass among E's: the one with the fewest files.
  assert.equal((await packageUnits.hostPass("Assets/E.hlsl", { shader, pass: null })).auto?.label, "Meta");

  const chosen = await packageUnits.hostPass("Assets/A.hlsl", { shader, pass: { subShader: 0, pass: 2 } });
  assert.equal(chosen.active?.label, "Meta");
  // A chosen pass that does not include the header gives the auto pass.
  const stale = await packageUnits.hostPass("Assets/A.hlsl", { shader, pass: { subShader: 0, pass: 3 } });
  assert.equal(stale.active?.label, "ForwardLit (UniversalForward)");
});

test("host passes: a header is analyzed in the chosen pass, else the auto pass", async () => {
  const packageUnits = units();
  const shader = "Assets/Host.shader";
  const context = { kind: "host", shader, subShader: 0, pass: 0 };
  const markers = async (pass: { subShader: number; pass: number } | null) => {
    const [unit] = await packageUnits.unitsFor("Assets/A.hlsl", context, [], undefined, { shader, pass });
    return [...unit.unit.bound.symbols.values()].map((s) => s.name).filter((n) => n.startsWith("in"));
  };
  assert.deepEqual(await markers(null), ["inForward"]);
  assert.deepEqual(await markers({ subShader: 0, pass: 2 }), ["inMeta"]);
});
