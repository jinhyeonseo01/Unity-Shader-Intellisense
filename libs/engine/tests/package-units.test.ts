import { test } from "node:test";
import assert from "node:assert/strict";
import { WorkspaceAnalyzer } from "../src/unit/workspace-analyzer";
import { PackageUnits } from "../src/unit/package-units";
import { AnalysisCache, MiB, workspaceCacheBudget } from "../src/unit/analysis-cache";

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

test("byte pressure evicts least recently used entries and oversized entries are never retained", () => {
  const cache = new AnalysisCache<number>(64, 10);
  cache.set("a", 1, 4);
  cache.set("b", 2, 4);
  assert.equal(cache.get("a"), 1);
  assert.equal(cache.set("c", 3, 5), true);
  assert.equal(cache.get("b"), undefined);
  cache.set("oversized", 4, 11);
  assert.equal(cache.get("oversized"), undefined);
  assert.equal(cache.get("a"), 1);
  assert.equal(cache.get("c"), 3);
});

test("a project's cache categories fit within its share of the budget", () => {
  assert.deepEqual(workspaceCacheBudget(), { prefixBytes: 128 * MiB, hostBytes: 4 * MiB, analysisBytes: 256 * MiB });
  for (const bytes of [0, 32 * MiB, 120 * MiB, 4096 * MiB]) {
    const { analysisBytes, hostBytes, prefixBytes } = workspaceCacheBudget(bytes);
    assert.ok(analysisBytes >= 0 && hostBytes >= 0 && prefixBytes >= 0);
    assert.ok(analysisBytes + hostBytes + prefixBytes <= bytes);
  }
  // A larger share goes to the analyses.
  assert.equal(workspaceCacheBudget(1024 * MiB).analysisBytes, 892 * MiB);
});

test("an oversized analysis is still shared in flight and returns its full result", async () => {
  const analyzer = new WorkspaceAnalyzer({ fetchSource: async () => null });
  const file = "Assets/Large.hlsl";
  analyzer.setDocument(file, "float current;");
  const units = new PackageUnits(analyzer, { analysisBytes: 1 });
  const pending = units.analyze(file, []);
  assert.equal(units.analyze(file, []), pending);
  const first = await pending;
  assert.ok(first?.unit.bound.globals.has("current"));
  assert.notEqual(await units.analyze(file, []), first);
});

test("cooperative analysis stops only after its last waiter leaves", async () => {
  for (const keepSecond of [true, false]) {
    let reachInclude!: () => void;
    let resume!: () => void;
    const reached = new Promise<void>((resolve) => { reachInclude = resolve; });
    const paused = new Promise<void>((resolve) => { resume = resolve; });
    const analyzer = new WorkspaceAnalyzer({
      fetchSource: async () => null,
      async yieldAnalysis() { reachInclude(); await paused; },
    });
    const file = "Assets/Main.hlsl";
    analyzer.setDocument(file, '#include "Header.hlsl"\nfloat value;');
    analyzer.setDocument("Assets/Header.hlsl", "float headerValue;");
    const units = new PackageUnits(analyzer);
    let firstCurrent = true;
    let secondCurrent = true;
    const first = units.analyze(file, [], undefined, () => firstCurrent);
    await reached;
    const second = units.analyze(file, [], undefined, () => secondCurrent);
    assert.equal(first, second);
    firstCurrent = false;
    secondCurrent = keepSecond;
    resume();
    const completed = await second;
    if (keepSecond) assert.ok(completed?.unit.bound.globals.has("headerValue"));
    else assert.equal(completed, null);
  }
});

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

test("host passes rank the source Name when duplicate names have distinct outline labels", async () => {
  const shader = "Assets/Lit.shader";
  const header = "Assets/A.hlsl";
  const sources = new Map([
    [shader, [
      'Shader "Test/Lit" { SubShader {',
      ...pass("ForwardLit", "UniversalForward", ["A.hlsl", "Extra.hlsl"], "first"),
      ...pass("ForwardLit", "UniversalForward", ["A.hlsl"], "second"),
      "} }",
    ].join("\n")],
    [header, "float sharedValue;"],
    ["Assets/Extra.hlsl", "float extraValue;"],
  ]);
  const analyzer = new WorkspaceAnalyzer({
    fetchSource: async (id) => sources.get(id) ?? null,
    exists: (id) => sources.has(id),
  });
  const host = await new PackageUnits(analyzer).hostPass(header, { shader, pass: null });
  assert.deepEqual(host.choices.map(({ label, fileCount }) => [label, fileCount]), [
    ["ForwardLit (UniversalForward)", 2],
    ["ForwardLit #2 (UniversalForward)", 1],
  ]);
  assert.equal(host.auto?.pass, 1);
});
