import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { SourceFile } from "../src/text/source-file";
import { preprocess } from "../src/preprocess/preprocessor";
import { UnitServices } from "../src/services/services";
import { WorkspaceAnalyzer } from "../src/unit/workspace-analyzer";
import { PACKAGE_SOURCE_DIRS as DIRS } from "../src/preprocess/include-resolver";
import { USUAL_MODIFIERS } from "../src/hlsl/modifiers";
import { completionsAt, describeCompletion, nameFit, nameKindsAt } from "../src/language-service/completion";

const FILE = "c.hlsl";

// The unit of `source` where `|` marks the cursor (the marker is removed).
function unitAt(source: string): { services: UnitServices; offset: number; line: number; col: number } {
  const offset = source.indexOf("|");
  assert.ok(offset >= 0, "no cursor marker");
  const text = source.slice(0, offset) + source.slice(offset + 1);
  const file = new SourceFile(FILE, text);
  const result = preprocess({ segments: [{ file }], resolveInclude: () => null, loadFile: (id) => (id === FILE ? file : null) });
  return { services: UnitServices.analyze(result), offset, ...file.positionOf(offset) };
}

const labels = (source: string) => {
  const { services, line, col } = unitAt(source);
  return completionsAt(services, FILE, line, col).map((c) => c.label);
};

const has = (list: string[], ...names: string[]) => names.forEach((n) => assert.ok(list.includes(n), `missing ${n} in [${list.slice(0, 40).join(", ")}...]`));
const lacks = (list: string[], ...names: string[]) => names.forEach((n) => assert.ok(!list.includes(n), `unexpected ${n}`));

const SCOPES = `float g1;
void A(float pa) { float la = 1; float g1 = 0; { float inner = 2; | } float after = 3; }
void B(float pb) { float lb = 0; }
float g2;`;

test("visibleAt: enclosing scopes up to the cursor, every function, inner names hide outer ones", () => {
  const { services, offset } = unitAt(SCOPES);
  const visible = services.visibleAt(FILE, offset);
  const names = visible.map((s) => s.name);
  has(names, "inner", "la", "pa", "g1", "A", "B");
  // Another function's locals, later declarations and the global g1 (hidden by A's g1) are not.
  lacks(names, "lb", "pb", "after", "g2");
  assert.equal(visible.filter((s) => s.name === "g1").length, 1);
  assert.equal(visible.find((s) => s.name === "g1")?.container !== null, true);
});

const MEMBERS = `struct Inner { float3 dir; float len; };
struct Outer { Inner inner; float4 color; float Weight() { return color.a; } };
Outer MakeOuter() { Outer o = (Outer)0; return o; }
Texture2D _Tex;
RWTexture2D<float4> _Out;
void F(Outer a, Outer arr[4], float3x3 m) {
  CURSOR
}`;
const member = (expression: string) => labels(MEMBERS.replace("CURSOR", expression));

test("member completion: the binder's type of the expression before `.`", () => {
  assert.deepEqual(member("a.inner.|").sort(), ["dir", "len"]);
  assert.deepEqual(member("arr[1].|").sort(), ["Weight", "color", "inner"]);
  assert.deepEqual(member("MakeOuter().|").sort(), ["Weight", "color", "inner"]);
  assert.deepEqual(member("a.color.|").sort(), ["a", "b", "g", "r", "w", "x", "xyzw", "y", "z"]);
  assert.deepEqual(member("a.inner.di|"), ["dir"]);
  has(member("_Tex.|"), "Sample", "Load", "GetDimensions");
  // An RW texture has no Sample.
  lacks(member("_Out.|"), "Sample");
  has(member("m.|"), "_m00", "_m22", "_11", "_33");
  lacks(member("m.|"), "_m33");
});

test("member completion while typing: the statement after it does not change the object", () => {
  const list = labels(`struct S { float3 pos; };
float3 F(S s) {
  s.|
  return s.pos;
}`);
  assert.deepEqual(list, ["pos"]);
});

test("a comment before the word is read as space, whatever it ends with", () => {
  for (const comment of ["// Lights the surface.", "/* Lights the surface. */", "// One.\n  // Two."]) {
    has(member(`a.color;\n  ${comment}\n  Make|`), "MakeOuter");
    assert.deepEqual(member(`a.inner. ${comment}\n  |`).sort(), ["dir", "len"]);
    assert.deepEqual(typed(`float4 ${comment}\n|`), []);
  }
  // Inside a comment a `.` still opens no list.
  assert.deepEqual(member("a.color; // see a.|"), []);
});

const TYPES = `struct Light2 { float3 color; };
typedef float3 Color3;
#define real3 float3
#define LIGHT_COUNT 4
float gValue;
float Helper() { return 1; }
CURSOR`;
const typed = (code: string) => labels(TYPES.replace("CURSOR", code));

test("type positions offer type names only", () => {
  for (const code of ["void F(|", "void F(|) { }", "float4 F(| a, float b) : SV_Target { return a; }", "void F(float a, |", "static |", "void F(in |", "StructuredBuffer<|"]) {
    const list = typed(code);
    has(list, "float3", "half4x4", "Texture2D", "Light2", "Color3", "real3");
    lacks(list, "gValue", "Helper", "saturate", "LIGHT_COUNT");
  }
  for (const code of ["void F(|", "void F(|) { }", "void F(float a, | b) { }"]) has(typed(code), "in", "out", "inout");
  // A declaration's name is new: nothing to offer.
  assert.deepEqual(typed("float4 |"), []);
  assert.deepEqual(typed("Light2 l|"), []);
});

test("declaration and statement starts", () => {
  const atFile = typed("|");
  has(atFile, "float3", "Light2", "real3", "LIGHT_COUNT", "struct", "cbuffer");
  lacks(atFile, "gValue", "Helper", "saturate", "return");
  const inBody = typed("void F(float p) { float local = 0; | }");
  has(inBody, "local", "p", "gValue", "Helper", "saturate", "float3", "Light2", "LIGHT_COUNT", "return", "if");
  lacks(inBody, "cbuffer");
  const inExpression = typed("void F(float p) { float local = |; }");
  has(inExpression, "local", "p", "gValue", "Helper", "saturate", "float3", "true");
  lacks(inExpression, "return");
});

test("modifiers are offered where compilers take them, without those that do not go with what is written", () => {
  const all = Object.values(USUAL_MODIFIERS).flat();
  const offered = (code: string) => typed(code).filter((name) => all.includes(name)).sort();
  const interpolation = ["centroid", "linear", "nointerpolation", "noperspective", "sample"];
  const field = [...interpolation, "column_major", "precise", "row_major"].sort();
  for (const code of ["struct V { | };", "struct V { float a : A; | float4 p : SV_POSITION; };", "struct V : Light2 { struct In { float a; }; | };", "class V { float F() { return 1; } | };"]) assert.deepEqual(offered(code), field, code);
  lacks(typed("struct V { | };"), "cbuffer", "in", "uniform", "static");
  assert.deepEqual(offered("struct V { linear | };"), ["centroid", "column_major", "noperspective", "precise", "row_major", "sample"]);
  assert.deepEqual(offered("struct V { linear noperspective cen| float4 p : SV_POSITION; };"), ["centroid"]);
  assert.deepEqual(offered("struct V { linear noperspective centroid | float4 p : SV_POSITION; };"), ["column_major", "precise", "row_major"]);
  assert.deepEqual(offered("struct V { nointerpolation | };"), ["column_major", "precise", "row_major"]);
  for (const code of ["Light2 F(|)", "Light2 F(|) { return (Light2)0; }"]) assert.deepEqual(offered(code), [...interpolation, "const", "in", "inout", "out", "precise", "uniform"].sort());
  assert.deepEqual(offered("Light2 F(float a, in |)"), [...interpolation, "const", "precise", "uniform"].sort());
  // A function's result, a block of constants and a body have no interpolation.
  for (const code of ["|", "static |", "cbuffer B { | };", "void F() { | }", "void F() { static | }", "StructuredBuffer<|"]) lacks(typed(code), ...interpolation);
  has(typed("cbuffer B { | };"), "row_major");
  assert.deepEqual(offered("void F() { static | }"), ["const", "precise"]);

  const { services, line, col } = unitAt("struct V { | };");
  assert.match(describeCompletion(services, FILE, line, col, "centroid")!.info.doc!, /MSAA/);
});

test("both of Unity's compilers take every modifier that is offered", () => {
  const { sweeps }: { sweeps: Record<string, string> } = JSON.parse(fs.readFileSync(new URL("hlsl-rules.unity.json", import.meta.url), "utf8"));
  // The local variable that was measured is `const` without a value.
  const taken = (word: string, place: string) => ["float4", "float4x4", "RWTexture2D<float4>"].some((type) => sweeps[`modifier ${word} ${place} ${type}`] === "ok") || (word === "const" && place === "local")
    || (place === "global" && (word === "groupshared" || sweeps[`modifier ${word} function float4`] === "ok"));
  for (const [place, offered] of Object.entries(USUAL_MODIFIERS)) assert.deepEqual(offered.filter((word) => !taken(word, place)), [], place);
});

test("the nearest names sort first", () => {
  const { services, line, col } = unitAt(TYPES.replace("CURSOR", "void F(float p) { float local = 0; float x = | }"));
  const rank = new Map(completionsAt(services, FILE, line, col).map((c) => [c.label, c.sortText]));
  assert.ok(rank.get("local")! < rank.get("gValue")!);
  assert.ok(rank.get("gValue")! < rank.get("Helper")!);
  assert.ok(rank.get("Helper")! < rank.get("float3")!);
  assert.ok(rank.get("float3")! < rank.get("saturate")!);
});

/** The unit of a file that uses URP's sources, and the place of its `|`. */
async function urpUnitAt(source: string) {
  const fetchSource = async (fileId: string) => {
    const root = Object.keys(DIRS).find((r) => fileId.startsWith(`${r}/`));
    if (!root) return null;
    const abs = path.join(process.cwd(), DIRS[root], fileId.slice(root.length + 1));
    return fs.existsSync(abs) ? fs.readFileSync(abs, "utf8") : null;
  };
  const offset = source.indexOf("|");
  const text = source.slice(0, offset) + source.slice(offset + 1);
  const analyzer = new WorkspaceAnalyzer({ fetchSource });
  analyzer.setDocument("<WS>/F.hlsl", text);
  const { line, col } = new SourceFile("<WS>/F.hlsl", text).positionOf(offset);
  const analyzed = await analyzer.analyze("<WS>/F.hlsl", line);
  assert.ok(analyzed);
  return { services: analyzed.services, line, col };
}

const urpFragment = (statement: string) => `#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"
half4 frag() : SV_Target {
  ${statement}
  return half4(c, 1);
}`;

test("member completion on a URP call: GetMainLight().", async () => {
  const { services, line, col } = await urpUnitAt(urpFragment("half3 c = GetMainLight().|"));
  const list = completionsAt(services, "<WS>/F.hlsl", line, col).map((c) => c.label);
  has(list, "color", "direction", "distanceAttenuation", "shadowAttenuation", "layerMask");
  lacks(list, "GetMainLight");
});

test("a function of URP is listed by a definition that is not deprecated", async () => {
  const { services, line, col } = await urpUnitAt(urpFragment("half3 c = |0;"));
  const listed = new Map(completionsAt(services, "<WS>/F.hlsl", line, col).map((item) => [item.label, item.detail]));
  // Their *.deprecated.hlsl come first, with prototypes of the new functions and definitions of the old ones.
  for (const [name, detail, file] of [
    ["GetMainLight", "Light()", "RealtimeLights.hlsl"],
    ["GetAdditionalLight", "Light(uint i, float3 positionWS)", "RealtimeLights.hlsl"],
    ["TransformWorldToShadowCoord", "float4(float3 positionWS, bool isSurfaceTypeTransparent)", "Shadows.hlsl"],
  ]) {
    assert.equal(listed.get(name), detail);
    const { info } = describeCompletion(services, "<WS>/F.hlsl", line, col, name)!;
    assert.equal(info.location?.fileId.split("/").at(-1), file);
    assert.equal(info.overloads![info.overloadIndex!].title, info.title);
  }
});

test("a name fits a typed word best as it is written, then in any case, then from a later word on", () => {
  const fits = (typed: string, ...names: string[]) => names.map((name) => nameFit(name, typed));
  assert.deepEqual(fits("GetM", "GetMainLight", "GETMAX", "TryGetMain"), [0, 1, 2]);
  assert.deepEqual(fits("unity", "unity_ObjectToWorld", "UNITY_SETUP_INSTANCE_ID", "IsUnityPass"), [0, 1, 2]);
  assert.deepEqual(fits("mainlight", "GetMainLight", "_MainLightPosition", "DomainLight"), [2, 1, null]);
  assert.deepEqual(fits("hclip", "TransformObjectToHClip"), [2]);
  assert.deepEqual(fits("sampletex", "SAMPLE_TEXTURE2D"), [1]);
  assert.deepEqual(fits("sample_t", "SAMPLE_TEXTURE2D", "SampleTexture"), [1, null]);
  // Two letters begin a word of too many names.
  assert.deepEqual(fits("li", "Light", "GetMainLight"), [1, null]);
});

test("a name of the list is described as its declaration, and only one that has a declaration", () => {
  const source = `struct Light { half3 color; };
// The light of the sun.
Light Sun(float a) { return (Light)0; }
Light Sun(float2 a) { return (Light)0; }
#define TINT half3
Texture2D _Map;
float4 F() {
  |
}`;
  const { services, line, col } = unitAt(source);
  const about = (name: string) => describeCompletion(services, FILE, line, col, name)?.info;
  assert.deepEqual([about("Sun")?.title, about("Sun")?.doc, about("Sun")?.overloads?.length], ["Light Sun(float a)", "The light of the sun.", 2]);
  assert.equal(about("TINT")?.title, "#define TINT half3");
  assert.equal(about("Light")?.kind, "struct");
  assert.match(about("saturate")!.title, / saturate\(/);
  for (const name of ["return", "float4", "Missing"]) assert.equal(about(name), undefined);
  const flagged = new Set(completionsAt(services, FILE, line, col).filter(({ described }) => described).map(({ label }) => label));
  assert.deepEqual(["Sun", "TINT", "saturate", "float4", "return"].map((name) => flagged.has(name)), [true, true, true, false, false]);

  const member = unitAt(source.replace("|", "_Map.|"));
  assert.match(describeCompletion(member.services, FILE, member.line, member.col, "Sample")!.info.title, /^float4 Sample\(/);
  const field = unitAt(source.replace("|", "Sun(1).|"));
  assert.equal(describeCompletion(field.services, FILE, field.line, field.col, "color")?.info.title, "half3 color");
});

test("the kinds of names that a place takes are those that the list has there", () => {
  const declared = "struct S { float m; }; typedef float T; float V; float F() { return 1; }\n#define M 1\ncbuffer B { float inB; };\n";
  const kindOf = { S: "struct", T: "typedef", V: "variable", F: "function", M: "macro", B: "cbuffer" };
  for (const place of ["float4 frag() { | }", "float4 frag() { return |; }", "float4 frag() { const | }", "void f(|) {}", "|", "float |", "float4 frag() { S s; s.| }"]) {
    const { services, line, col } = unitAt(declared + place);
    const listed = new Set(completionsAt(services, FILE, line, col).map(({ label }) => label));
    assert.deepEqual([...nameKindsAt(services, FILE, line, col)].sort(), Object.entries(kindOf).filter(([name]) => listed.has(name)).map(([, kind]) => kind).sort(), place);
  }
});
