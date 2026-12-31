import { test } from "node:test";
import assert from "node:assert/strict";
import { LanguageService, type LanguageServiceHost } from "../src/language-service/language-service";
import { includeDirectoryEntries } from "../src/language-service/include-completion";
import { resolveProfile } from "../src/language-service/profile";
import type { PackageContext } from "../src/unit/package-units";
import { defineToken, UNITY_GENERATED_FILE_ID } from "../src/unit/unity-pass-unit";
import { HARDWARE_RAY_TRACING_PROFILE, UNIFIED_RT_RAYGEN_HEADERS } from "../src/unit/unified-ray-tracing";
import { WorkspaceAnalyzer } from "../src/unit/workspace-analyzer";

const SHADER = [
  'Shader "Test/Main"',
  "{",
  "    SubShader",
  "    {",
  "        Pass",
  "        {",
  '            Name "Forward"',
  "            HLSLPROGRAM",
  '            #include "Lib.hlsl"',
  "            float4 frag() : SV_Target { return Tint(1); }",
  "            ENDHLSL",
  "        }",
  "    }",
  "}",
].join("\n");

const SHADER_ID = "Assets/Main.shader";
const LIB_ID = "Assets/Lib.hlsl";
const PACKAGE_ID = "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Pkg.hlsl";

function service(packages: Record<string, { text: string; context: PackageContext }> = {}) {
  const fetched: string[] = [];
  const host: LanguageServiceHost = {
    listDirectory: async (directory) => includeDirectoryEntries(Object.keys(packages), directory),
    fetchSource: async (fileId) => {
      fetched.push(fileId);
      return packages[fileId]?.text ?? null;
    },
    exists: (fileId) => fileId in packages,
    declarations: () => null,
    packageContext: async (fileId) => packages[fileId]?.context ?? null,
    ready: async () => undefined,
  };
  return { service: new LanguageService(host), fetched };
}

const noProfile = { keywords: [], host: null };
const at = (text: string, line: number, word: string) => ({ line, col: text.split("\n")[line - 1].indexOf(word) + 1 });

test("a .shader is read as ShaderLab whatever the case of its extension", async () => {
  const { service: ls } = service();
  const id = "Assets/Main.Shader";
  for (const opened of [id, id.toLowerCase()]) ls.setDocument(opened, SHADER, 1);
  ls.setDocument(LIB_ID, "float4 Tint(float x) { return x; }", 1);
  assert.equal((await ls.passAt(id, 10, noProfile))?.pass, 0);
  assert.deepEqual((await ls.documentSymbols(id, noProfile)).map(({ name }) => name), (await ls.documentSymbols(id.toLowerCase(), noProfile)).map(({ name }) => name));
});

test("project reference targets distinguish overloads and macro definitions at their expansion sites", async () => {
  const { service: ls } = service();
  const id = "Assets/Overloads.hlsl";
  const text = [
    "float Pick(float x) { return x; }",
    "float3 Pick(float3 x) { return x; }",
    "#define APPLY(x) Pick(x)",
    "float First() { return APPLY(1.0); }",
    "float3 Other() { return APPLY(float3(1,2,3)); }",
    "#undef APPLY",
    "#define APPLY(x) (x)",
    "float Last() { return APPLY(3); }",
  ].join("\n");
  ls.setDocument(id, text, 1);
  const references = await ls.referenceSearch(id, at(text, 1, "Pick"), noProfile, false);
  assert.deepEqual(references?.locations.map(({ line, col }) => [line, col]), [[4, at(text, 4, "APPLY").col]]);
  const macro = await ls.referenceSearch(id, at(text, 3, "APPLY"), noProfile, true);
  assert.deepEqual(macro?.locations.map(({ line }) => line).sort((a, b) => a - b), [3, 4, 5, 6]);
});

test("DXR source binds ray records, flags, inline queries and an intrinsic beside a user overload", async () => {
  const { service: ls } = service();
  const id = "Assets/Example.raytrace";
  const text = [
    "#if SHADER_STAGE_RAY_TRACING && SHADER_STAGE_RAYTRACING && !defined(SHADER_STAGE_FRAGMENT)",
    "RaytracingAccelerationStructure Scene;",
    "struct Payload { float hit; };",
    "void TraceRay(uint custom) {}",
    "[shader(\"raygeneration\")] void Entry() {",
    "    RayDesc ray; Payload payload;",
    "    RayQuery<(RAY_FLAG_FORCE_OPAQUE | RAY_FLAG_SKIP_TRIANGLES)> query;",
    "    query.TraceRayInline(Scene, RAY_FLAG_NONE, 255, ray);",
    "    ray.Origin = query.CommittedObjectRayOrigin();",
    "    TraceRay(Scene, RAY_FLAG_NONE, 255, 0, 1, 0, ray, payload);",
    "    TraceRay(1);",
    "    uint3 index = DispatchRaysIndex();",
    "}", "#endif",
  ].join("\n");
  ls.setDocument(id, text, 1);
  assert.deepEqual((await ls.fileView(id, noProfile))?.diagnostics?.map(({ code, line }) => [code, line]), [["HLSL_UNUSED_LOCAL", 12]]);
  assert.equal((await ls.hover(id, at(text, 9, "Origin"), noProfile))?.type, "float3");
  assert.equal((await ls.hover(id, at(text, 12, "DispatchRaysIndex"), noProfile))?.title, "uint3 DispatchRaysIndex()");
  assert.equal((await ls.definition(id, at(text, 11, "TraceRay"), noProfile))[0]?.line, 4);
  assert.deepEqual(await ls.definition(id, at(text, 10, "TraceRay"), noProfile), []);
  const position = at(text, 8, "TraceRayInline(");
  assert.equal((await ls.signatureHelp(id, { line: 8, col: position.col + "TraceRayInline(".length }, noProfile))
    ?.signatures[0].parameters.length, 4);
  const member = at(text, 9, "Origin");
  assert.ok((await ls.completion(id, member, noProfile)).some(({ label }) => label === "TMax"));

  ls.setDocument(LIB_ID, "uint3 Test() { return DispatchRaysIndex(); }", 1);
  assert.ok((await ls.fileView(LIB_ID, noProfile))?.diagnostics?.some(({ code }) => code === "HLSL_UNRESOLVED"));
});

test("ShaderLab diagnostics, hover and folds work before any pass can compile", async () => {
  const { service: ls } = service();
  const text = [
    'Shader "Test/State" {',
    "Properties {",
    '    _Count ("Count", Float) = "white" {}',
    "}",
    "SubShader {",
    "    ZWrite Maybe",
    "    ZTest Disabled ZTest Off",
    "    Cull [_Cull]",
    "    UnknownState On",
    "}",
    "}",
  ].join("\n");
  ls.setDocument(SHADER_ID, text, 1);
  const view = await ls.fileView(SHADER_ID, noProfile);
  assert.deepEqual(view?.diagnostics?.map(({ code, line }) => [code, line]), [
    ["SL_PROPERTY_DEFAULT", 3], ["SL_BAD_VALUE", 6], ["SL_UNKNOWN_COMMAND", 9],
  ]);
  assert.equal((await ls.hover(SHADER_ID, at(text, 6, "ZWrite"), noProfile))?.manualPage, "SL-ZWrite");
  assert.deepEqual(await ls.foldingRanges(SHADER_ID), [
    { startLine: 1, endLine: 10 }, { startLine: 2, endLine: 3 }, { startLine: 5, endLine: 9 },
  ]);
});

test("ShaderLab accepts a fixed-function Pass color and completes its material property", async () => {
  const { service: ls } = service();
  const text = [
    'Shader "Test/FixedFunction" {',
    'Properties { _Color ("Color", Color) = (1,1,1,1) }',
    'SubShader { Lighting Off Pass { Color [_Color] } }',
    '}',
  ].join("\n");
  ls.setDocument(SHADER_ID, text, 1);
  assert.deepEqual((await ls.fileView(SHADER_ID, noProfile))?.diagnostics, []);
  const position = at(text, 3, "[_Color]");
  assert.deepEqual((await ls.completion(SHADER_ID, { ...position, col: position.col + 3 }, noProfile))
    .map(({ label }) => label), ["_Color"]);
});

type Renamed = Awaited<ReturnType<LanguageService["rename"]>>;
const linesOf = (answer: Renamed) => (answer && "locations" in answer ? answer.locations.map(({ line }) => line) : answer?.refused.key);

test("rename respects shadowing and refuses captures", async () => {
  const { service: ls } = service();
  const text = "float Test(float value) {\n    { float value = 1; value += 2; }\n    return value;\n}";
  ls.setDocument(LIB_ID, text, 1);
  const query = (name: string) => ls.rename(LIB_ID, at(text, 1, "value"), noProfile, name);
  assert.deepEqual(linesOf(await query("inputValue")), [1, 3]);
  assert.equal(linesOf(await query("return")), "rename.invalidName");
  assert.equal(linesOf(await query("Test")), "rename.nameInUse");
});

test("renaming a local follows it into macro arguments and code no variant compiles, and stops where it could be another name", async () => {
  const { service: ls } = service();
  const id = "Packages/com.mine.shaders/Lib.hlsl";
  let version = 0;
  const rename = async (body: string, before = "", name = "value") => {
    const text = `${before}float Test(float2 value) {\n${body}\n}`;
    ls.setDocument(id, text, ++version);
    const line = text.split("\n").findIndex((each) => !each.startsWith("#") && new RegExp(String.raw`\b${name}\b`).test(each)) + 1;
    return linesOf(await ls.rename(id, at(text, line, name), noProfile, "renamed"));
  };
  // Lines count from the function: it is on line 1 when nothing is before it.
  assert.deepEqual(await rename("#if UNKNOWN\n    value += 3;\n    Data.value = Use(value);\n#endif\n    return value;"), [1, 3, 4, 6]);
  assert.deepEqual(await rename("    SETUP(value);\n    return TILE(value, _Map);", "#define SETUP(v)\n#define TILE(uv, map) (uv.xy * map##_ST.xy)\nfloat4 _Map_ST;\n"), [4, 5, 6]);
  // What a macro does with the spelling is only right for the old name.
  assert.equal(await rename("    return FIELD(o, value);", "#define FIELD(o, f) 1.0\n#if UNKNOWN\n#undef FIELD\n#define FIELD(o, f) o.f\n#endif\n"), "rename.macroUse");
  assert.equal(await rename("    PASS(value);\n    return value;", "#define PASTE(a) a##_ST\n#define PASS(a) PASTE(a)\n#undef PASS\n#define PASS(a)\n"), "rename.macroUse");
  assert.equal(await rename("#if UNKNOWN\n    ADD;\n#endif\n    return value;", "#define INNER value += 1\n#define ADD INNER\n"), "rename.macroUse");
  // Another variable of the name, a call, and a place outside the block.
  for (const line of ["float value = 1;", "float a, value;", "Buffer<float> value;", "value(1);"]) {
    assert.equal(await rename(`#if UNKNOWN\n    ${line}\n#endif\n    return value;`), "rename.skippedUse", line);
  }
  assert.equal(await rename("    { float inner = 1; inner += 1; }\n#if UNKNOWN\n    inner = 2;\n#endif", "", "inner"), "rename.skippedUse");
  assert.equal(await rename("    for (int k = 0; k < 2; k++) {\n#if UNKNOWN\n    k++;\n#endif\n    }", "", "k").then((lines) => String(lines)), "2,2,2,4");

  // The function starts with a macro, or each branch has a head for the one body.
  ls.setDocument(id, "#define fixed float\nfixed Test(fixed value) { return value; }", ++version);
  assert.deepEqual(linesOf(await ls.rename(id, { line: 2, col: 18 }, noProfile, "renamed")), [2, 2]);
  ls.setDocument(id, "#if UNKNOWN\nfloat Test(float value, float more)\n#else\nfloat Test(float value)\n#endif\n{ return value; }", ++version);
  assert.equal(linesOf(await ls.rename(id, { line: 4, col: 18 }, noProfile, "renamed")), "rename.skippedUse");

  // The same variable, declared once in each branch.
  const branches = (other: string) => `#if UNKNOWN\n    ${other}\n#else\n    float alpha = 1;\n#endif\n#if MORE\n    alpha *= 2;\n#endif\n    return alpha;`;
  const pick = async (body: string, before = "") => {
    const text = `${before}float Test() {\n${body}\n}`;
    ls.setDocument(id, text, ++version);
    const line = text.split("\n").indexOf("    float alpha = 1;") + 1;
    return linesOf(await ls.rename(id, at(text, line, "alpha"), noProfile, "renamed"));
  };
  assert.deepEqual(await pick(branches("float alpha = 2; alpha += 1;")), [3, 3, 5, 8, 10]);
  assert.equal(await pick(branches("alpha += 1;")), "rename.skippedUse");
  assert.equal(await pick(branches("{ float alpha = 2; }")), "rename.skippedUse");
  assert.equal(await pick(branches(""), "float alpha;\n"), "rename.skippedUse");
});

test("a refused rename says what the name is", async () => {
  const { service: ls } = service();
  const text = ["#define SCALE 2", "struct Data { float size; };", "float Test(Data data) {", "#if UNKNOWN", "    data.size = off;", "#endif",
    "    return saturate(data.size * SCALE);", "}"].join("\n");
  ls.setDocument(LIB_ID, text, 1);
  const why = async (line: number, word: string) => linesOf(await ls.rename(LIB_ID, at(text, line, word), noProfile));
  assert.deepEqual([await why(7, "SCALE"), await why(7, "size"), await why(7, "saturate"), await why(5, "off"), await why(5, "=")],
    ["rename.macro", "rename.member", "rename.language", "rename.skippedCode", undefined]);
});

test("rename includes a shader's entry pragma and leaves distinct overloads alone", async () => {
  const { service: ls } = service();
  const text = ['Shader "Test/Edit" { SubShader { Pass {', "HLSLPROGRAM", "#pragma fragment Shade",
    "float Scale(float a) { return a; }", "float3 Scale(float3 a) { return a; }",
    "float4 Shade() : SV_Target { return Scale(1.0); }", "ENDHLSL", "} } }"].join("\n");
  ls.setDocument(SHADER_ID, text, 1);
  const entry = await ls.rename(SHADER_ID, at(text, 3, "Shade"), noProfile, "Render");
  assert.deepEqual(linesOf(entry), [3, 6]);
  const overload = await ls.rename(SHADER_ID, at(text, 4, "Scale"), noProfile, "ScaleScalar");
  assert.deepEqual(linesOf(overload), [4, 6]);
});

test("a project rename target at a call names its original global declaration", async () => {
  const { service: ls } = service();
  const library = "float Tint(float x) { return x; }\nfloat3 Tint(float3 x) { return x; }";
  ls.setDocument(LIB_ID, library, 1);
  ls.setDocument(SHADER_ID, SHADER, 1);
  const call = await ls.projectRenameTarget(SHADER_ID, at(SHADER, 10, "Tint"), noProfile);
  const declaration = await ls.projectRenameTarget(LIB_ID, at(library, 1, "Tint"), noProfile);
  const overload = await ls.projectRenameTarget(LIB_ID, at(library, 2, "Tint"), noProfile);
  assert.ok(call && declaration && overload);
  assert.deepEqual(call.target, declaration.target);
  assert.notEqual(call.target.key, overload.target.key);
  assert.equal(call.selection.fileId, SHADER_ID);
  assert.equal(call.target.declaration.fileId, LIB_ID);
});

test("a texture's rename target names what Unity finds by the texture's name, through the macros that declare it", async () => {
  const { service: ls } = service();
  const text = ["#define TEXTURE2D(name) Texture2D name", "TEXTURE2D(_MainTex);", "float4 _Color;", "float4 Test() { return _MainTex.Load(0) * _Color; }"].join("\n");
  ls.setDocument(LIB_ID, text, 1);
  const tied = async (line: number, word: string) => (await ls.projectRenameTarget(LIB_ID, at(text, line, word), noProfile))?.target.tied;
  const ofTexture = ["sampler_MainTex", "_MainTex_ST", "_MainTex_TexelSize", "_MainTex_HDR"];
  assert.deepEqual([await tied(2, "_MainTex"), await tied(4, "_MainTex"), await tied(4, "_Color")], [ofTexture, ofTexture, undefined]);
});

test("rename rejects an overload whose call can bind to a different declaration in another variant", async () => {
  const { service: ls } = service();
  const text = ['Shader "Test/ProfileRename" { SubShader { Pass {', "HLSLPROGRAM",
    "#pragma shader_feature_local _ WIDE", "#if defined(WIDE)", "#define INPUT float3", "#else", "#define INPUT float", "#endif",
    "float Scale(float x) { return x; }", "float3 Scale(float3 x) { return x; }",
    "float4 Shade() : SV_Target { INPUT value = 0; return Scale(value); }", "ENDHLSL", "} } }",
  ].join("\n");
  ls.setDocument(SHADER_ID, text, 1);
  const call = at(text, 11, "Scale");
  assert.equal((await ls.definition(SHADER_ID, call, noProfile))[0]?.line, 9);
  assert.equal((await ls.definition(SHADER_ID, call, { ...noProfile, keywords: ["WIDE"] }))[0]?.line, 10);
  assert.equal(linesOf(await ls.rename(SHADER_ID, at(text, 9, "Scale"), noProfile, "ScaleScalar")), "rename.unconfirmed");
});

test("call hierarchy groups resolved calls and folds nested conditionals in source order", async () => {
  const { service: ls } = service();
  const text = [
    "float Value() { return 1; }", "float Read() {",
    "#if UNKNOWN", "    return 2;", "#else", "    return Value() + Value();", "#endif", "}",
  ].join("\n");
  ls.setDocument(LIB_ID, text, 1);
  const outgoing = await ls.callHierarchy(LIB_ID, at(text, 2, "Read"), noProfile, "outgoing");
  assert.deepEqual(outgoing?.edges.map(({ node, sites }) => [node.name, sites.length]), [["Value", 2]]);
  const incoming = await ls.callHierarchy(LIB_ID, at(text, 1, "Value"), noProfile, "incoming");
  assert.deepEqual(incoming?.edges.map(({ node, sites }) => [node.name, sites.length]), [["Read", 2]]);
  assert.deepEqual(await ls.foldingRanges(LIB_ID),
    [{ startLine: 2, endLine: 7 }, { startLine: 3, endLine: 4 }, { startLine: 5, endLine: 6 }]);
});

test("HLSL folds blocks from their header line, buffers between macros, and regions", async () => {
  const { service: ls } = service();
  let version = 0;
  const folds = async (lines: string[]) => {
    ls.setDocument(LIB_ID, lines.join("\n"), ++version);
    return (await ls.foldingRanges(LIB_ID)).map(({ startLine, endLine, kind }) => [startLine, endLine, ...(kind ? [kind] : [])]);
  };
  assert.deepEqual(await folds([
    "//#region Input", "struct Varyings", "{", "    float2 uv : TEXCOORD0;", "};",
    "GLOBAL_CBUFFER_START(Material, b0)", "    float4 _Color;", "CBUFFER_END", "//#endregion",
  ]), [[1, 9, "region"], [2, 4], [6, 7]]);
  assert.deepEqual(await folds([
    "float4 Frag(", "    Varyings input,", "    float x) : SV_Target", "{",
    "    for (int i = 0; i < 4; i++)", "    {", "        x += i;", "    }", "    return x;", "}",
  ]), [[1, 9], [5, 7]]);
  // Both branches open the function that one brace closes, and a macro's braces are not blocks.
  assert.deepEqual(await folds([
    "#define OPEN(x) { \\", "    x", "#if A", "void Run(int a) {", "#else", "void Run() {", "#endif", "    Go();", "}",
  ]), [[3, 4], [5, 6], [6, 8]]);
  // A header inside a branch cannot start the fold of a block outside it.
  assert.deepEqual(await folds(["#if A", "half4 Get()", "#else", "half3 Get()", "#endif", "{", "    return 0;", "}"]), [[1, 2], [3, 4], [6, 7]]);
  assert.deepEqual(await folds(["}", "//#endregion", "CBUFFER_END", "void Open() {", "    Go();"]), []);
});

test("a unified ray tracing shader uses the compute branch, user source and kernel include in order", async () => {
  const { compute, hardware } = UNIFIED_RT_RAYGEN_HEADERS;
  const header = "#pragma kernel Main\n[numthreads(1, 1, 1)] void Main() { UserEntry(); }";
  const { service: ls } = service({
    [compute]: { text: header, context: { kind: "unhosted" } },
    [hardware]: { text: '[shader("raygeneration")] void HardwareMain() { HardwareOnly(); }', context: { kind: "unhosted" } },
  });
  const id = "Assets/Unified.urtshader";
  const text = [
    "#if defined(UNIFIED_RT_BACKEND_COMPUTE) && defined(SHADER_STAGE_COMPUTE) && !defined(SHADER_STAGE_FRAGMENT)",
    "void UserEntry() {}", "#else", "void HardwareOnly() {}", "#endif", "void Caller() { UserEntry(); }",
  ].join("\n");
  ls.setDocument(id, text, 1);
  const read = await ls.unitFiles(id, noProfile);
  assert.ok(read?.files.includes(compute));
  assert.ok(!read?.files.includes(hardware));
  assert.deepEqual(read?.unresolved, []);
  assert.deepEqual(await ls.definition(id, at(text, 6, "UserEntry"), noProfile),
    [{ fileId: id, line: 2, col: 6, length: 9 }]);
  const incoming = await ls.callHierarchy(id, at(text, 2, "UserEntry"), noProfile, "incoming");
  assert.deepEqual(incoming?.edges.map(({ node }) => node.name).sort(), ["Caller", "Main"]);
  const view = await ls.fileView(id, noProfile);
  assert.deepEqual(view?.diagnostics, []);
  const hardwareProfile = { ...noProfile, keywords: [HARDWARE_RAY_TRACING_PROFILE] };
  const hardwareRead = await ls.unitFiles(id, hardwareProfile);
  assert.ok(hardwareRead?.files.includes(hardware));
  assert.ok(!hardwareRead?.files.includes(compute));
  const hardwareCalls = await ls.callHierarchy(id, at(text, 4, "HardwareOnly"), hardwareProfile, "incoming");
  assert.deepEqual(hardwareCalls?.edges.map(({ node }) => node.name), ["HardwareMain"]);
  assert.deepEqual(await ls.definition(id, at(text, 6, "UserEntry"), noProfile),
    [{ fileId: id, line: 2, col: 6, length: 9 }]);
  const edited = text.replace("void HardwareOnly() {}", "\nvoid HardwareOnly() {}");
  ls.setDocument(id, edited, 2);
  const after = await ls.callHierarchy(id, at(edited, 5, "HardwareOnly"), hardwareProfile, "incoming");
  assert.equal(after?.node.selection.line, 5);
  assert.deepEqual(after?.edges.map(({ node }) => node.name), ["HardwareMain"]);
});

test("completion recognizes directives, Unity pragmas and declared condition keywords", async () => {
  const { service: ls } = service();
  const text = [
    'Shader "Test/Directives" { SubShader { Pass { HLSLPROGRAM',
    "#pragma shader_feature_local _ NORMAL_DETAIL",
    "#if defined(NORMAL_DETAIL)",
    "float active;",
    "#endif",
    "/*",
    "#pragma vertex hidden",
    "*/",
    "ENDHLSL } } }",
  ].join("\n");
  ls.setDocument(SHADER_ID, text, 1);
  const labels = async (line: number, prefix: string) =>
    (await ls.completion(SHADER_ID, { line, col: prefix.length + 1 }, noProfile)).map((item) => item.label);
  assert.deepEqual(await labels(2, "#pr"), ["pragma"]);
  assert.ok((await labels(2, "#pragma sha")).includes("shader_feature_local"));
  assert.ok((await labels(3, "#if defined(NORMAL_D")).includes("NORMAL_DETAIL"));
  assert.ok(!(await labels(7, "#pragma verte")).includes("vertex"));
});

function markedCompletion(ls: LanguageService, fileId: string, marked: string, version = 1) {
  const lines = marked.split("\n");
  const line = lines.findIndex((text) => text.includes("|")) + 1;
  const col = lines[line - 1].indexOf("|") + 1;
  ls.setDocument(fileId, marked.replace("|", ""), version);
  return ls.completion(fileId, { line, col }, noProfile);
}

test("the members of a struct include those of its bases", async () => {
  const { service: ls } = service();
  const id = "Assets/Derived.hlsl";
  const source = "struct A { float2 first; float Area() { return 1; } };\nstruct B : A { float second; };\n"
    + "struct C : B { float3 third; float Area() { return 2; } float Sum() { return second; } };\n"
    + "float Pick(float a, int b) { return a; }\nfloat Pick(float2 a, int b) { return b; }\n";
  const members = await markedCompletion(ls, id, source + "float Use(C c) { return c.|; }\n");
  assert.deepEqual(members.map(({ label }) => label).sort(), ["Area", "Sum", "first", "second", "third"]);
  assert.deepEqual((await markedCompletion(ls, id, source.replace("return second", "return this.f|irst"), 2)).map(({ label }) => label), ["first"]);
  assert.ok((await markedCompletion(ls, id, source.replace("return second", "return fir|"), 3)).some(({ label }) => label === "first"));

  // The type of an inherited field picks the overload.
  const call = source + "float Use(C c) { return Pick(c.first, 0); }\n";
  ls.setDocument(id, call, 4);
  const position = at(call, 6, "Pick(");
  const help = await ls.signatureHelp(id, { ...position, col: position.col + "Pick(c.first, ".length }, noProfile);
  assert.match(help!.signatures[help!.activeSignature].label, /float2 a/);
});

test("semantic and pragma proposals use declarations and replace only the active argument", async () => {
  const { service: ls } = service();
  const id = "Assets/Scope.hlsl";
  const source = "#pragma fragment Paint\n#pragma shader_feature_local _ DETAIL_ON\n"
    + "struct Input { float2 uv : TEXCOORD0; };\nfloat4 Paint(float2 uv : TEXCOORD0) : SV_Target0 { return 0; }\n";
  let version = 0;
  const query = (text: string) => markedCompletion(ls, id, text, ++version);
  for (const text of [source.replace("TEXCOORD0", "TEX|COORD0"), source.replace("uv : TEXCOORD0)", "uv : TEX|COORD0)")]) {
    assert.ok((await query(text)).some(({ label }) => label === "TEXCOORD15"));
  }
  const outputs = await query(source.replace("SV_Target0", "SV_|Target0"));
  assert.equal(outputs[0].label, "SV_Target");
  assert.ok(outputs.some(({ label, edit }) => label === "SV_Target7" && edit?.endCol === edit!.startCol + "SV_Target0".length));
  assert.ok((await query("float4 Unfinished() : SV_|")).some(({ label }) => label === "SV_Target"));
  assert.ok((await query("struct Skinned { float4 weights : BLENDW|; };")).some(({ label }) => label === "BLENDWEIGHTS"));
  assert.ok(!(await query("float Demo() { return true ? 1 : SV_|; }")).some(({ label }) => label === "SV_Target"));
  assert.deepEqual((await query(source.replace("fragment Paint", "fragment Pa|int"))).map(({ label }) => label), ["Paint"]);
  assert.equal((await query(source + "#pragma target 4.|0\n")).find(({ label }) => label === "4.5")?.edit?.endCol, 19);
  assert.deepEqual((await query(source + "#pragma require integers : DETAIL_|\n")).map(({ label }) => label), ["DETAIL_ON"]);
  assert.deepEqual((await query(source + "#pragma only_renderers d3d11 vu|\n")).map(({ label }) => label), ["vulkan"]);
  assert.deepEqual((await query(source + "#pragma instancing_options procedural:Pa|\n")).map(({ label }) => label), ["Paint"]);
});

test("include proposals walk one logical directory and preserve path separators and delimiters", async () => {
  const { service: ls, fetched } = service({ [PACKAGE_ID]: { text: "", context: { kind: "unhosted" } } });
  const id = "Assets/Shaders/Include.hlsl";
  ls.setDocument("Assets/Shaders/Common/Light.hlsl", "", 1);
  const folder = await markedCompletion(ls, id, '#include "Co|mmon/Light.hlsl"');
  assert.deepEqual(folder[0].edit, { startCol: 11, endCol: 17, text: "Common" });
  const file = await markedCompletion(ls, id, "#include_with_pragmas <Common/Li|ght.hlsl>", 2);
  assert.equal(file[0].label, "Light.hlsl");
  assert.equal(file[0].edit?.text, "Light.hlsl");
  assert.deepEqual(await markedCompletion(ls, id, '#include "../../|', 3), []);
  assert.deepEqual((await markedCompletion(ls, id, '#include "Packages/com.unity.|', 4)).map(({ label }) => label),
    ["com.unity.render-pipelines.universal/"]);
  assert.deepEqual(fetched, []);
});

test("URP pass snippets use the stock Lit entry points and only offer available includes", async () => {
  const directory = "Packages/com.unity.render-pipelines.universal/Shaders/";
  const { service: ls } = service(Object.fromEntries(["LitInput", "DepthOnlyPass"].map((name) =>
    [directory + name + ".hlsl", { text: "", context: { kind: "unhosted" } }])));
  const items = await markedCompletion(ls, SHADER_ID, 'Shader "Test/URP" { SubShader {\n    |\n} }');
  const snippets = items.filter((item) => item.snippet);
  assert.deepEqual(snippets.map(({ label }) => label), ["Pass DepthOnly"]);
  assert.match(snippets[0].edit!.text, /"LightMode" = "DepthOnly"/);
  assert.match(snippets[0].edit!.text, /#pragma vertex DepthOnlyVertex\n\s+#pragma fragment DepthOnlyFragment/);
});

test("ShaderLab completion follows blocks, quotes and property slots before a pass can compile", async () => {
  const { service: ls } = service();
  let version = 0;
  const query = (text: string) => markedCompletion(ls, SHADER_ID, text, ++version);
  const head = 'Shader "Test/Completion" { ';
  assert.ok((await query(head + "Sub|")).some(({ label }) => label === "SubShader"));
  assert.ok((await query(head + 'Properties { [Hi|] _Cull ("Culling", Float) = 2 }')).some(({ label }) => label === "HideInInspector"));
  assert.ok((await query(head + 'Properties { _MainTex ("Texture", 2|D) = "white" {} }')).some(({ label }) => label === "2D"));
  assert.deepEqual((await query(head + 'Properties { _Cull ("Cull", Float) = 2 } SubShader { Pass { Cull [_Cu|ll] } }'))
    .map(({ label }) => label), ["_Cull"]);
  assert.deepEqual((await query(head + "SubShader { Pass { Stencil { Pass Re|place } } }")).map(({ label }) => label), ["Replace"]);
  const tags = await query(head + 'SubShader { Pass { Tags { "LightMode" = "UniversalFo|rward" } } }');
  assert.equal(tags[0].edit?.text, "UniversalForward");
  assert.deepEqual(await query(head + 'SubShader { Tags { "LightMode" = "UniversalFo|" } }'), []);
  assert.deepEqual(await query(head + "/* SubShader { Pass { Cull B| } } */"), []);
  const blends = await query(head + "SubShader { Pass {\n    |\n} }");
  assert.equal(blends.find(({ label }) => label === "Blend Alpha")?.edit?.text, "Blend SrcAlpha OneMinusSrcAlpha");
  assert.ok(!blends.some(({ label }) => label === "Pass ForwardLit"));
});

test("a property is offered as a snippet where a declaration starts, and each one is valid", async () => {
  const { service: ls } = service();
  let version = 0;
  const query = (body: string) => markedCompletion(ls, SHADER_ID, 'Shader "Test/Properties" { Properties {\n' + body + "\n} }", ++version);
  const snippets = await query("    |");
  assert.ok(snippets.length > 0 && snippets.every((item) => item.snippet));
  const written = snippets.map(({ edit }, i) => edit!.text.replace(/\$\{\d:([^}]*)\}/g, "$1").replace(/_\w+/, "$&" + i));
  ls.setDocument(SHADER_ID, 'Shader "Test/Properties" { Properties {\n' + written.join("\n") + "\n} SubShader { Pass { } } }", ++version);
  assert.deepEqual((await ls.fileView(SHADER_ID, noProfile))?.diagnostics, []);
  assert.deepEqual((await query('    [HDR]\n    Col|')).find(({ label }) => label === "Property Color")?.edit?.startCol, 5);
  assert.ok((await query('    _A ("A", 2D) = "white" {}\n    |')).length > 0);
  for (const open of ["_A|", "_A\n|", '_A ("A",\n|', '_A ("A", Float) =\n|']) {
    const items = await query(open);
    assert.equal(items.some((item) => item.snippet), open === "_A|", open);
  }
});

test("ShaderLab property completion follows command argument forms in their owning blocks", async () => {
  const { service: ls } = service();
  let version = 0;
  const head = 'Shader "Test/PropertyArguments" { Properties { _Value ("Value", Float) = 1 } ';
  const query = (body: string) => markedCompletion(ls, SHADER_ID, head + body + " }", ++version);
  for (const body of [
    "Category { Cull [_Va|lue] SubShader { Pass {} } }",
    "SubShader { zwrite [_Va|lue] Pass {} }",
    "SubShader { Pass { Stencil { Pass [_Va|lue] } } }",
    "SubShader { Pass { Fog { Color [_Va|lue] } } }",
    "SubShader { Pass { Color [_Va| } }",
    "SubShader { Pass { Blend [Color][_Va|lue] } }",
    "SubShader { Pass { Blend 1 [_Source][_Destination],\n [_Va|lue] One } }",
    "SubShader { Pass { BlendOp 1 Add, [_Va|lue] } }",
    "SubShader { Pass { Offset -0.5, [_Va|lue] } }",
    "SubShader { Pass { ColorMask [_Va|lue] 1 } }",
  ]) {
    const choices = await query(body);
    assert.deepEqual(choices.map(({ label, kind, edit }) => [label, kind, edit?.text]), [["_Value", "variable", "_Value"]], body);
  }
  for (const body of [
    "SubShader { Pass [_Va|lue] }",
    "SubShader { Pass { Cull Back [_Va|lue] } }",
    "SubShader { Pass { ColorMask RGB [_Va|lue] } }",
    "SubShader { Pass { Stencil { Pass Replace [_Va|lue] } } }",
    "SubShader { Pass { Blend Off [_Va|lue] } }",
    "SubShader { Pass { Blend One Zero [_Va|lue] } }",
    "SubShader { Pass { Offset -1 [_Va|lue] } }",
    "SubShader { Pass { ZWrite On\n [_Va|lue] } }",
  ]) {
    assert.deepEqual(await query(body), [], body);
  }
});

test("HLSL snippets are offered on blank declaration lines with the corresponding macros", async () => {
  const { service: ls } = service();
  const macros = "#define TEXTURE2D(n) Texture2D n\n#define SAMPLER(n) SamplerState n\n"
    + "#define CBUFFER_START(n) cbuffer n {\n#define CBUFFER_END }\n";
  const labels = (items: Awaited<ReturnType<typeof ls.completion>>) => items.filter((item) => item.snippet).map(({ label }) => label);
  assert.deepEqual(labels(await markedCompletion(ls, LIB_ID, macros + "|\nfloat value;")),
    ["CBUFFER_START(UnityPerMaterial)", "TEXTURE2D / SAMPLER"]);
  assert.deepEqual(labels(await markedCompletion(ls, LIB_ID, macros + "float f() {\n    |\n    return 0;\n}", 2)), []);
  const typed = (await markedCompletion(ls, LIB_ID, macros + "  CBUF|", 3)).find(({ label }) => label === "CBUFFER_START(UnityPerMaterial)");
  assert.deepEqual([typed?.edit?.startCol, typed?.edit?.endCol], [3, 7]);
  assert.deepEqual(labels(await markedCompletion(ls, LIB_ID, macros + "float CBUF|", 4)), []);
});

test("snippets for URP's lights are offered where they compile and are not written yet", async () => {
  const { service: ls } = service();
  const lights = "#define LIGHT_LOOP_BEGIN(n) for (uint lightIndex = 0; lightIndex < n; lightIndex++) {\n#define LIGHT_LOOP_END }\n"
    + "struct InputData { float3 positionWS; };\nfloat4 TransformObjectToHClip(float3 p) { return float4(p, 1); }\n"
    + "float GetMainLight() { return 1; }\nint GetAdditionalLightsCount() { return 1; }\nfloat2 GetNormalizedScreenSpaceUV(float4 p) { return p.xy; }\n";
  const shader = (code: string) => `Shader "Test/Lights" { SubShader { Pass {\nHLSLPROGRAM\n#pragma vertex vert\n#pragma fragment frag\n${lights}${code}\nENDHLSL\n} } }`;
  let version = 0;
  const offered = async (code: string) => (await markedCompletion(ls, "Assets/Lights.shader", shader(code), ++version)).filter((item) => item.snippet);
  const labels = async (code: string) => (await offered(code)).map(({ label }) => label);
  assert.deepEqual(await labels("|\nfloat4 frag() : SV_Target { return 1; }"), ["struct Attributes / Varyings", "#pragma URP main light shadows", "#pragma URP additional lights"]);
  assert.deepEqual(await labels("#pragma multi_compile _ _MAIN_LIGHT_SHADOWS\nstruct Varyings { float4 a : SV_POSITION; };\n|\n"), ["#pragma URP additional lights"]);
  const body = (before: string) => `float4 frag() : SV_Target {\n${before}    |\n    return 1;\n}`;
  assert.match((await offered(body("")))[0].edit!.text, /^InputData inputData/);
  assert.match((await offered(body("    InputData inputData = (InputData)0;\n")))[0].edit!.text, /^#if defined/);
});

test("cursor queries confirm the smallest declared keyword combination without changing the view", async () => {
  const { service: ls } = service();
  const shader = [
    'Shader "Test/Keywords" { SubShader { Pass { Name "ForwardLit" HLSLPROGRAM',
    "#pragma shader_feature_local _ NORMAL",
    "#pragma multi_compile_local _ DETAIL OTHER",
    "float4 frag() : SV_Target {",
    "#if defined(NORMAL)",
    "#if defined(DETAIL)",
    "float branchValue = sin(0.5);",
    "return branchValue;",
    "#endif",
    "#endif",
    "#if defined(UNDECLARED)",
    "return never;",
    "#endif",
    "return 0;",
    "}",
    "ENDHLSL } } }",
  ].join("\n");
  ls.setDocument(SHADER_ID, shader, 1);
  const view = await ls.fileView(SHADER_ID, noProfile);
  const branch = at(shader, 8, "branchValue");
  assert.deepEqual(await ls.requiredKeywords(SHADER_ID, branch, noProfile), ["DETAIL", "NORMAL"]);
  const hovered = await ls.hover(SHADER_ID, branch, noProfile);
  assert.equal(hovered?.title, "float branchValue");
  assert.deepEqual(hovered?.activation, ["+DETAIL", "+NORMAL"]);
  assert.ok((await ls.completion(SHADER_ID, { ...branch, col: branch.col + 4 }, noProfile)).some((item) => item.label === "branchValue"));
  assert.ok((await ls.signatureHelp(SHADER_ID, { line: 7, col: at(shader, 7, "sin(").col + 4 }, noProfile))?.signatures.length);
  for (const found of [await ls.definition(SHADER_ID, at(shader, 8, "branchValue"), noProfile), await ls.declarations(SHADER_ID, at(shader, 8, "branchValue"), noProfile)]) {
    assert.deepEqual(found, [{ fileId: SHADER_ID, ...at(shader, 7, "branchValue"), length: "branchValue".length }]);
  }
  assert.deepEqual(await ls.fileView(SHADER_ID, noProfile), view);
  // What the group has on makes way, whichever kind of pass it was chosen for.
  for (const keywords of [["OTHER"], ["OTHER@forward"], ["OTHER@gbuffer"]]) {
    assert.deepEqual(await ls.requiredKeywords(SHADER_ID, branch, { keywords, host: null }), ["DETAIL", "NORMAL"]);
    assert.equal((await ls.hover(SHADER_ID, branch, { keywords, host: null }))?.title, "float branchValue");
  }
  const never = at(shader, 12, "never");
  assert.equal(await ls.requiredKeywords(SHADER_ID, never, noProfile), null);
  assert.equal((await ls.hover(SHADER_ID, never, noProfile))?.title, "#if defined(UNDECLARED)");
});

test("a skipped line whose keywords no pass declares is read with the names it tests given values", async () => {
  const { service: ls } = service();
  const header = "Assets/Alone.hlsl";
  const text = [
    "float Fog(float x) { return x; }",
    "float frag(float color) {",
    "    float glow = 1;",
    "#if defined(_TRANSPARENT) && defined(_FOG)",
    "    float mixed = Fog(glow);",
    "    #if !defined(_FAST) && QUALITY > 1",
    "    mixed = Missing(mixed) + color.gone;",
    "    #endif",
    "#endif",
    "#if 0",
    "    float never = Lost(glow, color);",
    "#endif",
    "    return Missing(glow) + color;",
    "}",
  ].join("\n");
  ls.setDocument(header, text, 1);
  const view = await ls.fileView(header, noProfile);
  const defined = { _TRANSPARENT: "1", _FOG: "1" };
  const hovered = await ls.hover(header, at(text, 5, "Fog("), noProfile);
  assert.deepEqual([hovered?.title, hovered?.activation], ["float Fog(float x)", ["_TRANSPARENT = 1", "_FOG = 1"]]);
  assert.deepEqual((await ls.definition(header, at(text, 5, "glow"), noProfile)).map(({ line }) => line), [3]);
  // The conditions around a nested branch need their names too.
  assert.deepEqual((await ls.definition(header, at(text, 7, "mixed)"), noProfile)).map(({ line }) => line), [5]);
  assert.deepEqual((await ls.skippedBranchAt(header, 7, noProfile))?.defines, { ...defined, QUALITY: "2" });
  assert.ok((await ls.completion(header, { ...at(text, 5, "glow"), col: at(text, 5, "glow").col + 3 }, noProfile)).some(({ label }) => label === "glow"));
  assert.ok((await ls.signatureHelp(header, at(text, 5, "glow"), noProfile))?.signatures.length);
  assert.deepEqual(await ls.fileView(header, noProfile), view);

  // What is left for a search by name: not a member, not a variable of the file, not a name that is known.
  const unresolved = (line: number, name: string) => ls.unresolvedName(header, at(text, line, name), noProfile);
  assert.deepEqual(await unresolved(7, "Missing"), { name: "Missing", called: true });
  assert.deepEqual(await unresolved(13, "Missing"), { name: "Missing", called: true });
  assert.deepEqual(await unresolved(11, "Lost"), { name: "Lost", called: true });
  for (const [line, name] of [[7, "gone"], [11, "glow"], [11, "color"], [5, "Fog("], [4, "_FOG"]] as const) assert.equal(await unresolved(line, name), null, name);
});

test("a macro that a skipped include defines names its conditions and the two keywords it needs", async () => {
  const probes = [
    "#ifndef PROBES_INCLUDED",
    "#define PROBES_INCLUDED",
    "#ifndef USE_OCCLUSION",
    "#if !defined(LIGHTMAP) && (defined(PROBES_L1) || defined(PROBES_L2))",
    "    #if (MASK_KEYWORD_DECLARED & KEYWORD_TYPE_FLAG_RUNTIME_BRANCHING)",
    "        #define USE_OCCLUSION 1",
    "    #elif defined(MIXING) || defined(MASK)",
    "        #define USE_OCCLUSION 1",
    "    #endif",
    "#endif",
    "#endif",
    "#endif",
  ].join("\n");
  const { service: ls } = service({ "Assets/Probes.hlsl": { text: probes, context: null! } });
  ls.setDocument("Assets/Gi.hlsl", '#ifndef GI_INCLUDED\n#define GI_INCLUDED\n#if defined(PROBES_L1) || defined(PROBES_L2)\n#include "Probes.hlsl"\n#endif\n#endif\n', 1);
  const shader = [
    'Shader "Test/Derived" { SubShader { Pass { Name "ForwardLit" HLSLPROGRAM',
    "#pragma multi_compile _ LIGHTMAP",
    "#pragma multi_compile _ MIXING",
    "#pragma multi_compile _ MASK",
    "#pragma multi_compile _ PROBES_L1 PROBES_L2",
    '#include "Gi.hlsl"',
    "#ifdef USE_OCCLUSION",
    "float occlusion;",
    "#endif",
    "#ifdef NOWHERE",
    "float nowhere;",
    "#endif",
    "ENDHLSL } } }",
  ].join("\n");
  ls.setDocument(SHADER_ID, shader, 1);
  const found = async (keywords: string[] = []) => (await ls.skippedBranches(SHADER_ID, 1, 99, { keywords, host: null })).map(({ line, keywords }) => [line, keywords]);
  assert.deepEqual(await found(), [[7, ["MIXING", "PROBES_L1"]], [10, null]]);
  // With one of the two on, the other is enough.
  assert.deepEqual(await found(["PROBES_L1"]), [[7, ["MIXING"]], [10, null]]);
  assert.deepEqual(await found(["MASK"]), [[7, ["PROBES_L1"]], [10, null]]);
  const use = at(shader, 7, "USE_OCCLUSION");
  const defined = { fileId: "Assets/Probes.hlsl", line: 6, col: 17, length: "USE_OCCLUSION".length };
  assert.deepEqual(await ls.hover(SHADER_ID, use, noProfile), { titleTypes: [], kind: "macro", type: null, location: defined, title: [
    "#if defined(PROBES_L1) || defined(PROBES_L2)",
    "    #if !defined(LIGHTMAP) && (defined(PROBES_L1) || defined(PROBES_L2))",
    "        #if (MASK_KEYWORD_DECLARED & KEYWORD_TYPE_FLAG_RUNTIME_BRANCHING)",
    "            #define USE_OCCLUSION 1",
    "        #elif defined(MIXING) || defined(MASK)",
    "            #define USE_OCCLUSION 1",
  ].join("\n") });
  assert.deepEqual(await ls.definition(SHADER_ID, use, noProfile), [defined, { ...defined, line: 8 }]);
  // Once it is defined, the definition in effect.
  assert.equal((await ls.hover(SHADER_ID, use, { keywords: ["PROBES_L1", "MASK"], host: null }))?.title, "#define USE_OCCLUSION 1");
  assert.equal(await ls.hover(SHADER_ID, at(shader, 10, "NOWHERE"), noProfile), null);
});

test("skipped branches name the keywords that turn them on, also through macros and for a branch in a branch", async (t) => {
  const tries = t.mock.method(WorkspaceAnalyzer.prototype, "inactiveLines").mock;
  const { service: ls } = service();
  const shader = [
    'Shader "Test/Branches" { SubShader { Pass { Name "ForwardLit" HLSLPROGRAM',
    "#pragma shader_feature_local _ NORMAL",
    "#pragma multi_compile_local _ DETAIL OTHER",
    "#pragma shader_feature_local FANCY",
    "#if defined(NORMAL)",
    "#define HAS_NORMAL 1",
    "#endif",
    "#define NEEDS_TANGENT HAS_NORMAL",
    "float4 frag() : SV_Target {",
    "#if NEEDS_TANGENT",
    "float tangent;",
    "#if defined(DETAIL)",
    "#if defined(FANCY)",
    "float fancy;",
    "#endif",
    "#endif",
    "#elif defined(OTHER)",
    "float other;",
    "#else",
    "float plain;",
    "#endif",
    "#if defined(DETAIL)",
    "#endif",
    "#ifdef SHADER_API_NEVER",
    "return 1;",
    "#endif",
    "return 0;",
    "}",
    "ENDHLSL } } }",
  ].join("\n");
  ls.setDocument(SHADER_ID, shader, 1);
  const found = async (keywords: string[] = []) => (await ls.skippedBranches(SHADER_ID, 1, 99, { keywords, host: null })).map(({ line, keywords }) => [line, keywords]);
  // Not the branches inside a skipped one, nor one without a line of its own.
  assert.deepEqual(await found(), [[5, ["NORMAL"]], [10, ["NORMAL"]], [17, ["OTHER"]], [24, null]]);
  // A keyword takes the place of the one its group has on.
  assert.deepEqual(await found(["DETAIL"]), [[5, ["NORMAL"]], [10, ["NORMAL"]], [17, ["OTHER"]], [24, null]]);
  // On already: a branch that needs a keyword off has nothing to turn on.
  assert.deepEqual(await found(["NORMAL"]), [[12, ["DETAIL"]], [17, null], [19, null], [24, null]]);
  assert.deepEqual(await ls.skippedBranches(SHADER_ID, 11, 20, noProfile), [
    { line: 17, condition: "#if NEEDS_TANGENT\n#elif defined(OTHER)", keywords: ["OTHER"] },
  ]);
  // The cursor's branch: from its directive, or from inside.
  assert.deepEqual((await ls.skippedBranchAt(SHADER_ID, 10, noProfile))?.keywords, ["NORMAL"]);
  assert.deepEqual(await ls.skippedBranchAt(SHADER_ID, 14, noProfile),
    { line: 13, condition: "#if NEEDS_TANGENT\n#if defined(DETAIL)\n#if defined(FANCY)", keywords: ["DETAIL", "FANCY", "NORMAL"] });
  assert.equal(await ls.skippedBranchAt(SHADER_ID, 20, noProfile), null);
  // Typing between the directives moves them and tries nothing again; editing one does.
  await found();
  const tried = tries.callCount();
  const longer = shader.replace("float tangent;", "float tangent;\nfloat more;");
  ls.setDocument(SHADER_ID, longer, 2);
  assert.deepEqual(await found(), [[5, ["NORMAL"]], [10, ["NORMAL"]], [18, ["OTHER"]], [25, null]]);
  assert.equal(tries.callCount(), tried);
  ls.setDocument(SHADER_ID, longer.replace("defined(OTHER)", "defined(DETAIL)"), 3);
  assert.deepEqual((await found())[2], [18, ["DETAIL"]]);
});

test("keyword names are found in directives, in the lines of the pass that declares them", async () => {
  const { service: ls } = service();
  const shader = [
    'Shader "Test/Names" { SubShader {',
    'Pass { Name "First" HLSLPROGRAM',
    "#pragma multi_compile _ FOO BAR // FOO",
    "#if defined(FOO) && !BAR",
    "#elif defined(NEVER)",
    "float FOO_VALUE; float FOO;",
    "#endif",
    "ENDHLSL }",
    'Pass { Name "Second" HLSLPROGRAM',
    "#ifdef FOO",
    "#endif",
    "ENDHLSL } } }",
  ].join("\n");
  ls.setDocument(SHADER_ID, shader, 1);
  const units = await ls.keywordNames(SHADER_ID, noProfile);
  assert.deepEqual(units.map(({ passName, declared, names }) => [passName, declared.map(({ line }) => line), names.map(({ name, line, col }) => `${name}@${line}:${col}`)]), [
    ["First", [3], ["FOO@3:25", "BAR@3:29", "FOO@4:13", "BAR@4:22"]],
    ["Second", [], []],
  ]);
});

test("editing a header stops an obsolete analysis between phases", async () => {
  let entered!: () => void;
  let resume!: () => void;
  const waiting = new Promise<void>((resolve) => { entered = resolve; });
  const paused = new Promise<void>((resolve) => { resume = resolve; });
  let first = true;
  const ls = new LanguageService({
    fetchSource: async () => null,
    exists: () => false,
    declarations: () => null,
    packageContext: async () => null,
    ready: async () => {},
    async yieldAnalysis() {
      if (!first) return;
      first = false;
      entered();
      await paused;
    },
  });
  ls.setDocument(SHADER_ID, SHADER, 1);
  ls.setDocument(LIB_ID, "float4 Tint(float x) { return x; }", 1);
  const hover = () => ls.hover(SHADER_ID, at(SHADER, 10, "Tint"), noProfile);
  const old = hover();
  await waiting;
  ls.setDocument(LIB_ID, "half4 Tint(half x) { return x; }", 2);
  resume();
  assert.equal(await old, null);
  assert.equal((await hover())?.title, "half4 Tint(half x)");
});

test("language service: documents answer through their includes", async () => {
  const { service: ls } = service();
  ls.setDocument(LIB_ID, "float4 Tint(float x) { return x; }", 1);
  ls.setDocument(SHADER_ID, SHADER, 1);
  const found = await ls.definition(SHADER_ID, at(SHADER, 10, "Tint"), noProfile);
  assert.deepEqual(found, [{ fileId: LIB_ID, line: 1, col: 8, length: 4 }]);
  assert.equal((await ls.hover(SHADER_ID, at(SHADER, 10, "Tint"), noProfile))?.title, "float4 Tint(float x)");
  const references = await ls.references(LIB_ID, { line: 1, col: 8 }, noProfile);
  assert.deepEqual(references.locations.map((l) => `${l.fileId}:${l.line}`), [`${LIB_ID}:1`]);
  const rows = await ls.documentSymbols(SHADER_ID, noProfile);
  assert.deepEqual(rows.map((r) => `${r.kind} ${r.name}`), ["subshader SubShader 0", "pass Forward", "function frag"]);
  // A SubShader and a Pass end just after their closing brace.
  assert.deepEqual(rows.map((r) => r.end), [{ line: 13, col: 6 }, { line: 12, col: 10 }, undefined]);
  const completion = await ls.completion(SHADER_ID, { line: 10, col: at(SHADER, 10, "Tint").col + 2 }, noProfile);
  assert.ok(completion.some((c) => c.label === "Tint" && c.kind === "function"));
});

test("language service: a change to an included document reaches the documents including it", async () => {
  const { service: ls } = service();
  ls.setDocument(LIB_ID, "float4 Tint(float x) { return x; }", 1);
  ls.setDocument(SHADER_ID, SHADER, 1);
  const before = await ls.hover(SHADER_ID, at(SHADER, 10, "Tint"), noProfile);
  assert.equal(before?.title, "float4 Tint(float x)");
  ls.setDocument(LIB_ID, "half4 Tint(half x) { return x; }", 2);
  const after = await ls.hover(SHADER_ID, at(SHADER, 10, "Tint"), noProfile);
  assert.equal(after?.title, "half4 Tint(half x)");
  // The same version again is the same document: nothing changes.
  ls.setDocument(LIB_ID, "float Unused;", 2);
  assert.equal((await ls.hover(SHADER_ID, at(SHADER, 10, "Tint"), noProfile))?.title, "half4 Tint(half x)");
  ls.removeDocument(LIB_ID);
  assert.deepEqual(await ls.definition(SHADER_ID, at(SHADER, 10, "Tint"), noProfile), []);
});

test("cached answers match a fresh service across nested include and keyword changes", async () => {
  const { service: live } = service();
  const nested = "Assets/Nested.hlsl";
  const shader = SHADER.replace('#include', '#pragma shader_feature_local _ USE_HALF\n            #include');
  const pos = at(shader, 11, "Tint");
  const documents = new Map<string, string>([[SHADER_ID, shader], [LIB_ID, '#include "Nested.hlsl"']]);
  for (const [id, text] of documents) live.setDocument(id, text, 1);
  const header = ["#if defined(USE_HALF)", "half4 Tint(half x) { return x; }", "#else",
    "float4 Tint(float x) { return x; }", "#endif"].join("\n");
  let version = 1;
  for (const text of [null, header, "\n" + header, null, header]) {
    version++;
    if (text === null) {
      documents.delete(nested);
      live.removeDocument(nested);
    } else {
      documents.set(nested, text);
      live.setDocument(nested, text, version);
    }
    for (const keywords of [[], ["USE_HALF"]]) {
      const profile = { keywords, host: null };
      const { service: fresh } = service();
      for (const [id, source] of documents) fresh.setDocument(id, source, version);
      const answers = async (ls: LanguageService) => ({
        view: await ls.fileView(SHADER_ID, profile),
        files: await ls.unitFiles(SHADER_ID, profile),
        definition: await ls.definition(SHADER_ID, pos, profile),
        hover: await ls.hover(SHADER_ID, pos, profile),
        references: await ls.references(SHADER_ID, pos, profile),
        completion: await ls.completion(SHADER_ID, { ...pos, col: pos.col + 2 }, profile),
        signature: await ls.signatureHelp(SHADER_ID, { ...pos, col: pos.col + 5 }, profile),
        symbols: await ls.documentSymbols(SHADER_ID, profile),
      });
      const actual = await answers(live);
      assert.deepEqual(actual, await answers(fresh));
      assert.equal(actual.hover?.title, !text ? undefined : keywords.length ? "half4 Tint(half x)" : "float4 Tint(float x)");
    }
  }
});

test("only the final preprocessing round determines which paths to watch", async () => {
  const { service: ls } = service({ [LIB_ID]: { text: "#define FOUND 1", context: { kind: "standalone" } } });
  const source = '#include "Lib.hlsl"\n#ifndef FOUND\n#include "Missing.hlsl"\n#endif';
  ls.setDocument("Assets/A.hlsl", source, 1);
  const read = await ls.unitFiles("Assets/A.hlsl", noProfile);
  assert.deepEqual(read?.files, ["Assets/A.hlsl", LIB_ID]);
  assert.deepEqual(read?.candidates, []);
});

test("closing an unrelated document keeps an in-flight pass lookup", async () => {
  let started!: () => void;
  let finish!: (text: string) => void;
  const reading = new Promise<void>((resolve) => { started = resolve; });
  const pending = new Promise<string>((resolve) => { finish = resolve; });
  const ls = new LanguageService({
    fetchSource: async () => { started(); return pending; },
    exists: () => true,
    declarations: () => null,
    packageContext: async () => null,
    ready: async () => undefined,
  });
  ls.setDocument(LIB_ID, "", 1);
  const pass = ls.passAt(SHADER_ID, 10, noProfile);
  await reading;
  ls.removeDocument(LIB_ID);
  finish(SHADER);
  assert.equal((await pass)?.pass, 0);
});

test("a late include read cannot replace a newer unit or an open header", async () => {
  for (const edit of ["root", "header", "disk"]) {
    let started!: () => void;
    let finish!: (text: string) => void;
    const reading = new Promise<void>((resolve) => { started = resolve; });
    const first = new Promise<string>((resolve) => { finish = resolve; });
    let reads = 0;
    const ls = new LanguageService({
      fetchSource: async () => {
        started();
        return ++reads === 1 ? first : "half value;";
      },
      exists: (id) => id === LIB_ID,
      declarations: () => null,
      packageContext: async () => null,
      ready: async () => undefined,
    });
    const root = "Assets/A.hlsl";
    const source = '#include "Lib.hlsl"\nfloat A(){return value;}';
    const hover = async () => (await ls.hover(root, at(source, 2, edit === "root" ? "A" : "value"), noProfile))?.title;
    ls.setDocument(root, source, 1);
    const pending = hover();
    await reading;
    if (edit === "root") ls.setDocument(root, "\nhalf  A(){return 1;}", 2);
    else if (edit === "header") ls.setDocument(LIB_ID, "half value;", 1);
    else ls.hostFileChanged(LIB_ID);
    const expected = edit === "root" ? "half A()" : "half value";
    assert.equal(await hover(), expected);
    finish("float value;");
    await pending;
    assert.equal(await hover(), expected, edit);
    ls.setDocument(root, source + "\n", 3);
    assert.equal(await hover(), edit === "root" ? "float A()" : expected, edit);
  }
});

test("requests share a pass and edits keep unrelated units and host choices", async (t) => {
  const analyses = t.mock.method(WorkspaceAnalyzer.prototype, "analyze");
  const hosts = t.mock.method(WorkspaceAnalyzer.prototype, "unitFiles");
  const { service: ls } = service();
  const other = "Assets/Other.shader";
  ls.setDocument(SHADER_ID, SHADER, 1);
  ls.setDocument(other, SHADER.replace("Lib.hlsl", "Other.hlsl"), 1);
  const host = () => ls.autoHost(LIB_ID, [SHADER_ID, other], () => []);
  assert.equal(await host(), null);
  await Promise.all([ls.fileView(SHADER_ID, noProfile), ls.hover(SHADER_ID, at(SHADER, 10, "Tint"), noProfile)]);
  assert.equal(analyses.mock.callCount(), 1);
  await ls.fileView(other, noProfile);
  ls.setDocument(LIB_ID, "float4 Tint(float x) { return x; }", 1);
  assert.equal((await host())?.shader, SHADER_ID);
  assert.equal(hosts.mock.callCount(), 3);
  await ls.fileView(other, noProfile);
  await ls.fileView(SHADER_ID, noProfile);
  assert.equal(analyses.mock.callCount(), 3);
  ls.removeDocument(LIB_ID);
  assert.equal(await host(), null);
});

test("a ranked host candidate must still have its named pass and include the header in the requested profile", async () => {
  const { service: ls } = service();
  const gated = "Assets/Gated.shader";
  ls.setDocument(LIB_ID, "float4 Tint(float x) { return x; }", 1);
  ls.setDocument(gated, SHADER.replace('#include "Lib.hlsl"', '#if defined(SHADER_API_VULKAN)\n#include "Lib.hlsl"\n#endif'), 1);
  ls.setDocument(SHADER_ID, SHADER, 1);
  const validPass = { subShader: 0, pass: 0 };
  const candidates = [
    { shader: SHADER_ID, pass: { subShader: 0, pass: 1 } },
    { shader: gated, pass: validPass },
    { shader: SHADER_ID, pass: validPass },
  ];
  const current = () => true;
  const on = (platform: string) => () => [`@platform:${platform}`];
  assert.deepEqual(await ls.confirmHost(LIB_ID, candidates, on("d3d12"), current), candidates[2]);
  assert.deepEqual(await ls.confirmHost(LIB_ID, candidates, on("vulkan-android"), current), candidates[1]);
  assert.equal(await ls.autoHost(LIB_ID, [gated], on("d3d12"), current), null);
  assert.deepEqual(await ls.autoHost(LIB_ID, [gated], on("vulkan-android"), current), candidates[1]);
  // Each shader's own keywords decide, not those of another candidate.
  const vulkanElsewhere = (shader: string) => [`@platform:${shader === gated ? "d3d12" : "vulkan-android"}`];
  assert.deepEqual(await ls.confirmHost(LIB_ID, candidates, vulkanElsewhere, current), candidates[2]);
  assert.deepEqual(await ls.autoHost(LIB_ID, [gated, SHADER_ID], vulkanElsewhere, current), candidates[2]);
});

test("a failed source read can be retried", async () => {
  let attempts = 0;
  const ls = new LanguageService({
    fetchSource: async () => {
      if (++attempts === 1) throw new Error("temporary failure");
      return "float4 Tint(float x) { return x; }";
    },
    exists: (id) => id === LIB_ID,
    declarations: () => null,
    packageContext: async () => null,
    ready: async () => undefined,
  });
  ls.setDocument(SHADER_ID, SHADER, 1);
  await assert.rejects(ls.fileView(SHADER_ID, noProfile), /temporary failure/);
  assert.ok((await ls.unitFiles(SHADER_ID, noProfile))?.files.includes(LIB_ID));
});

test("an edit frees unused source text but keeps headers still in use", async () => {
  const { service: ls, fetched } = service({
    [LIB_ID]: { text: "float value;", context: { kind: "standalone" } },
  });
  const other = "Assets/Other.hlsl";
  ls.setDocument(SHADER_ID, SHADER, 1);
  ls.setDocument(other, '#include "Lib.hlsl"', 1);
  await Promise.all([ls.fileView(SHADER_ID, noProfile), ls.fileView(other, noProfile)]);
  ls.removeDocument(other);
  ls.setDocument(SHADER_ID, SHADER + "\n", 2);
  await ls.fileView(SHADER_ID, noProfile);
  assert.deepEqual(fetched, [LIB_ID]);
  ls.setDocument(SHADER_ID, SHADER.replace('#include "Lib.hlsl"', ""), 3);
  await ls.fileView(SHADER_ID, noProfile);
  ls.setDocument(SHADER_ID, SHADER, 4);
  await ls.fileView(SHADER_ID, noProfile);
  assert.deepEqual(fetched, [LIB_ID, LIB_ID]);
});

test("opening a relative header shadows the built-in include until close", async () => {
  const builtin = "<BUILTIN>/Lib.hlsl";
  const { service: ls } = service({ [builtin]: { text: "float value;", context: { kind: "standalone" } } });
  ls.setDocument(SHADER_ID, SHADER, 1);
  const files = async () => (await ls.unitFiles(SHADER_ID, noProfile))?.files;
  assert.ok((await files())?.includes(builtin));
  ls.setDocument(LIB_ID, "half value;", 1);
  assert.ok((await files())?.includes(LIB_ID));
  ls.removeDocument(LIB_ID);
  assert.ok((await files())?.includes(builtin));
});

test("language service: a host file that changed, appeared or went away is read again", async () => {
  // The project's files on disk, which the test changes between queries.
  const disk = new Map<string, string>();
  const ls = new LanguageService({
    fetchSource: async (fileId) => disk.get(fileId) ?? null,
    exists: (fileId) => disk.has(fileId),
    declarations: () => null,
    packageContext: async () => null,
    ready: async () => undefined,
  });
  ls.setDocument(SHADER_ID, SHADER, 1);
  const read = async () => {
    const { files, unresolved } = (await ls.unitFiles(SHADER_ID, noProfile))!;
    return { files, unresolved };
  };
  // A pass also reads the include Unity adds to every program.
  const UNITY_FILE = UNITY_GENERATED_FILE_ID;
  assert.deepEqual(await read(), { files: [SHADER_ID, UNITY_FILE], unresolved: ["Lib.hlsl"] });

  disk.set(LIB_ID, "float4 Tint(float x) { return x; }");
  ls.hostFileChanged(LIB_ID);
  assert.deepEqual(await read(), { files: [SHADER_ID, UNITY_FILE, LIB_ID], unresolved: [] });
  assert.deepEqual(await ls.definition(SHADER_ID, at(SHADER, 10, "Tint"), noProfile), [{ fileId: LIB_ID, line: 1, col: 8, length: 4 }]);

  disk.set(LIB_ID, "\nfloat4 Tint(float x) { return x; }");
  ls.hostFileChanged(LIB_ID);
  assert.deepEqual(await ls.definition(SHADER_ID, at(SHADER, 10, "Tint"), noProfile), [{ fileId: LIB_ID, line: 2, col: 8, length: 4 }]);

  // An open document stands over the file until it is closed.
  ls.setDocument(LIB_ID, "float4 Tint(float x) { return x; }", 1);
  ls.hostFileChanged(LIB_ID);
  assert.deepEqual(await ls.definition(SHADER_ID, at(SHADER, 10, "Tint"), noProfile), [{ fileId: LIB_ID, line: 1, col: 8, length: 4 }]);
  ls.removeDocument(LIB_ID);
  assert.deepEqual(await ls.definition(SHADER_ID, at(SHADER, 10, "Tint"), noProfile), [{ fileId: LIB_ID, line: 2, col: 8, length: 4 }]);

  disk.delete(LIB_ID);
  ls.hostFileChanged(LIB_ID);
  assert.deepEqual(await read(), { files: [SHADER_ID, UNITY_FILE], unresolved: ["Lib.hlsl"] });
});

test("language service: a document's file view carries its diagnostics; a package file's does not", async () => {
  const { service: ls } = service({ [PACKAGE_ID]: { text: "float Missing() { return Nowhere; }", context: { kind: "standalone" } } });
  ls.setDocument(LIB_ID, "float Missing() { return Nowhere; }", 1);
  const document = await ls.fileView(LIB_ID, noProfile);
  assert.deepEqual(document?.diagnostics?.map((d) => [d.code, d.line, d.col]), [["HLSL_UNRESOLVED", 1, 26]]);
  const packageFile = await ls.fileView(PACKAGE_ID, noProfile);
  assert.ok(packageFile && packageFile.tokens.length > 0);
  assert.equal(packageFile?.diagnostics, undefined);
  // A package file the index does not know has no view.
  assert.equal(await ls.fileView("Packages/com.unity.render-pipelines.universal/ShaderLibrary/Unknown.hlsl", noProfile), null);
});

test("language service: a .shader document is its own analysis host", async () => {
  const { service: ls } = service();
  ls.setDocument(LIB_ID, "float4 Tint(float x) { return x; }", 1);
  ls.setDocument(SHADER_ID, SHADER, 1);
  assert.deepEqual(await ls.analysisHost(SHADER_ID, noProfile), {
    indexShader: SHADER_ID, shader: SHADER_ID, choices: [{ subShader: 0, pass: 0, passName: "Forward", label: "Forward", lines: [5, 12] }],
    auto: { subShader: 0, pass: 0 }, active: { subShader: 0, pass: 0 },
  });
  // A workspace header is analyzed alone, in no host pass.
  assert.equal(await ls.analysisHost(LIB_ID, noProfile), false);
});

test("language service: a line of a .shader answers in the pass whose program holds it, shared code in its view pass", async () => {
  const TWO_PASSES = [
    'Shader "Test/Two"', "{", "    SubShader", "    {",
    "        HLSLINCLUDE", "        float shared;", "        ENDHLSL",
    "        Pass", "        {", '            Name "ShadowCaster"', "            HLSLPROGRAM", "            float a;", "            ENDHLSL", "        }",
    "        Pass", "        {", '            Name "Lit"', '            Tags { "LightMode" = "UniversalForward" }', "            HLSLPROGRAM", "            float b;", "            ENDHLSL", "        }",
    "    }", "}",
  ].join("\n");
  const { service: ls } = service();
  ls.setDocument(SHADER_ID, TWO_PASSES, 1);
  ls.setDocument(LIB_ID, "float x;", 1);
  const shadow = { subShader: 0, pass: 0, passName: "ShadowCaster", label: "ShadowCaster", lines: [8, 14] };
  const lit = { subShader: 0, pass: 1, passName: "Lit", label: "Lit (UniversalForward)", lines: [15, 22] };
  assert.deepEqual(await ls.passAt(SHADER_ID, 12, noProfile), shadow);
  assert.deepEqual(await ls.passAt(SHADER_ID, 20, noProfile), lit);
  // Shared code and lines outside any program show as the Forward pass unless the profile picks another.
  assert.deepEqual(await ls.passAt(SHADER_ID, 6, noProfile), lit);
  assert.deepEqual(await ls.passAt(SHADER_ID, 1, noProfile), lit);
  assert.deepEqual(await ls.passAt(SHADER_ID, 6, { keywords: [], host: { shader: SHADER_ID, pass: { subShader: 0, pass: 0 } } }), shadow);
  assert.equal(await ls.passAt(LIB_ID, 1, noProfile), null);
});

test("language service: a header document is analyzed in the host pass the profile names", async () => {
  const HOSTS_ID = "Assets/Hosts.shader";
  const HOSTS = [
    'Shader "Test/Hosts"', "{", "    SubShader", "    {",
    "        Pass", "        {", '            Name "ShadowCaster"', "            HLSLPROGRAM", '            #include "Lib.hlsl"', "            ENDHLSL", "        }",
    "        Pass", "        {", '            Name "ForwardLit"', "            HLSLPROGRAM", "            #define SCALE 2", '            #include "Lib.hlsl"', "            ENDHLSL", "        }",
    "    }", "}",
  ].join("\n");
  const OTHER_ID = "Assets/Other.shader";
  const LIB = "float Scaled(float x) { return x * SCALE; }";
  const DISK_ID = "Assets/Disk.shader";
  const { service: ls } = service({ [DISK_ID]: { text: HOSTS, context: { kind: "own-passes" } } });
  ls.setDocument(LIB_ID, LIB, 1);
  ls.setDocument(HOSTS_ID, HOSTS, 1);
  ls.setDocument(SHADER_ID, SHADER, 1);
  ls.setDocument(OTHER_ID, SHADER.replace("Lib.hlsl", "Missing.hlsl"), 1);
  const scale = at(LIB, 1, "SCALE");
  const defined = [{ fileId: HOSTS_ID, line: 16, col: 21, length: 5 }];
  assert.deepEqual(await ls.definition(LIB_ID, scale, noProfile), []);

  // Of the passes that include the header, the index's rule picks a Forward one; the shader path breaks the tie.
  const host = await ls.autoHost(LIB_ID, [SHADER_ID, OTHER_ID, HOSTS_ID], () => []);
  assert.deepEqual(host, { shader: HOSTS_ID, pass: { subShader: 0, pass: 1 } });
  assert.deepEqual(await ls.definition(LIB_ID, scale, { keywords: [], host }), defined);
  assert.deepEqual(await ls.definition(LIB_ID, scale, { keywords: [], host: { shader: HOSTS_ID, pass: null } }), defined);
  const hosted = await ls.unitFiles(LIB_ID, { keywords: [], host });
  assert.deepEqual(hosted?.files, [LIB_ID, UNITY_GENERATED_FILE_ID, HOSTS_ID]);
  // The pass starts with what Unity defines for the platform and the stage.
  assert.ok(hosted?.injected.some(([name, value]) => name === "SHADER_STAGE_FRAGMENT" && value === "1"));

  // A change to the header reaches the host pass's analysis.
  ls.setDocument(LIB_ID, `\n${LIB}`, 2);
  assert.deepEqual(await ls.definition(LIB_ID, { line: 2, col: scale.col }, { keywords: [], host }), defined);

  // A host shader that is not open is read from the host.
  assert.deepEqual(await ls.definition(LIB_ID, { line: 2, col: scale.col }, { keywords: [], host: { shader: DISK_ID, pass: { subShader: 0, pass: 1 } } }), [
    { fileId: DISK_ID, line: 16, col: 21, length: 5 },
  ]);

  // A shader that does not include the header is no host: the header is analyzed alone.
  assert.equal(await ls.autoHost(LIB_ID, [OTHER_ID], () => []), null);
  assert.deepEqual(await ls.definition(LIB_ID, { line: 2, col: scale.col }, { keywords: [], host: { shader: OTHER_ID, pass: null } }), []);
});

test("a header is analyzed as if a pass that does not include it did, after what that pass includes", async () => {
  const HOST_ID = "Assets/Assumed.shader";
  const NEW_ID = "Assets/New.hlsl";
  const HOST = [
    'Shader "Test/Assumed" { SubShader { Pass {', "HLSLPROGRAM", "#pragma shader_feature_local _DETAIL", "#define SCALE 2",
    '#include "Lib.hlsl" /* what the pass', "reads */",
    "#if defined(_DETAIL)", '#include "Detail.hlsl"', "#endif",
    "#define LATE 1", "ENDHLSL", "} } }",
  ].join("\n");
  const NEW = ["float Use() { return Base() * SCALE; }", "#if defined(_DETAIL)", "float detail;", "#endif", "float Late() { return LATE; }"].join("\n");
  const { service: ls } = service();
  ls.setDocument(LIB_ID, "float Base() { return 1; }", 1);
  ls.setDocument(HOST_ID, HOST, 1);
  ls.setDocument(NEW_ID, NEW, 1);
  const pass = { subShader: 0, pass: 0 };
  const assumed = { keywords: [], host: { shader: HOST_ID, pass, assumed: true as const } };
  const base = at(NEW, 1, "Base");
  assert.deepEqual(await ls.definition(NEW_ID, base, { keywords: [], host: { shader: HOST_ID, pass } }), []);
  assert.deepEqual(await ls.definition(NEW_ID, base, assumed), [{ fileId: LIB_ID, line: 1, col: 7, length: 4 }]);
  // The comment after the include is not cut, and the pass's own code comes after the header.
  const codes = async () => (await ls.fileView(NEW_ID, assumed))?.diagnostics?.map(({ code, line }) => [code, line]);
  assert.deepEqual(await codes(), [["HLSL_UNRESOLVED", 5]]);
  assert.deepEqual(await ls.skippedBranchAt(NEW_ID, 3, assumed), { line: 2, condition: "#if defined(_DETAIL)", keywords: ["_DETAIL"] });

  // The shader itself is analyzed without the header.
  assert.ok(!(await ls.unitFiles(HOST_ID, noProfile))?.files.includes(NEW_ID));
  assert.equal(await ls.confirmHost(NEW_ID, [{ shader: HOST_ID, pass }], () => [], () => true), null);
  // An edit of either file reaches the analysis.
  ls.setDocument(NEW_ID, `\n${NEW}`, 2);
  const moved = { ...base, line: 2 };
  assert.deepEqual(await ls.definition(NEW_ID, moved, assumed), [{ fileId: LIB_ID, line: 1, col: 7, length: 4 }]);
  ls.setDocument(HOST_ID, HOST.replace('#include "Lib.hlsl"', ""), 2);
  assert.deepEqual(await ls.definition(NEW_ID, moved, assumed), []);
});

test("the name an entry pragma gives leads to its function", async () => {
  const { service: ls } = service();
  const shader = [
    'Shader "Test/Entry" { SubShader { Pass { HLSLPROGRAM',
    "#pragma vertex Vert",
    "#pragma fragment Frag",
    "#pragma hull Missing",
    "#pragma multi_compile _ Frag2",
    '#include "Lib.hlsl"',
    "float4 Vert(float4 p : POSITION) : SV_POSITION;",
    "float4 Vert(float4 p : POSITION) : SV_POSITION { return p; }",
    "float4 Frag2() { return 0; }",
    "ENDHLSL } } }",
  ].join("\n");
  ls.setDocument(SHADER_ID, shader, 1);
  ls.setDocument(LIB_ID, "float4 Frag() : SV_Target { return 0; }", 1);
  const vertex = [{ fileId: SHADER_ID, ...at(shader, 8, "Vert"), length: 4 }];
  assert.deepEqual(await ls.definition(SHADER_ID, at(shader, 2, "Vert"), noProfile), vertex);
  assert.deepEqual(await ls.declarations(SHADER_ID, at(shader, 2, "Vert"), noProfile), vertex);
  assert.deepEqual(await ls.definition(SHADER_ID, at(shader, 3, "Frag"), noProfile), [{ fileId: LIB_ID, line: 1, col: 8, length: 4 }]);
  assert.deepEqual(await ls.definition(SHADER_ID, at(shader, 2, "vertex"), noProfile), []);
  assert.deepEqual(await ls.definition(SHADER_ID, at(shader, 4, "Missing"), noProfile), []);
  // A keyword is no entry point, whatever function has its name.
  assert.notDeepEqual((await ls.definition(SHADER_ID, at(shader, 5, "Frag2"), noProfile)).map(({ line }) => line), [9]);
});

test("language service: declarations include the branches the profile skips and every overload", async () => {
  const LIB = [
    "#if defined(MOBILE)",
    "#define REAL half",
    "#else",
    "#define REAL float",
    "#endif",
    "REAL Scale(REAL x) { return x; }",
    "float3 Scale(float3 x) { return x; }",
    "float4 Use() { return Scale(1.0).xxxx + Scale(float3(1, 1, 1)).xyzz; }",
  ].join("\n");
  const { service: ls } = service();
  ls.setDocument(LIB_ID, LIB, 1);
  const where = (found: { line: number; col: number }[]) => found.map((l) => `${l.line}:${l.col}`);
  assert.deepEqual(where(await ls.definition(LIB_ID, at(LIB, 6, "REAL"), noProfile)), ["4:9"]);
  assert.deepEqual(where(await ls.declarations(LIB_ID, at(LIB, 6, "REAL"), noProfile)), ["2:9", "4:9"]);
  assert.deepEqual(where(await ls.definition(LIB_ID, at(LIB, 8, "Scale"), noProfile)), ["6:6"]);
  assert.deepEqual(where(await ls.declarations(LIB_ID, at(LIB, 8, "Scale"), noProfile)), ["6:6", "7:8"]);
  assert.deepEqual(where(await ls.declarations(LIB_ID, at(LIB, 8, "Use"), noProfile)), ["8:8"]);
});

test("profile: the index answers only the profile it holds", () => {
  const none = { keywords: [], hostShader: null, hostPass: null };
  const header = { context: { kind: "host", shader: "Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader" } };
  // A document is always analyzed.
  assert.equal(resolveProfile(LIB_ID, none, null).source, "analysis");
  // A package header under no keywords and its own host: the index.
  assert.deepEqual(resolveProfile(PACKAGE_ID, none, header), { keywords: [], host: null, source: "index" });
  // Keywords (sorted, once each) or another host: an analysis.
  assert.deepEqual(resolveProfile(PACKAGE_ID, { ...none, keywords: ["B", "A", "B"] }, header), { keywords: ["A", "B"], host: null, source: "analysis" });
  const otherHost = resolveProfile(PACKAGE_ID, { ...none, hostShader: "Packages/com.unity.render-pipelines.universal/Shaders/SimpleLit.shader" }, header);
  assert.deepEqual([otherHost.source, otherHost.host], ["analysis", { shader: "Packages/com.unity.render-pipelines.universal/Shaders/SimpleLit.shader", pass: null }]);
  // Naming the index's own host shader without a pass is the index's own profile.
  assert.equal(resolveProfile(PACKAGE_ID, { ...none, hostShader: "Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader" }, header).source, "index");
  // A file the index analyzed in no context has only the index.
  assert.equal(resolveProfile(PACKAGE_ID, { ...none, keywords: ["A"] }, { context: null }).source, "index");
  // A .shader's chosen view pass is a host of its own.
  const shader = "Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader";
  const view = resolveProfile(shader, { ...none, hostShader: shader, hostPass: { subShader: 0, pass: 2 } }, { context: { kind: "own-passes" } });
  assert.deepEqual([view.source, view.host], ["analysis", { shader, pass: { subShader: 0, pass: 2 } }]);
});

test("a file's conditions give the names no keyword list has, with the values that split their branches", async () => {
  const { service: ls } = service();
  const header = [
    "#ifndef OPTIONS_INCLUDED",
    "#define OPTIONS_INCLUDED",
    "#ifndef SAMPLES",
    "#define SAMPLES 16",
    "#endif",
    "#define MODE_HIGH 2",
    "#define FEATURE(n) (n)",
    "#if QUALITY > 1 && defined(SHADER_API_D3D11) && UNITY_VERSION >= 60000000",
    "#elif 3 <= QUALITY",
    "#endif",
    "#if MODE == 0 || (MODE) == MODE_HIGH || MODE == 0x10u",
    "#endif",
    "#if defined(DETAIL) && !FANCY || (FLAGS & 0x4) != 0",
    "#endif",
    "#if FEATURE(LEVEL) || (COUNT + 1) * 2 > 4 || SAMPLES < 8",
    "#endif",
    "#if LATE",
    "#endif",
    "#define LATE 1",
    "#if MODE_HIGH",
    "#endif",
    "#endif",
  ].join("\n");
  ls.setDocument("Assets/Options.hlsl", header, 1);
  const found = async (keywords: string[] = []) => ls.conditionNames("Assets/Options.hlsl", 1, { keywords, host: null });
  const names = await found();
  assert.deepEqual(names.map(({ name, toggle, values }) => [name, toggle, values.join(" ")]), [
    ["SAMPLES", false, "7 8"],
    ["QUALITY", false, "1 2 3"],
    ["MODE", false, "0 0x10 MODE_HIGH"],
    ["DETAIL", true, "1"],
    ["FANCY", true, "1"],
    ["FLAGS", false, "0 0x4"],
    ["LEVEL", false, ""],
    ["COUNT", false, ""],
    ["LATE", true, "1"],
    ["MODE_HIGH", true, "1"],
  ]);
  const of = (name: string, among = names) => among.find((condition) => condition.name === name)!;
  assert.deepEqual(of("QUALITY").tests, [{ line: 8, col: 5 }, { line: 9, col: 12 }]);
  assert.deepEqual([of("SAMPLES").fallback, of("SAMPLES").defined], ["16", null]);
  assert.deepEqual(of("MODE_HIGH").defined, { value: "2", location: { fileId: "Assets/Options.hlsl", line: 6, col: 9, length: 9 } });
  assert.equal(names.filter(({ defined }) => defined).length, 1);
  // A value the profile gives stays one the reader can change.
  const given = await found([defineToken("SAMPLES", "4"), defineToken("QUALITY", "(1 + 1)")]);
  assert.deepEqual(["SAMPLES", "QUALITY"].map((name) => [of(name, given).given, of(name, given).fallback, of(name, given).defined]), [["4", "16", null], ["(1 + 1)", null, null]]);
});

test("a value given to a name stands in front of the program, and the code's own #define wins", async () => {
  const { service: ls } = service();
  const shader = (own: string) => [
    'Shader "Test/Values" { SubShader { Pass { Name "First" HLSLPROGRAM', own,
    "#if QUALITY > 1", "float detailed;", "#endif", "float4 frag() : SV_Target { return QUALITY; }", "ENDHLSL } } }",
  ].join("\n");
  const skipped = async (keywords: string[]) => (await ls.fileView(SHADER_ID, { keywords, host: null }))!.inactive.map(({ startLine }) => startLine);
  ls.setDocument(SHADER_ID, shader(""), 1);
  assert.deepEqual(await skipped([]), [4]);
  assert.deepEqual(await skipped([defineToken("QUALITY", "1")]), [4]);
  assert.deepEqual(await skipped([defineToken("QUALITY", "2")]), []);
  ls.setDocument(SHADER_ID, shader("#define QUALITY 0"), 2);
  assert.deepEqual(await skipped([defineToken("QUALITY", "2")]), [4]);
  assert.deepEqual((await ls.passDefines(SHADER_ID)), [{ pass: { subShader: 0, pass: 0 }, names: ["QUALITY"] }]);
});

test("a skipped branch that no keyword turns on names the value that does", async () => {
  const { service: ls } = service();
  const shader = [
    'Shader "Test/Options" { SubShader { Pass { Name "First" HLSLPROGRAM',
    "#pragma multi_compile _ RIM",
    "#if QUALITY > 1", "float a;", "#endif",
    "#ifdef RIM", "float b;", "#endif",
    "#ifndef PLAIN", "float c;", "#else", "float d;", "#endif",
    "#ifdef SHADER_API_METAL", "float e;", "#endif",
    "ENDHLSL } } }",
  ].join("\n");
  ls.setDocument(SHADER_ID, shader, 1);
  const found = async (keywords: string[] = []) => (await ls.skippedBranches(SHADER_ID, 1, 99, { keywords, host: null }))
    .map(({ line, keywords: on, defines }) => [line, on, defines]);
  assert.deepEqual(await found(), [[3, null, { QUALITY: "2" }], [6, ["RIM"], undefined], [11, null, { PLAIN: "1" }], [14, null, undefined]]);
  assert.deepEqual((await found([defineToken("PLAIN", "1")]))[2], [9, null, { PLAIN: null }]);
});

const programOf = (...lines: string[]) => ['Shader "Test/Program"', "{", "    SubShader", "    {", "        Pass", "        {", "            HLSLPROGRAM",
  ...lines, "            ENDHLSL", "        }", "    }", "}"].join("\n");

async function found(text: string, code: string, keywords: string[] = []) {
  const { service: ls } = service();
  ls.setDocument(SHADER_ID, text, 1);
  const view = await ls.fileView(SHADER_ID, { keywords, host: null });
  const lines = text.split("\n");
  return view!.diagnostics!.filter((item) => item.code === code).map((item) => ({ ...item, text: lines[item.line - 1].slice(item.col - 1, item.endCol - 1) }));
}

test("an entry pragma whose function is nowhere is an error, with the function it may have meant", async () => {
  const vert = "float4 vert() : SV_Position { return 0; }";
  const frag = "float4 frag() : SV_Target { return 0; }";
  const missing = await found(programOf("#pragma vertex vert", "#pragma fragment fragg", vert, frag), "HLSL_ENTRY_NOT_FOUND");
  assert.deepEqual(missing.map(({ severity, text, fixes }) => [severity, text, fixes?.map(({ edits }) => edits[0].text)]), [["error", "fragg", ["frag"]]]);
  assert.deepEqual(await found(programOf("#pragma vertex vert", "#pragma fragment frag", vert, frag), "HLSL_ENTRY_NOT_FOUND"), []);
  // A branch that is off, a macro and an include that was not found can have the function.
  assert.deepEqual(await found(programOf("#pragma fragment other", "#if defined(_A)", "float4 other() : SV_Target { return 0; }", "#endif"), "HLSL_ENTRY_NOT_FOUND"), []);
  assert.deepEqual(await found(programOf("#pragma fragment Made", "#define MAKE(x) float4 x() : SV_Target { return 0; }", "MAKE(Made)"), "HLSL_ENTRY_NOT_FOUND"), []);
  assert.deepEqual(await found(programOf("#pragma fragment other", '#include "Missing.hlsl"'), "HLSL_ENTRY_NOT_FOUND"), []);
});

test("another pass's function is not the entry function of this one", async () => {
  const pass = (...lines: string[]) => ["Pass", "{", "HLSLPROGRAM", ...lines, "ENDHLSL", "}"];
  const text = ['Shader "Test/Two" { SubShader {', ...pass("#pragma fragment frag", "float4 frag() : SV_Target { return 0; }"), ...pass("#pragma fragment frag"), "} }"].join("\n");
  assert.deepEqual((await found(text, "HLSL_ENTRY_NOT_FOUND")).map(({ line }) => line), [12]);
});

test("a kernel without its function is an error, and a header's own pragmas are not checked", async () => {
  const { service: ls } = service();
  ls.setDocument("Assets/A.compute", "#pragma kernel CSMain\n#pragma kernel Gone\n[numthreads(1,1,1)] void CSMain() {}\n", 1);
  ls.setDocument("Assets/A.hlsl", "#pragma vertex Gone\n", 1);
  assert.deepEqual((await ls.fileView("Assets/A.compute", noProfile))?.diagnostics?.map(({ code, line }) => [code, line]), [["HLSL_ENTRY_NOT_FOUND", 2]]);
  assert.deepEqual((await ls.fileView("Assets/A.hlsl", noProfile))?.diagnostics, []);
});

test("a local variable nothing reads or writes is a warning", async () => {
  const inside = (...lines: string[]) => programOf("float4 frag(float4 c : COLOR) : SV_Target {", ...lines, "return c;", "}");
  const names = async (...lines: string[]) => (await found(inside(...lines), "HLSL_UNUSED_LOCAL")).map(({ severity, text }) => [severity, text]);
  assert.deepEqual(await names("float a = 1;", "float b = 2, d;", "c.x = b;"), [["warning", "a"], ["warning", "d"]]);
  assert.deepEqual(await names("float a;", "a = 1;"), []);
  // The same letters elsewhere are other names: a swizzle, a variable of another block.
  assert.deepEqual(await names("float x = 1;", "c.x = 2;", "{ float x = 2; c.y = x; }"), [["warning", "x"]]);
  // Another variant uses it.
  assert.deepEqual(await names("float a = 1;", "#if defined(_A)", "c.x = a;", "#endif"), []);
  assert.deepEqual(await names("float a = 1;", "#define DROP(v)", "DROP(a)"), []);
  assert.deepEqual(await names("float a = 1;", "#if defined(_A)", "#define USE c.x = \\", "  a;", "#else", "#define USE", "#endif", "USE"), []);
});

test("an unused local variable is removed with its line, unless its value does something", async () => {
  const PRELUDE = ["Texture2D _T; SamplerState s; float Count(float v) { return v; }"];
  const after = async (...lines: string[]) => {
    const text = programOf(...PRELUDE, "float4 frag(float4 c : COLOR) : SV_Target {", ...lines, "return c;", "}");
    const [first] = await found(text, "HLSL_UNUSED_LOCAL");
    if (!first.fixes) return null;
    const starts = text.split("\n").reduce<number[]>((out, line) => [...out, out.at(-1)! + line.length + 1], [0]);
    const [{ line, col, endLine, endCol }] = first.fixes[0].edits;
    const left = text.slice(0, starts[line - 1] + col - 1) + text.slice(starts[endLine - 1] + endCol - 1);
    return left.slice(left.indexOf("SV_Target {\n") + "SV_Target {\n".length, left.indexOf("\nreturn c;")).split("\n");
  };
  assert.deepEqual(await after("  float a = 1; // why", "c.x = 1;"), ["c.x = 1;"]);
  assert.deepEqual(await after("float a =", "  1;", "c.x = 1;"), ["c.x = 1;"]);
  assert.deepEqual(await after("float a = 1; c.x = 1;"), ["c.x = 1;"]);
  assert.deepEqual(await after("c.x = 1; float a = 1;"), ["c.x = 1;"]);
  assert.deepEqual(await after("float a = 1, b = 2;", "c.x = b;"), ["float b = 2;", "c.x = b;"]);
  assert.deepEqual(await after("float b = 2, a[2], d = 3;", "c.x = b + d;"), ["float b = 2, d = 3;", "c.x = b + d;"]);
  assert.deepEqual(await after("if (c.x > 0) {", "float4 a = saturate(_T.Sample(s, c.xy)) * float4(1, 2, 3, asuint(c.x));", "}"), ["if (c.x > 0) {", "}"]);
  // The value writes, or may; the declaration is all a branch or a loop has; another variant has other lines.
  assert.equal(await after("float a = c.x++;"), null);
  assert.equal(await after("float a = (c.x = 1);"), null);
  assert.equal(await after("float a = (sincos(1, c.x, c.y), 2);"), null);
  assert.equal(await after("float a = Count(1);"), null);
  assert.equal(await after("uint status;", "float4 a = _T.Sample(s, c.xy, int2(0, 0), 0, status);", "c.x = status;"), null);
  assert.equal(await after("float2 a = modf(c.xy, c.zw);"), null);
  assert.equal(await after("if (c.x > 0) float a = 1;"), null);
  assert.equal(await after("for (int a = 0; c.x < 1; c.x++) { }"), null);
  assert.equal(await after("float a = 1", "#if defined(_A)", "+ 1", "#endif", ";"), null);
});

test("a misspelled name can be written as the nearest one in sight", async () => {
  const meant = async (line: string, code = "HLSL_UNRESOLVED") => (await found(programOf("#define SCALE 2", "#define TWICE(v) ((v) * 2)", "#define PASS_ON(v) v", "float4 _BaseColor; float4 GetTint() { return 1; }",
    "float4 frag(float4 positionWS : COLOR) : SV_Target {", "float uv; float4 baseColour = uv;", `    return ${line};`, "}"), code)).map(({ text, fixes = [] }) => [text, ...fixes.map(({ edits }) => edits[0].text)]);
  assert.deepEqual(await meant("positonWS"), [["positonWS", "positionWS"]]);
  // The underline is at the macro, the correction in its argument.
  assert.deepEqual(await meant("PASS_ON(positonWS)"), [["PASS_ON", "positionWS"]]);
  assert.deepEqual(await meant("baseColor"), [["baseColor", "baseColour", "_BaseColor"]]);
  assert.deepEqual(await meant("SCLAE"), [["SCLAE", "SCALE"]]);
  assert.deepEqual(await meant("GetTnit()"), [["GetTnit", "GetTint"]]);
  assert.deepEqual(await meant("TWICEE(1)"), [["TWICEE", "TWICE"]]);
  assert.deepEqual(await meant("satruate(1)"), [["satruate", "saturate"]]);
  // A variable is not called, a function is not a value, and a short name is near everything.
  assert.deepEqual(await meant("positionW()"), [["positionW"]]);
  assert.deepEqual(await meant("GetTin"), [["GetTin"]]);
  assert.deepEqual(await meant("uw"), [["uw"]]);
});

test("a misspelled ShaderLab command, value or property type can be written as what goes there", async () => {
  const meant = async (property: string, state: string) => {
    const { service: ls } = service();
    ls.setDocument(SHADER_ID, `Shader "Test/Words" { Properties { ${property} } SubShader { Pass { ${state} } } }`, 1);
    return (await ls.fileView(SHADER_ID, noProfile))!.diagnostics!.map(({ fixes = [] }) => fixes.map(({ edits }) => edits[0].text));
  };
  assert.deepEqual(await meant("", "ZWrit On"), [["ZWrite"]]);
  assert.deepEqual(await meant("", "Cull Bakc"), [["Back"]]);
  assert.deepEqual(await meant("", "Blend SrcAlpa OneMinusSrcAlpha"), [["SrcAlpha"]]);
  assert.deepEqual(await meant('_A ("A", Colr) = (1, 1, 1, 1)', ""), [["Color"]]);
  // Not the opposite of what is written.
  assert.deepEqual(await meant("", "ZWrite No"), [[]]);
  assert.deepEqual(await meant("", "SomethingElse On"), [[]]);
});

test("a local variable of shared code is unused only when every pass leaves it so", async () => {
  const text = ['Shader "Test/Shared" { SubShader {', "HLSLINCLUDE", "float F() { float a = 1; float b = 2;", "#ifdef READS", "return a;", "#else", "return 0;", "#endif", "}", "ENDHLSL",
    "Pass { HLSLPROGRAM", "#define READS", "ENDHLSL }", "Pass { HLSLPROGRAM", "ENDHLSL }", "} }"].join("\n");
  assert.deepEqual((await found(text, "HLSL_UNUSED_LOCAL")).map((item) => item.text), ["b"]);
});

test("the preprocessed program has the layout of its sources, and each line knows the line or macro call it came from", async () => {
  const { service: ls } = service();
  const text = programOf("#define NEG(x) -x", "#define PAIR(a, b) float a; float b", '#include "Lib.hlsl"', "#if defined(_ON)", "float on; // a comment", "#endif",
    "float Late(float v)", "{", "    PAIR(first,", "         second); first = -NEG(v);", "    return first.xxxx.x;", "}", "#pragma shader_feature _ON");
  ls.setDocument(SHADER_ID, text, 1);
  ls.setDocument(LIB_ID, "float lib;", 1);
  const { text: output, sources, first } = (await ls.preprocessed(SHADER_ID, 14, noProfile))!;
  const rows = output.split("\n");
  assert.equal(rows.length, sources.length);
  const from = rows.indexOf('#line 1 "Assets/Lib.hlsl"');
  assert.deepEqual(rows.slice(from), ['#line 1 "Assets/Lib.hlsl"', "float lib;", '#line 14 "Assets/Main.shader"',
    "float Late(float v)", "{", "    float first; float second", "         ; first = - -v;", "    return first.xxxx.x;", "}"]);
  assert.deepEqual(sources.slice(from), [null, { fileId: LIB_ID, line: 1, col: 1 }, null,
    ...[[14, 1], [15, 1], [16, 5], [17, 17], [18, 5], [19, 1]].map(([line, col]) => ({ fileId: SHADER_ID, line, col }))]);
  // The second argument is in the line of the call, and a macro's own line in its first use.
  assert.deepEqual([17, 9, 8, 12].map((line) => rows[first.get(SHADER_ID)?.get(line) ?? -1]?.trim()),
    ["float first; float second", "float first; float second", "; first = - -v;", undefined]);
  assert.match((await ls.preprocessed(SHADER_ID, 14, { keywords: ["_ON"], host: null }))!.text, /^float on;$/m);
});

test("the formatted preprocessed program has each statement of a macro on a line, and its lines still know their sources", async () => {
  const { service: ls } = service();
  const text = programOf("#define BOTH(name) float name(float v) { return v; } half name(half v) { return v; }", "#define DECLARE(a, b) float a; float b;",
    "#define ADD(a, b) { a += b; if (a > 1) { a = 1; } b = a; }", "BOTH(Same)", "float Late(float v)", "{", "#if defined(_ON)", "    v = 0;", "#endif", "  DECLARE(first, second);", "v = 1; v = 2;", "ADD(first, v)", "", "", "for (int i=0; i < 2; i++) { v++; }", "    return v;", "    // a comment", "}");
  ls.setDocument(SHADER_ID, text, 1);
  const line = text.split("\n").indexOf("float Late(float v)") + 1;
  const { text: output, sources, first } = (await ls.preprocessed(SHADER_ID, line, noProfile, undefined, true))!;
  const rows = output.split("\n");
  const from = rows.findIndex((row) => row.startsWith("float Same"));
  assert.deepEqual(rows.slice(from), ["float Same(float v) { return v; }", "half Same(half v) { return v; }", "float Late(float v)", "{",
    "    float first;", "    float second;;", "    v = 1; v = 2;", "    {", "        first += v;", "        if (first > 1) { first = 1; }", "        v = first;", "    }", "", "    for (int i = 0; i < 2; i++) { v++; }", "    return v;", "}"]);
  assert.equal(rows.length, sources.length);
  assert.deepEqual(sources.slice(from).map((source) => source && source.line - line), [-1, -1, 0, 1, 5, 5, 6, 7, 7, 7, 7, 7, null, 10, 11, 13]);
  assert.deepEqual([-1, 5, 11].map((offset) => rows[first.get(SHADER_ID)!.get(line + offset)!]), [rows[from], "    float first;", "    return v;"]);
});
