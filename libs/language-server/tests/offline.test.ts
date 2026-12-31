import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { OfflineProject, projectsAt } from "../src/offline";
import { fixtureTree, MAIN_SHADER, unityProject } from "./fixture-tree";

const worker = fileURLToPath(new URL("../src/indexing/index-worker.ts", import.meta.url));

async function opened(t: TestContext, files: Record<string, string>): Promise<OfflineProject> {
  const root = fixtureTree(t, { ...unityProject(""), ...Object.fromEntries(Object.entries(files).map(([file, text]) => [`Assets/${file}`, text])) });
  const project = await OfflineProject.open(root, { worker, cacheDirectory: path.join(root, "cache") });
  t.after(() => project.dispose());
  assert.equal(await project.indexed(), true);
  await project.refresh();
  return project;
}

// The body starts at line 9 and has the fragment function `frag`.
const shader = (body: string, properties = "") => `Shader "Test/Own"\n{\n    Properties { ${properties} }\n    SubShader\n    {\n        Pass\n        {\n            HLSLPROGRAM\n${body}\n#pragma vertex vert\n#pragma fragment frag\nfloat4 vert(float4 p : POSITION) : SV_POSITION { return p; }\n            ENDHLSL\n        }\n    }\n}\n`;

test("a check reads all kernels, both kinds of a .urtshader, and a header in the shaders that include it", async (t) => {
  const project = await opened(t, {
    "Main.shader": MAIN_SHADER, "Lib.hlsl": "float Scaled(float x) { return x * SCALE; }\n", "Alone.hlsl": "float Alone(float x) { return x; }\n",
    "K.compute": "#pragma kernel A\n#pragma kernel B OTHER\nRWBuffer<float> r;\n#ifdef OTHER\n[numthreads(1, 1, 1)] void B() { r[0] = missing; }\n#endif\n[numthreads(1, 1, 1)] void A() { r[0] = 1; }\n",
    "R.urtshader": "#ifdef UNIFIED_RT_BACKEND_HARDWARE\nfloat hardware;\n#endif\n",
  });
  const kernels = (await project.check("Assets/K.compute"))!;
  assert.deepEqual(kernels.analyzed.map((read) => read.kernels), [["A"], ["B"]]);
  assert.deepEqual(kernels.findings.map(({ code, line, severity }) => [code, line, severity]), [["HLSL_UNRESOLVED", 5, "warning"]]);
  assert.deepEqual((await project.check("Assets/R.urtshader"))!.analyzed.map(({ backend }) => backend), ["compute", "hardware"]);
  const header = (await project.check("Assets/Lib.hlsl"))!;
  assert.deepEqual([header.findings, header.notChecked, header.analyzed[0].shader], [[], [], "Assets/Main.shader"]);
  const alone = (await project.check("Assets/Alone.hlsl"))!;
  assert.equal(alone.analyzed[0].shader, undefined);
  assert.match(alone.notChecked[0].why, /no shader of the project includes it/);
  assert.deepEqual(await project.programsWith(["Assets/Lib.hlsl"]), ["Assets/Main.shader"]);
  assert.equal(await project.check("Assets/None.shader"), null);
});

test("a fix is verified only when the problem goes and none comes", async (t) => {
  const project = await opened(t, {
    "Own.shader": shader("float Scaled(float x) { return x; }\nfloat4 frag() : SV_Target { float a = Scaeld(1); return mix(1, a, 0.5); }"),
    "Two.shader": shader("float2 Scaled(float2 x, float y) { return x; }\nfloat4 frag() : SV_Target { return Scaeld(1); }"),
  });
  const fixesOf = async (file: string, code: string) => (await project.check(file))!.findings.filter((finding) => finding.code === code).flatMap(({ fixes }) => fixes.map(({ title, verified }) => [title, verified]));
  assert.deepEqual(await fixesOf("Assets/Own.shader", "HLSL_UNRESOLVED"), [["Write 'Scaled'", true], ["Write 'lerp'", true]]);
  assert.deepEqual(await fixesOf("Assets/Two.shader", "HLSL_UNRESOLVED"), [["Write 'Scaled'", false]]);
  // The trials leave the text as it was.
  assert.equal((await project.check("Assets/Own.shader"))!.findings.length, 2);
});

test("a file that is no shader and no C# is not checked", async (t) => {
  const project = await opened(t, { "Own.shader": shader("float4 frag() : SV_Target { return 1; }"), "Own.shader.meta": "guid: 1\n", "Notes.txt": "float4 x\n" });
  assert.deepEqual((await project.check("Assets/Own.shader"))!.findings, []);
  for (const file of ["Assets/Own.shader.meta", "Assets/Notes.txt"]) assert.equal(await project.check(file), null);
});

test("a name leads to its definition, its uses and the edits of a rename", async (t) => {
  const project = await opened(t, {
    "Own.shader": shader('#pragma shader_feature_local _EDGE_ON\n#include "Lib.hlsl"\nfloat _Fade;\nfloat4 frag() : SV_Target {\n#ifdef _EDGE_ON\nreturn Scaled(_Fade);\n#endif\nreturn 0; }', '_Fade("Fade", Float) = 1'),
    "Lib.hlsl": "struct Pair\n{\n    float a; // first\n};\nfloat Scaled(float x) { return x; }\n",
    "Use.cs": 'class Use { void Start() { var m = new Material(Shader.Find("Test/Own")); m.SetFloat("_Fade", 1); m.EnableKeyword("_EDGE_ON"); } }\n',
  });
  const symbol = (await project.symbol("Pair"))!;
  assert.deepEqual(symbol.definitions.map(({ file, line, code }) => [file, line, code]), [["Assets/Lib.hlsl", 1, "struct Pair\n{\n    float a; // first\n};"]]);
  assert.deepEqual(symbol.include, { headers: ["Assets/Lib.hlsl"], needs: [], verified: true });
  assert.deepEqual((await project.symbol("ScaledTwice"))!.similar.map(({ title }) => title), ["float Scaled(float x)"]);
  assert.deepEqual((await project.symbol("vec3"))!.instead.map(({ title }) => title), ["float3"]);
  const places = (list: { file: string; line: number }[]) => list.map(({ file, line }) => `${file}:${line}`);
  assert.deepEqual(places((await project.uses("Scaled"))!.uses).sort(), ["Assets/Lib.hlsl:5", "Assets/Own.shader:14"]);
  const property = (await project.uses("_Fade"))!;
  assert.deepEqual([property.kind, places(property.uses)], ["property", ["Assets/Own.shader:3", "Assets/Own.shader:11", "Assets/Own.shader:14", "Assets/Use.cs:1"]]);

  const renamed = (await project.rename("Scaled", "Times"))!;
  assert.deepEqual([renamed.complete, places(renamed.edits).sort()], [true, ["Assets/Lib.hlsl:5", "Assets/Own.shader:14"]]);
  const keyword = (await project.rename("_EDGE_ON", "_RIM_ON"))!;
  assert.deepEqual([keyword.complete, places(keyword.edits)], [true, ["Assets/Own.shader:9", "Assets/Own.shader:13", "Assets/Use.cs:1"]]);
  // C# asks for the property by its name, which the rename of the editor refuses for.
  const refused = (await project.rename("_Fade", "_Amount"))!;
  assert.deepEqual([refused.complete, refused.edits.length], [false, 4]);
  assert.match(refused.why[0], /Use\.cs/);
  assert.match((await project.rename("Nothing", "Other"))!.why[0], /declares no Nothing/);
});

test("a line tells the keywords it needs and its function with them, and other keywords their own problems", async (t) => {
  const project = await opened(t, {
    "Own.shader": shader("#pragma multi_compile _ _A _B\n#define TWICE(x) (x * 2)\nfloat4 frag() : SV_Target\n{\n#ifdef _B\nreturn TWICE(missing);\n#endif\nreturn 0;\n}"),
  });
  const context = (await project.context("Assets/Own.shader", 14))!;
  assert.deepEqual([context.needs, context.code?.under, context.notChecked], [["_B"], ["_B"], []]);
  assert.match(context.code!.text, /return \(missing \* 2\);/);
  assert.deepEqual((await project.check("Assets/Own.shader"))!.findings, []);
  const others = await project.checkCombinations("Assets/Own.shader");
  assert.deepEqual(others.findings.map(({ code, under }) => [code, under?.changed]), [["HLSL_UNRESOLVED", ["_B"]]]);
  assert.deepEqual((await project.variants("Assets/Own.shader"))!.passes.map(({ stages }) => stages.map(({ variants }) => variants)), [["3", "3"]]);
});

test("each pass has its own keywords, those that are on and those that multiply its variants", async (t) => {
  const pass = (name: string, pragma: string) => `Pass {\nName "${name}"\nHLSLPROGRAM\n#pragma vertex vert\n#pragma fragment frag\n${pragma}\nfloat4 vert() : SV_POSITION { return 0; }\nfloat4 frag() : SV_Target { return 0; }\nENDHLSL\n}`;
  const project = await opened(t, { "Two.shader": `Shader "Test/Two" { SubShader {\n${pass("First", "#pragma multi_compile _A _B")}\n${pass("Second", "#pragma multi_compile _C _D _E")}\n} }` });
  assert.deepEqual((await project.variants("Assets/Two.shader"))!.passes.map(({ pass: name, groups }) => [name, groups.map(({ options, declared }) => [options, declared.line])]),
    [["First", [[["_A", "_B"], 7]]], ["Second", [[["_C", "_D", "_E"], 17]]]]);
  assert.deepEqual((await project.check("Assets/Two.shader"))!.analyzed.map(({ pass: name, keywords }) => [name, keywords]), [["First", ["_A"]], ["Second", ["_C"]]]);
});

test("the files are read again after a change, and other settings ask for a new project", async (t) => {
  const project = await opened(t, { "Main.shader": MAIN_SHADER, "Lib.hlsl": "float Scaled(float x) { return x * SCALE; }\n" });
  const lib = path.join(project.root, "Assets", "Lib.hlsl");
  assert.deepEqual((await project.check("Assets/Main.shader"))!.findings, []);
  fs.writeFileSync(lib, "float Twice(float x) { return x * SCALE; }\n");
  assert.equal(await project.refresh(), true);
  assert.equal(await project.indexed(), true);
  assert.deepEqual((await project.check("Assets/Main.shader"))!.findings.map(({ code }) => code), ["HLSL_UNRESOLVED"]);
  assert.equal((await project.symbol("Twice"))!.definitions.length, 1);
  fs.writeFileSync(path.join(project.root, "Packages", "manifest.json"), '{ "dependencies": { "a.b": "1.0.0" } }\n');
  assert.equal(await project.refresh(), false);
});

test("a project is found around a path, and below one that has none around it", (t) => {
  const root = fixtureTree(t, { ...unityProject("Game"), "Game/Assets/A.shader": "", "Docs/": "" });
  const game = path.join(root, "Game");
  assert.deepEqual([projectsAt(path.join(game, "Assets", "A.shader")), projectsAt(root), projectsAt(path.join(root, "Docs"))], [[game], [game], []]);
});
