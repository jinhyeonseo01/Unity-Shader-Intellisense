import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { hiddenTypes, readTypeRows, scanMaterialNames } from "../src/indexing/csharp-material-names";
import { runIndexJob } from "../src/indexing/index-job";
import { searchIndex } from "../src/indexing/index-search";
import { testProject } from "./fixture-tree";

const script = "Assets/Use.cs";
const always = () => true;
const scan = (text: string, ...others: string[]) => {
  const rows = readTypeRows(text);
  return scanMaterialNames(text, rows, hiddenTypes(rows, others.map(readTypeRows)));
};
const using = "using UnityEngine;\nusing UnityEngine.Rendering;\n";
const names = (text: string, ...others: string[]) => scan(text, ...others).map(({ name, kind, shader }) => [name, kind, shader]);
const method = (body: string, fields = "") => `${using}class C { ${fields} void F(Material given, Renderer r) { ${body} } }`;

test("calls count where the file shows that the receiver is Unity's", () => {
  assert.deepEqual(names(method([
    'given.SetFloat("_A", 1); given?.EnableKeyword("_B"); this.field.SetColor("_C", default); r.sharedMaterial.SetTexture("_D", null);',
    'block.SetVector("_E", default); Shader.PropertyToID("_F"); Shader.EnableKeyword("_G"); var k = new GlobalKeyword("_H");',
    'CoreUtils.SetKeyword(given, "_I", true); var l = new LocalKeyword(given.shader, "_J"); UnityEngine.Shader.PropertyToID("_K");',
  ].join("\n"), "Material field; readonly MaterialPropertyBlock block = new MaterialPropertyBlock();")), [
    ["_A", "property", null], ["_B", "keyword", null], ["_C", "property", null], ["_D", "property", null],
    ["_E", "property", null], ["_F", "property", null], ["_G", "globalKeyword", null], ["_H", "globalKeyword", null],
    ["_I", "keyword", null], ["_J", "keyword", null], ["_K", "property", null],
  ]);
  assert.deepEqual(names('class C { void F(global::UnityEngine.Material m) { m.SetFloat("_A", 1); } }'), [["_A", "property", null]]);
  // Code in a namespace sees the types of the namespaces around it.
  assert.equal(names('namespace UnityEngine.Tools { class C { int a = Shader.PropertyToID("_A"); } }').length, 1);
  const keyword = method('CoreUtils.SetKeyword(given, "_A", true);');
  assert.equal(names(keyword, "namespace UnityEngine.Rendering { public static class CoreUtils {} }").length, 1);
});

test("a user's API, an alias, a dynamic string and a name of two types are left alone", () => {
  for (const body of [
    'other.SetFloat("_A", 1);', 'given.child.SetFloat("_A", 1);', 'given.SetFloat("_A" + 1, 1);', 'given.SetFloat($"_A{1}", 1);', 'given.SetFloat(id, 1);',
    '// given.SetFloat("_A", 1);\n', 'var s = "given.SetFloat(\\"_A\\", 1);";', 'mine.SetFloat("_A", 1);', 'given.Configure("_A");',
    'things.ForEach(given => given.SetFloat("_A", 1));', 'Do((given, b) => given.SetFloat("_A", 1));', 'var x = Get(); x.SetFloat("_A", 1);',
  ]) assert.deepEqual(names(method(body, "Mine mine;")), [], body);
  const plain = method('given.SetFloat("_A", 1);');
  assert.equal(names(plain).length, 1);
  assert.deepEqual(names(plain.replace("using UnityEngine;", "")), []);
  assert.deepEqual(names(`using Material = Mine;\n${plain}`), []);
  assert.deepEqual(names(`${plain}\nclass Material {}`), []);
  assert.deepEqual(names(`${plain}\nclass D { void F(Mine given) {} }`), []);
  // Another file's type hides Unity's only where this file sees it.
  assert.deepEqual(names(plain, "class Material {}"), []);
  assert.deepEqual(names(plain, "global using Material = Mine;"), []);
  assert.deepEqual(names(`using Tools;\n${plain}`, "namespace Tools { class Material {} }"), []);
  assert.deepEqual(names(`namespace Game.Ui;\n${plain}`, "namespace Game { struct Material {} }"), []);
  assert.equal(names(plain, "namespace Tools { class Material {} }").length, 1);
});

test("a material's shader is known only where nothing else can give it one", () => {
  const made = 'new Material(Shader.Find("Test/A"))';
  const shaderOf = (body: string, fields = "") => scan(method(`${body} m.SetFloat("_A", 1);`, fields)).map(({ shader }) => shader);
  for (const [body, fields] of [
    [`var m = ${made};`], [`Material m = ${made};`], ['Material m = new(Shader.Find("Test/A"));'], [`m = ${made};`, "Material m;"],
    ['var s = Shader.Find("Test/A"); var m = new Material(s);'], [`if (m == null) m = ${made};`, "private Material m;"], [`m ??= ${made};`, "Material m;"],
  ]) assert.deepEqual(shaderOf(body, fields), ["Test/A"], body);
  for (const [body, fields] of [
    [`m = ${made};`, "public Material m;"], [`m = ${made};`, "[SerializeField, Tooltip(\"x\")] Material m;"], [`m = ${made};`, "internal Material m { get; set; }"],
    [`var m = ${made}; m = given;`], [`var m = ${made}; m.shader = Get();`], [`var m = ${made}; Change(ref m);`], ["var m = new Material(given);"],
    [`var m = ${made}; { m = new Material(Shader.Find("Test/B")); }`], ['Material m = new Material(Shader.Find("Test/A")) { shader = other };'],
    ['Material m = new Material(Shader.Find("Test/A") ?? fallback);'], ["Material m = given;"],
  ]) assert.deepEqual(shaderOf(body, fields), [null], body);
  assert.deepEqual(names(method('var s = Shader.Find("Test/A"); var k = new LocalKeyword(s, "_K");')), [["_K", "keyword", "Test/A"]]);
});

const shader = (name: string, properties: string, body = "", more = "") =>
  `Shader "${name}" {\nProperties {\n${properties}\n}\nSubShader { Pass {\nHLSLPROGRAM\n${body}\nENDHLSL\n} }\n${more}\n}`;
const A = shader("Test/A", '_Tint ("Tint", Color) = (1,1,1,1)\n_Map ("Map", 2D) = "white" {}\n[Toggle(_GLOW)] _Glow ("Glow", Float) = 0',
  '#pragma multi_compile_local _ _RIM\n#pragma multi_compile _ _WORLD\n#include "A.hlsl"', 'Fallback "Test/B"');
const B = shader("Test/B", '_OfB ("B", Float) = 0', "#pragma shader_feature _KEY_B");
const files = { "Project/Assets/A.shader": A, "Project/Assets/B.shader": B, "Project/Assets/A.hlsl": "float _Extra;\n#pragma multi_compile_fog\n" };

async function asked(t: TestContext, text: string, extra: Record<string, string> = {}) {
  const project = testProject(t, { ...files, ...extra, [`Project/${script}`]: text });
  const index = await runIndexJob({ project, platform: process.platform, openDocuments: new Map() }, null, always);
  assert.ok(index);
  return {
    async missing() {
      const found = await searchIndex(index, project, process.platform, { kind: "csharpNames", action: "diagnostics", fileId: script }, always);
      assert.equal(found.kind, "csharpNames");
      return found.kind === "csharpNames" ? found.missing!.map(({ name, kind, shader }) => [name, kind, shader]) : [];
    },
    async complete(live: string) {
      const offset = live.indexOf("|");
      const before = live.slice(0, offset).split("\n");
      const found = await searchIndex(index, project, process.platform, { kind: "csharpNames", action: "complete", fileId: script,
        line: before.length, col: before.at(-1)!.length + 1, text: live.replace("|", "") }, always);
      assert.equal(found.kind, "csharpNames");
      return found.kind === "csharpNames" ? found.candidates?.map(({ name }) => name) : undefined;
    },
  };
}
const withA = (calls: string) => method(`var m = new Material(Shader.Find("Test/A")); ${calls}`);

test("a name is said to be missing only from a shader that was read whole", async (t) => {
  const calls = [
    'm.SetColor("_Tint", default); m.SetVector("_Map_ST", default); m.SetFloat("_Extra", 1); m.SetFloat("_OfB", 1); m.SetVector("unity_Lightmap", default);',
    'm.EnableKeyword("_RIM"); m.EnableKeyword("_GLOW"); m.EnableKeyword("_KEY_B"); m.EnableKeyword("FOG_LINEAR");',
    'm.SetFloat("_Tnit", 1); m.EnableKeyword("_RMI"); given.SetFloat("_Unknown", 1); Shader.EnableKeyword("_Unknown");',
  ].join("\n");
  const expected = [["_Tnit", "property", "Test/A"], ["_RMI", "keyword", "Test/A"]];
  assert.deepEqual(await (await asked(t, withA(calls))).missing(), expected);
  const others: Record<string, string>[] = [
    { "Project/Assets/B.shader": shader("Test/Other", "") }, // The fallback is not in the project.
    { "Project/Assets/Again.shader": A },
    { "Project/Assets/A.hlsl": "#define FILE \"B.hlsl\"\n#include FILE\n" },
    { "Project/Assets/B.shader": shader("Test/B", "", "#pragma surface surf Lambert") },
  ];
  for (const extra of others) assert.deepEqual(await (await asked(t, withA(calls), extra)).missing(), [], JSON.stringify(extra).slice(0, 80));
});

test("completion gives the shader's names, or every shader's with those the call is for first", async (t) => {
  const at = await asked(t, "class Use {}");
  assert.deepEqual(await at.complete(withA('m.SetColor("|", default);')), ["_Tint", "_Map", "_Glow"]);
  assert.deepEqual(await at.complete(withA('m.SetTexture("_m|", null);')), ["_Map"]);
  assert.deepEqual(await at.complete(withA('m.SetTexture("_M|pa", null);')), ["_Map"]);
  assert.deepEqual(await at.complete(withA('m.EnableKeyword("_|");')), ["_RIM", "_WORLD", "FOG_EXP", "FOG_EXP2", "FOG_LINEAR"]);
  assert.deepEqual(await at.complete(method('given.SetFloat("_|", 1);')), ["_Glow", "_OfB", "_Tint", "_Map"]);
  assert.deepEqual(await at.complete(method('Shader.EnableKeyword("_|");')), ["_WORLD", "FOG_EXP", "FOG_EXP2", "FOG_LINEAR", "_KEY_B"]);
  assert.equal(await at.complete(method('mine.SetFloat("_|", 1);')), undefined);
});
