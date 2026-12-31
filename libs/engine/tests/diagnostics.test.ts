import { test } from "node:test";
import assert from "node:assert/strict";
import { SourceFile } from "../src/text/source-file";
import { preprocess } from "../src/preprocess/preprocessor";
import { UnitServices } from "../src/services/services";
import { addUnitDiagnostics, type Diagnostic, type TextEdit } from "../src/language-service/diagnostics";
import { LanguageService } from "../src/language-service/language-service";
import { formatMessage } from "../src/text/message";

const FILE = "d.hlsl";

function diagnosticsOf(text: string): Diagnostic[] {
  const file = new SourceFile(FILE, text);
  const result = preprocess({ segments: [{ file }], resolveInclude: () => null, loadFile: (id) => (id === FILE ? file : null) });
  const out: Diagnostic[] = [];
  addUnitDiagnostics(UnitServices.analyze(result), FILE, out, new Set());
  return out;
}

// `body` inside a function, after `prelude` at file scope.
const inFunction = (body: string, prelude = "") => `${prelude}\nfloat4 frag(float4 c : COLOR) : SV_Target\n{\n    ${body}\n    return 0;\n}\n`;
const codes = (list: Diagnostic[]) => list.map((d) => d.code);

function applied(text: string, edits: readonly TextEdit[]): string {
  const file = new SourceFile(FILE, text);
  const offset = (line: number, col: number) => file.lineStartOffset(line) + col - 1;
  return [...edits]
    .sort((a, b) => offset(b.line, b.col) - offset(a.line, a.col))
    .reduce((s, e) => s.slice(0, offset(e.line, e.col)) + e.text + s.slice(offset(e.endLine, e.endCol)), text);
}

// One diagnostic of `code`, and its only fix applied leaves no diagnostic.
function fixedBy(text: string, code: string, expected: string) {
  const list = diagnosticsOf(text);
  assert.deepEqual(codes(list), [code], JSON.stringify(list, null, 1));
  const fix = list[0].fixes?.[0];
  assert.ok(fix, "no fix");
  const after = applied(text, fix.edits);
  assert.ok(after.includes(expected), after);
  assert.deepEqual(diagnosticsOf(after), []);
}

test("Vector3 p = 0: one C# habit with the float3 fix, and p stays declared", () => {
  const text = inFunction("Vector3 p = 0;\n    p.x = 1;");
  const list = diagnosticsOf(text);
  assert.deepEqual(list.map((d) => [d.code, d.severity, formatMessage(d.message)]), [["HLSL_CSHARP_HABIT", "error", "'Vector3' is a C# type. HLSL writes 'float3'."]]);
  fixedBy(text, "HLSL_CSHARP_HABIT", "float3 p = 0;");
});

test("float3(1, 2): constructor arity, fixed by filling with 0", () => {
  const text = inFunction("float3 a = float3(1, 2);");
  assert.deepEqual(diagnosticsOf(text).map((d) => formatMessage(d.message)), ["'float3' takes 3 components; 2 given."]);
  fixedBy(text, "HLSL_CONSTRUCTOR_ARITY", "float3(1, 2, 0)");
});

test("float3(x): a constructor takes every component, so the fix writes the cast", () => {
  fixedBy(inFunction("float3 a = float3(c.x);"), "HLSL_CONSTRUCTOR_ARITY", "float3 a = (float3)(c.x);");
});

test("a comparison of vectors as a condition: any or all of it", () => {
  const text = inFunction("if (c > 0) return 1;");
  fixedBy(text, "HLSL_OPERAND", "if (any(c > 0)) return 1;");
  assert.deepEqual(diagnosticsOf(text)[0].fixes?.map(({ title }) => formatMessage(title)), ["Write 'any(...)'", "Write 'all(...)'"]);
});

test("a name used as what it is not, and a member that an object does not have", () => {
  const prelude = "struct S { float a; }; float f() { return 1; } Texture2D _Map; SamplerState s;";
  const said = (body: string) => diagnosticsOf(inFunction(body, prelude)).map(({ code, message }) => `${code}: ${formatMessage(message)}`);
  assert.deepEqual(said("return f;"), ["HLSL_NOT_A_VALUE: 'f' is a function, not a value."]);
  assert.deepEqual(said("return S;"), ["HLSL_NOT_A_VALUE: 'S' is a type, not a value."]);
  assert.deepEqual(said("return c();"), ["HLSL_NOT_A_VALUE: 'c' is a 'float4', not a function."]);
  assert.deepEqual(said("return _Map.Sampel(s, c.xy);"), ["HLSL_UNKNOWN_MEMBER: 'Texture2D' has no member 'Sampel'."]);
  fixedBy(inFunction("return _Map.Sampel(s, c.xy);", prelude), "HLSL_UNKNOWN_MEMBER", "_Map.Sample(s, c.xy)");
});

test("what cannot be written to, and an intrinsic with other arguments", () => {
  const said = (body: string, prelude = "") => diagnosticsOf(inFunction(body, prelude)).filter(({ severity }) => severity === "error").map(({ code, message }) => `${code}: ${formatMessage(message)}`);
  assert.deepEqual(said("k = 2;", "static const float k = 1;"), ["HLSL_NOT_ASSIGNABLE: 'k' is constant and cannot be written to."]);
  assert.deepEqual(said("c.xx = 2;"), ["HLSL_NOT_ASSIGNABLE: 'xx' repeats a component and cannot be written to."]);
  assert.deepEqual(said("b[0].x = 2;", "StructuredBuffer<float4> b;"), ["HLSL_NOT_ASSIGNABLE: The elements of a 'StructuredBuffer<float4>' are read-only."]);
  assert.deepEqual(said("Set(c.x + 1);", "void Set(out float x) { x = 1; }"), ["HLSL_NOT_ASSIGNABLE: This is a value, not a variable that can be written to."]);
  assert.deepEqual(said("c = lerp(c, 1);"), ["HLSL_NO_OVERLOAD: 'lerp' does not take (float4, int). It is T lerp(T x, T y, T s)."]);
  // A function of the same name is one more overload.
  assert.deepEqual(said("c = abs(c);", "struct S { float a; }; float abs(S s) { return s.a; }"), []);
});

test("f(1, 2) with only f(float3): no overload, the candidate as a related location", () => {
  const list = diagnosticsOf(inFunction("f(1, 2);", "float f(float3 v) { return v.x; }"));
  assert.deepEqual(codes(list), ["HLSL_NO_OVERLOAD"]);
  assert.equal(formatMessage(list[0].message), "No overload of 'f' takes (int, int).");
  assert.deepEqual(list[0].related?.map((r) => [r.line, formatMessage(r.message)]), [[1, "Candidate: float f(float3 v)"]]);
});

test("candidates that are not deprecated come first", () => {
  const files = new Map([
    [FILE, '#include "A.deprecated.hlsl"\n#include "A.hlsl"\nfloat g() { return f(1, 2, 3); }\n'],
    ["A.deprecated.hlsl", "float f(float a) { return a; }\n"],
    ["A.hlsl", "float f(float a, float b) { return a; }\n"],
  ].map(([id, text]) => [id, new SourceFile(id, text)]));
  const result = preprocess({ segments: [{ file: files.get(FILE)! }], resolveInclude: (path) => path, loadFile: (id) => files.get(id) ?? null });
  const out: Diagnostic[] = [];
  addUnitDiagnostics(UnitServices.analyze(result), FILE, out, new Set());
  assert.deepEqual(out[0].related?.map(({ fileId }) => fileId), ["A.hlsl", "A.deprecated.hlsl"]);
});

test("float3 d = c (float4): truncation warning, fixed by a swizzle", () => {
  const text = inFunction("float3 d = c;");
  assert.deepEqual(diagnosticsOf(text).map((d) => [d.code, d.severity]), [["HLSL_IMPLICIT_TRUNCATION", "warning"]]);
  fixedBy(text, "HLSL_IMPLICIT_TRUNCATION", "float3 d = c.xyz;");
  // An operator's result gets parentheses first.
  fixedBy(inFunction("float2 d = c + c;"), "HLSL_IMPLICIT_TRUNCATION", "float2 d = (c + c).xy;");
});

test("d.xyw (float3): swizzle range", () => {
  const list = diagnosticsOf(inFunction("float3 d = c.xyz;\n    float3 e = d.xyw;"));
  assert.deepEqual(list.map((d) => [d.code, formatMessage(d.message)]), [["HLSL_SWIZZLE_RANGE", "'xyw' is not a swizzle of float3."]]);
  assert.deepEqual(codes(diagnosticsOf(inFunction("float2 e = c.xg;"))), ["HLSL_SWIZZLE_RANGE"]);
});

test("v.uvv: a member its struct does not declare, fixed by a similar one", () => {
  const struct = "struct V { float4 pos; float2 uv; float2 size() { return uv; } };";
  const text = inFunction("V v = (V)0;\n    float2 a = v.uvv.xy;", struct);
  assert.deepEqual(diagnosticsOf(text).map((d) => [d.code, d.severity, formatMessage(d.message)]), [["HLSL_UNKNOWN_MEMBER", "error", "'V' has no member 'uvv'."]]);
  fixedBy(text, "HLSL_UNKNOWN_MEMBER", "v.uv.xy");
  // With no similar member, the struct is where the right one is read.
  const other = diagnosticsOf(inFunction("V v = (V)0;\n    float a = v.worldNormal;", struct));
  assert.deepEqual(other.map(({ fixes, related }) => [fixes, related?.map((at) => [at.line, formatMessage(at.message)])]), [[undefined, [[1, "'V' is declared here."]]]]);
  assert.deepEqual(diagnosticsOf(inFunction("V v[2];\n    float2 a = v[1].uv + v[0].size();", struct)), []);
});

test("a member declared in a skipped branch or by a macro without it is said to be inactive", () => {
  const branch = diagnosticsOf(inFunction("V v = (V)0;\n    float a = v.fog;", "struct V {\n    float4 pos;\n#ifdef _FOG\n    float fog;\n#endif\n};"));
  assert.deepEqual(branch.map((d) => [d.code, formatMessage(d.message), d.related?.map(({ line }) => line)]), [
    ["HLSL_UNKNOWN_MEMBER", "'V' declares 'fog' only in code that is inactive here.", [4]],
  ]);
  const macro = diagnosticsOf(inFunction("V v = (V)0;\n    uint a = v.id;", "#ifdef _INSTANCED\n#define ID uint id;\n#else\n#define ID\n#endif\nstruct V { float4 pos; ID };"));
  assert.deepEqual(macro.map((d) => formatMessage(d.message)), ["'V' declares 'id' only in code that is inactive here."]);
});

test("a missing member is not reported when an include or an error can hide it", () => {
  const use = "V v = (V)0;\n    float a = v.other;";
  assert.ok(!codes(diagnosticsOf(inFunction(use, '#include "Missing.hlsl"\nstruct V { float4 pos; };'))).includes("HLSL_UNKNOWN_MEMBER"));
  assert.ok(!codes(diagnosticsOf(inFunction(use, "struct V { float4 pos; FIELDS(1) };"))).includes("HLSL_UNKNOWN_MEMBER"));
  assert.ok(!codes(diagnosticsOf(inFunction(use, "struct V : Base { float4 pos; };"))).includes("HLSL_UNKNOWN_MEMBER"));
});

test("Light l = GetMainLight() without its include: the statement still declares l", () => {
  const list = diagnosticsOf(inFunction("Light l = GetMainLight();\n    float3 k = l.color;"));
  // Which file declares Light needs the project's symbol index; here the type is unknown and the function unresolved.
  assert.deepEqual(list.map((d) => [d.code, formatMessage(d.message)]), [
    ["HLSL_UNKNOWN_TYPE", "Unknown type 'Light'."],
    ["HLSL_UNRESOLVED", "'GetMainLight' is not declared in this unit."],
  ]);
});

test("an unknown type offers similar names", () => {
  const list = diagnosticsOf(inFunction("flaot3 v = 0;", "struct Surface { float3 n; };"));
  assert.deepEqual(codes(list), ["HLSL_UNKNOWN_TYPE"]);
  assert.deepEqual(list[0].fixes?.map(({ title }) => formatMessage(title)), ["Write 'float3'"]);
  assert.deepEqual(codes(diagnosticsOf(inFunction("Surfase s;", "struct Surface { float3 n; };")).slice(0, 1)), ["HLSL_UNKNOWN_TYPE"]);
  assert.deepEqual(diagnosticsOf(inFunction("Surfase s;", "struct Surface { float3 n; };"))[0].fixes?.map(({ title }) => formatMessage(title)), ["Write 'Surface'"]);
});

test("C# habits: Mathf and Vector3 members, Time, new", () => {
  fixedBy(inFunction("float x = Mathf.Lerp(c.x, c.y, 0.5);"), "HLSL_CSHARP_HABIT", "lerp(c.x, c.y, 0.5)");
  fixedBy(inFunction("float x = Vector3.Dot(c.xyz, c.xyz);"), "HLSL_CSHARP_HABIT", "dot(c.xyz, c.xyz)");
  fixedBy(inFunction("float t = Time.time;", "float4 _Time;"), "HLSL_CSHARP_HABIT", "_Time.y");
  fixedBy(inFunction("float3 v = new float3(1, 2, 3);"), "HLSL_CSHARP_HABIT", "float3 v = float3(1, 2, 3);");
  fixedBy(inFunction("float3 v = new Vector3(1, 2, 3);"), "HLSL_CSHARP_HABIT", "float3 v = float3(1, 2, 3);");
  fixedBy(inFunction("float3 v = Vector3(1, 2, 3);"), "HLSL_CSHARP_HABIT", "float3 v = float3(1, 2, 3);");
});

test("names of GLSL and Cg offer what HLSL writes, not a name spelled alike", () => {
  const offered = (text: string) => diagnosticsOf(text).map(({ code, fixes }) => [code, ...(fixes ?? []).map(({ title }) => formatMessage(title))]);
  fixedBy(inFunction("float x = mix(c.x, c.y, 0.5);"), "HLSL_UNRESOLVED", "lerp(c.x, c.y, 0.5)");
  fixedBy(inFunction("fixed4 v = 0;"), "HLSL_UNKNOWN_TYPE", "half4 v = 0;");
  // Not a type because of how it begins.
  fixedBy(inFunction("", "RWTexure2D<float4> t;"), "HLSL_UNKNOWN_TYPE", "RWTexture2D<float4> t;");
  assert.deepEqual(offered(inFunction("vec3 v = vec3(1, 2, 3);")), [["HLSL_UNKNOWN_TYPE", "Write 'float3'"], ["HLSL_UNRESOLVED", "Write 'float3'"]]);
  // A declared name is the shader's own.
  assert.deepEqual(offered(inFunction("fixed4 v = mix(1);", "#define fixed4 float4\nfloat mix(float x) { return x; }")), []);
  assert.deepEqual(offered(inFunction("float x = mod(c.x, 2);")), [["HLSL_UNRESOLVED"]]);
  assert.deepEqual(offered(inFunction("mat4 m = 0;")), [["HLSL_UNKNOWN_TYPE"]]);
});

test("a Built-in function offers the one of the Core package where the program has it", () => {
  const core = "float4 TransformObjectToHClip(float3 p) { return 0; }\nfloat3 TransformObjectToWorldNormal(float3 n) { return n; }";
  fixedBy(inFunction("float4 p = UnityObjectToClipPos(c);", core), "HLSL_UNRESOLVED", "TransformObjectToHClip(c.xyz)");
  fixedBy(inFunction("V v = (V)0;\n    float4 p = UnityObjectToClipPos(v.vertex);", `struct V { float4 vertex; };\n${core}`), "HLSL_UNRESOLVED", "TransformObjectToHClip(v.vertex.xyz)");
  fixedBy(inFunction("float3 n = UnityObjectToWorldNormal(c.xyz);", core), "HLSL_UNRESOLVED", "TransformObjectToWorldNormal(c.xyz)");
  assert.deepEqual(diagnosticsOf(inFunction("float4 p = UnityObjectToClipPos(c);")).map(({ code, fixes }) => [code, fixes]), [["HLSL_UNRESOLVED", undefined]]);
});

test("a function that is called and never returns a value", () => {
  const found = (declare: string, body = "return f(c.x);", pragma = "#pragma fragment frag") =>
    diagnosticsOf(`${pragma}\n${declare}\nfloat4 frag(float4 c : COLOR) : SV_Target { ${body} }\n`).filter(({ code }) => code === "HLSL_NO_RETURN").map(({ severity, line, message }) => [severity, line, formatMessage(message)]);
  const silent = "float f(float x) { x *= 2; }";
  assert.deepEqual(found(silent), [["error", 2, "'f' never returns a value. Its type is 'float'."]]);
  assert.deepEqual(found("", "c = 1;"), [["error", 3, "'frag' never returns a value. Its type is 'float4'."]]);
  // Unity compiles it while nothing calls it, and a header alone does not say what calls it.
  assert.deepEqual(found(silent, "return c;"), []);
  assert.deepEqual(found(silent, "return f(c.x);", ""), []);
  for (const fine of [
    "void f(float x) { x *= 2; }", "float f(float x);", "float f(float x) { for (int i = 0; i < 4; i++) { return x; } }",
    "float f(float x) {\n#ifdef _A\n    return x;\n#endif\n}", "#define OUT(v) return v\nfloat f(float x) { OUT(x); }", "float f(float x) { UNKNOWN(x); }",
  ]) assert.deepEqual(found(fine, "f(c.x); return c;"), [], fine);
});

// The diagnostics of a pass, which says what Unity compiles; a file alone does not.
const passes = new LanguageService({ fetchSource: async () => null, exists: () => false, declarations: () => null, packageContext: async () => null, ready: async () => undefined });
let version = 0;
async function saidOfPass(code: string, vert = "return p;") {
  passes.setDocument("Assets/Pass.shader", `Shader "Pass" { SubShader { Pass { HLSLPROGRAM
#pragma vertex vert
#pragma fragment frag
${code}
float4 vert(float4 p : POSITION) : SV_POSITION { ${vert} }
ENDHLSL
} } }`, ++version);
  const { diagnostics } = (await passes.fileView("Assets/Pass.shader", { keywords: [], host: null }))!;
  return (diagnostics ?? []).filter(({ severity }) => severity === "error" || severity === "warning").map(({ code: name, severity, message, line, related }) =>
    [`${severity === "error" ? "" : `${severity} `}${name}`, formatMessage(message), line - 3, ...(related ?? []).map((place) => place.line - 3)]);
}
const FRAG = "float4 frag() : SV_Target { return 1; }";

test("names: declared twice, too late, or in a block that has ended", async () => {
  assert.deepEqual(await saidOfPass(`float a;\nfloat a;\n${FRAG}`), [["HLSL_REDEFINITION", "'a' is declared twice.", 2, 1]]);
  assert.deepEqual(await saidOfPass(`${FRAG}\nfloat f() { return g(); }\nfloat g() { return 1; }`), [["HLSL_OUT_OF_SCOPE", "'g' is declared after this.", 2, 3]]);
  assert.deepEqual(await saidOfPass(`float f() {\n{ float a = 1; }\nreturn a; }\n${FRAG}`), [["HLSL_OUT_OF_SCOPE", "'a' is declared in a block that has ended.", 3, 2]]);
  // What a header that was not found declares is not known.
  assert.deepEqual((await saidOfPass(`#include "None.hlsl"\nfloat a;\nfloat a;\n${FRAG}`)).filter(([code]) => code === "HLSL_REDEFINITION"), []);
});

test("a syntax error is an error in a pass whose headers are all found", async () => {
  const broken = "float f() { return 1 }";
  assert.deepEqual((await saidOfPass(`${broken}\n${FRAG}`)).map(([code]) => code), ["HLSL_PARSE"]);
  assert.ok((await saidOfPass(`#include "None.hlsl"\n${broken}\n${FRAG}`)).some(([code]) => code === "warning HLSL_PARSE"));
  assert.deepEqual(diagnosticsOf(broken).map(({ code, severity }) => [code, severity]), [["HLSL_PARSE", "warning"]]);
});

test("what an included header needs is told at the line that includes it", async () => {
  const files: Record<string, string> = {
    "Assets/Needs.hlsl": "V f(V v) { return v; }\nfloat g() { return SCALE * other; }",
    "Assets/Outer.hlsl": '#include "Assets/Needs.hlsl"',
    "Assets/Types.hlsl": "struct V { float a; };\n#define SCALE 2\nfloat other;",
    "Assets/Names.hlsl": "float n() { return SCALE; }",
  };
  const service = new LanguageService({ fetchSource: async (id) => files[id] ?? null, exists: (id) => id in files, declarations: () => null, packageContext: async () => null, ready: async () => undefined });
  const said = async (...lines: string[]) => {
    service.setDocument("Assets/Own.shader", `Shader "Own" { SubShader { Pass { HLSLPROGRAM\n#pragma vertex vert\n#pragma fragment frag\n${lines.join("\n")}\nfloat4 vert(float4 p : POSITION) : SV_POSITION { return p; }\n${FRAG}\nENDHLSL\n} } }`, ++version);
    return ((await service.fileView("Assets/Own.shader", { keywords: [], host: null }))!.diagnostics ?? []).map(({ code, severity, message, line, col, endCol, related }) =>
      [`${severity} ${code}`, formatMessage(message), line - 3, col, endCol, ...(related ?? []).map((place) => `${place.fileId}:${place.line}`)]);
  };
  const needs = (header: string, line: number) => ["error HLSL_HEADER_NEEDS", `'${header}' uses 'V', which nothing before this line declares.`, line, 10, 12 + `Assets/${header}`.length, "Assets/Needs.hlsl:1"];
  assert.deepEqual(await said('#include "Assets/Needs.hlsl"'), [needs("Needs.hlsl", 1)]);
  // Through another header, and too late.
  assert.deepEqual(await said("float x;", '#include "Assets/Outer.hlsl"', '#include "Assets/Types.hlsl"'), [needs("Outer.hlsl", 2)]);
  assert.deepEqual(await said('#include "Assets/Types.hlsl"', '#include "Assets/Outer.hlsl"'), []);
  assert.deepEqual((await said('#include "Assets/Names.hlsl"')).map(([code]) => code), ["warning HLSL_HEADER_NEEDS"]);
  // What a header that was not found declares is not known.
  assert.ok(!(await said('#include "Assets/None.hlsl"', '#include "Assets/Needs.hlsl"')).some(([code]) => /HEADER_NEEDS/.test(String(code))));
});

test("a depth on one side of the position tells how the position is interpolated", async () => {
  const pass = (body: string, words = "", stage = "") => `Shader "Side" { SubShader { Pass { HLSLPROGRAM\n#pragma vertex vert\n#pragma fragment frag\nstruct V { ${words} float4 p : SV_POSITION; float2 uv : TEXCOORD0; };\nstruct W { V v; float x : TEXCOORD1; };\n${stage}\nW vert(float4 p : POSITION) { W o; o.v.p = p; o.v.uv = p.xy; o.x = 1; return o; }\nfloat frag(W i) : SV_DepthGreaterEqual { ${body} }\nENDHLSL\n} } }`;
  const said = async (...args: Parameters<typeof pass>) => {
    passes.setDocument("Assets/Side.shader", pass(...args), ++version);
    return (await passes.fileView("Assets/Side.shader", { keywords: [], host: null }))!.diagnostics!.filter(({ code }) => code === "HLSL_INTERPOLATION").map(({ severity, fixes }) => [severity, ...(fixes ?? []).flatMap(({ edits }) => edits.map(({ text }) => text))]);
  };
  const read = ["error", "linear noperspective centroid "];
  const unread = ["warning", "linear noperspective centroid "];
  // Through copies and calls, by the field that is read.
  assert.deepEqual(await said("W a = i; V b = a.v; return b.p.z;"), [read]);
  assert.deepEqual(await said("W a = i; V b = a.v; return b.uv.x;"), [unread]);
  const calls = "V part(W w) { return w.v; } float depth(V v) { return v.p.w; } float other(V v) { return v.uv.y; }";
  assert.deepEqual([await said("return depth(part(i));", "", calls), await said("return other(part(i));", "", calls), await said("return part(i).uv.x;", "", calls)], [[read], [unread], [unread]]);
  assert.deepEqual([await said("return i.v.p.z;", "linear"), await said("return i.v.p.z;", "sample")], [[["error", "noperspective centroid "]], []]);
  // The words belong to the position alone. Where its struct is in a header, none are offered for the whole parameter.
  passes.setDocument("Assets/Side.hlsl", "struct S { float4 p : SV_POSITION; float2 uv : TEXCOORD0; };", ++version);
  const shared = pass("return i.p.z;").replace("struct V", '#include "Side.hlsl"\nstruct V').replace("frag(W i)", "frag(S i)");
  passes.setDocument("Assets/Side.shader", shared, ++version);
  assert.deepEqual((await passes.fileView("Assets/Side.shader", { keywords: [], host: null }))!.diagnostics!.map(({ code, fixes }) => [code, fixes]), [["HLSL_INTERPOLATION", undefined]]);
});

test("a namespace, and a declaration in a condition", async () => {
  const space = "namespace N { float f() { return 1; } float g() { return f(); } }";
  assert.deepEqual(await saidOfPass(`${space}\nfloat h() { return N::g(); }\n${FRAG}`), []);
  assert.deepEqual(await saidOfPass(`${space}\nusing namespace N;\nfloat h() { return g(); }\n${FRAG}`), []);
  assert.deepEqual(await saidOfPass(`${space}\nfloat h() { return g(); }\n${FRAG}`), [["warning HLSL_UNRESOLVED", "'g' is not declared in this unit.", 2]]);
  assert.deepEqual(await saidOfPass(`float h(float x) {\nif (float a = x) return 1;\nreturn a; }\n${FRAG}`), [["HLSL_OUT_OF_SCOPE", "'a' is declared in a block that has ended.", 3, 2]]);
});

test("a compute shader is read with the macros of its kernel", async () => {
  const errors = async (pragma: string) => {
    passes.setDocument("Assets/C.compute", `${pragma}\n#ifdef RW\nRWTexture2D<float> t;\n#else\nTexture2D<float> t;\n#endif\n[numthreads(8, 8, 1)] void A(uint2 id : SV_DispatchThreadID) { t[id] = 1; }`, ++version);
    return ((await passes.fileView("Assets/C.compute", { keywords: [], host: null }))!.diagnostics ?? []).map(({ code }) => code);
  };
  assert.deepEqual(await errors("#pragma kernel A"), ["HLSL_NOT_ASSIGNABLE"]);
  assert.deepEqual(await errors("#pragma kernel A RW"), []);
});

test("what the vertex function runs of the fragment stage", async () => {
  const sample = "Texture2D t; SamplerState s;\nfloat4 f(float2 uv) {\nreturn t.Sample(s, uv); }";
  assert.deepEqual(await saidOfPass(`${sample}\n${FRAG}`, "return p + f(p.xy);"),
    [["HLSL_STAGE", "'Sample' chooses a mip level from neighboring fragments, and the entry function 'vert' runs it. 'SampleLevel' takes the level.", 3, 5]]);
  assert.deepEqual(await saidOfPass(`${sample}\n${FRAG}`, "f(p.xy); return p;"), []);
  // The pass is read as its fragment stage.
  assert.deepEqual(await saidOfPass(`${sample}\n#ifdef SHADER_STAGE_VERTEX\n#endif\n${FRAG}`, "return p + f(p.xy);"), []);
});

test("a struct whose fields depend on the stage is not judged for the other stage", async () => {
  const header = "Assets/Varyings.hlsl";
  const field = "uint id : SV_PrimitiveID;";
  const service = new LanguageService({
    fetchSource: async () => null, exists: (fileId) => fileId === header, declarations: () => null, packageContext: async () => null, ready: async () => undefined,
  });
  const codes = async (fields: string) => {
    service.setDocument(header, `struct V { float4 p : SV_POSITION;\n${fields}\n};`, ++version);
    service.setDocument("Assets/Stages.shader", `Shader "Stages" { SubShader { Pass { HLSLPROGRAM
#pragma vertex vert
#pragma fragment frag
#include "Varyings.hlsl"
V vert(float4 p : POSITION) { V o = (V)0; o.p = p; return o; }
float4 frag(V i) : SV_Target { return 1; }
ENDHLSL
} } }`, ++version);
    return (await service.fileView("Assets/Stages.shader", { keywords: [], host: null }))!.diagnostics!.map(({ code, line }) => [code, line]);
  };
  // A field in another file is shown where the struct is used.
  assert.deepEqual(await codes(field), [["HLSL_SEMANTIC", 5]]);
  assert.deepEqual(await codes(`#ifdef SHADER_STAGE_FRAGMENT\n${field}\n#endif`), []);
});

test("valid code has no diagnostics", () => {
  assert.deepEqual(diagnosticsOf(inFunction(`float3 v = float3(1, 2, 3);
    float4 w = float4(v, 1);
    float4 s = 1;
    float3 splat = float3(c.x, c.x, c.x);
    float4x4 m4 = (float4x4)0;
    float3x3 m3 = (float3x3)m4;
    float2 uv = c.xy;
    float k = c.x;
    half3 h = c.rgb;
    float4 p = float4(P(v, 2.2), 1);`, `float P(float a, float b) { return a; }
float3 P(float3 a, float3 b) { return a; }`)), []);
});

test("a tie between overloads goes to the one with the cheaper worst conversion", () => {
  const file = new SourceFile(FILE, `float P(float a, float b) { return a; }
float3 P(float3 a, float3 b) { return a; }
float3 Use(float3 v) { return P(v, 2.2); }
`);
  const result = preprocess({ segments: [{ file }], resolveInclude: () => null, loadFile: () => file });
  const bound = UnitServices.analyze(result).unit.bound;
  const call = bound.calls.find((c) => result.tokens[c.token].text === "P");
  assert.equal(bound.symbols.get(call!.symbolId!)?.type.key, "float3");
});
