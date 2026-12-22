import { test } from "node:test";
import assert from "node:assert/strict";
import { SourceFile } from "../src/text/source-file";
import { preprocess } from "../src/preprocess/preprocessor";
import { UnitServices } from "../src/services/services";
import { addUnitDiagnostics, type Diagnostic, type TextEdit } from "../src/language-service/diagnostics";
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

test("f(1, 2) with only f(float3): no overload, the candidate as a related location", () => {
  const list = diagnosticsOf(inFunction("f(1, 2);", "float f(float3 v) { return v.x; }"));
  assert.deepEqual(codes(list), ["HLSL_NO_OVERLOAD"]);
  assert.equal(formatMessage(list[0].message), "No overload of 'f' takes (int, int).");
  assert.deepEqual(list[0].related?.map((r) => [r.line, formatMessage(r.message)]), [[1, "Candidate: float f(float3 v)"]]);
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

test("valid code has no diagnostics", () => {
  assert.deepEqual(diagnosticsOf(inFunction(`float3 v = float3(1, 2, 3);
    float4 w = float4(v, 1);
    float4 s = 1;
    float3 splat = float3(c.x, c.x, c.x);
    float4x4 m4 = (float4x4)0;
    float3x3 m3 = float3x3(m4);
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
