import { test } from "node:test";
import assert from "node:assert/strict";
import { SourceFile } from "../src/text/source-file";
import { preprocess } from "../src/preprocess/preprocessor";
import { parseHlsl } from "../src/hlsl/parser";

function parse(text: string) {
  const file = new SourceFile("t.hlsl", text);
  const pp = preprocess({ segments: [{ file }], resolveInclude: () => null, loadFile: () => null });
  return parseHlsl(pp.tokens);
}

test("structs with semantic fields, cbuffer via macros, textures via macros", () => {
  const ast = parse([
    "#define CBUFFER_START(name) cbuffer name {",
    "#define CBUFFER_END };",
    "#define TEXTURE2D(n) Texture2D n",
    "struct Attributes { float4 positionOS : POSITION; float2 uv : TEXCOORD0; };",
    "CBUFFER_START(UnityPerMaterial) float4 _BaseMap_ST; half4 _BaseColor; CBUFFER_END",
    "TEXTURE2D(_BaseMap); SamplerState sampler_BaseMap;",
  ].join("\n"));
  assert.equal(ast.errors.length, 0);
  assert.deepEqual(ast.decls.map((d) => d.kind), ["StructDecl", "CBufferDecl", "VarDecl", "VarDecl"]);
  const s = ast.decls[0] as any;
  assert.deepEqual(s.fields.map((f: any) => [f.type.name, f.declarators[0].name, f.declarators[0].semantic]), [["float4", "positionOS", "POSITION"], ["float2", "uv", "TEXCOORD0"]]);
  assert.deepEqual((ast.decls[1] as any).members.map((m: any) => m.declarators[0].name), ["_BaseMap_ST", "_BaseColor"]);
  assert.equal((ast.decls[2] as any).type.name, "Texture2D");
});

test("functions, statements, casts, constructors, swizzles, templates", () => {
  const ast = parse([
    "struct Light { half3 color; };",
    "Light GetMainLight(float4 shadowCoord, uint flags = 0) {",
    "  Light l = (Light)0;",
    "  float3 v = float3(1, 2, 3).xyz * (half)shadowCoord.w;",
    "  [unroll] for (int i = 0; i < 4; ++i) { if (i == 2) break; v += i; }",
    "  StructuredBuffer<float4> b;",
    "  return l;",
    "}",
  ].join("\n"));
  assert.equal(ast.errors.length, 0, JSON.stringify(ast.errors));
  const fn = ast.decls[1] as any;
  assert.equal(fn.kind, "FunctionDecl");
  assert.equal(fn.name, "GetMainLight");
  assert.deepEqual(fn.params.map((p: any) => [p.type.name, p.name, !!p.init]), [["float4", "shadowCoord", false], ["uint", "flags", true]]);
  const kinds = fn.body.statements.map((s: any) => s.kind);
  assert.deepEqual(kinds, ["DeclStmt", "DeclStmt", "For", "DeclStmt", "Return"]);
  assert.equal(fn.body.statements[0].decl.declarators[0].init.kind, "Cast");
  assert.equal(fn.body.statements[3].decl.type.templateArgs[0].name, "float4");
});

test("template arguments with unorm/snorm element modifiers (Granite)", () => {
  const ast = parse([
    "#define GRA_UNORM unorm",
    "void Resolve(in float4 c, in RWTexture2D<GRA_UNORM float4> target, in Texture2D<snorm float2> n) { }",
  ].join("\n"));
  assert.equal(ast.errors.length, 0, JSON.stringify(ast.errors));
  const fn = ast.decls[0] as any;
  assert.deepEqual(fn.params.map((p: any) => [p.type.name, p.type.templateArgs[0]?.name ?? null, p.name]), [
    ["float4", null, "c"],
    ["RWTexture2D", "float4", "target"],
    ["Texture2D", "float2", "n"],
  ]);
});

test("namespaces and struct methods (HLSL 2021); recovery keeps going", () => {
  const ast = parse("namespace N { struct S { float a; float Get() { return a; } }; }\nint broken = ;\nfloat ok;\n");
  assert.equal(ast.decls[0].kind, "StructDecl");
  assert.equal((ast.decls[0] as any).methods[0].name, "Get");
  const last = ast.decls[ast.decls.length - 1] as any;
  assert.equal(last.declarators[0].name, "ok"); // the declaration after the error survives
  assert.ok(ast.errors.length >= 1);
});

test("namespace-qualified types in local declarations and casts", async () => {
  const { bindUnit } = await import("../src/bind/binder");
  const file = new SourceFile("t.hlsl", [
    "namespace SphericalHarmonics { struct ScalarL2 { float l0; }; }",
    "namespace UnifiedRT { struct Hit { int instanceID; }; Hit Trace() { Hit h = (Hit)0; return h; } }",
    "float F() {",
    "  SphericalHarmonics::ScalarL2 output;", // 4
    "  output.l0 = 1;",
    "  UnifiedRT::Hit hit = (UnifiedRT::Hit)0;", // 6
    "  hit = UnifiedRT::Trace();",
    "  return output.l0 + hit.instanceID;",
    "}",
  ].join("\n"));
  const pp = preprocess({ segments: [{ file }], resolveInclude: () => null, loadFile: () => null });
  const ast = parseHlsl(pp.tokens);
  assert.deepEqual(ast.errors, []);
  const bound = bindUnit(ast, pp.tokens);
  const roleAt = (line: number, word: string) => {
    const start = file.offsetOf({ line, col: file.text.split("\n")[line - 1].indexOf(word) + 1 });
    return bound.occurrences.filter((o) => pp.tokens[o.token].start === start).map((o) => `${o.role}:${o.symbolId.replace(/^.*#/, "")}`);
  };
  assert.deepEqual(roleAt(4, "ScalarL2"), ["type:struct:ScalarL2"]);
  assert.deepEqual(roleAt(5, "l0"), ["write:field:ScalarL2.l0"]);
  assert.deepEqual(roleAt(6, "Hit hit"), ["type:struct:Hit"]);
  assert.deepEqual(roleAt(7, "Trace"), ["call:function:Trace()"]);
  assert.deepEqual(roleAt(8, "instanceID"), ["read:field:Hit.instanceID"]);
});

test("anonymous struct members of a cbuffer (UnityInstancing.hlsl per-draw buffers)", () => {
  const ast = parse([
    "cbuffer PerDraw0 { struct { float4x4 a; float4x4 b; } arr0[2]; };",
    "cbuffer PerDraw1 { struct { } arr1[2]; };",
    "struct After { float x; };",
  ].join("\n"));
  assert.equal(ast.errors.length, 0);
  assert.deepEqual(ast.decls.map((d) => d.kind), ["CBufferDecl", "CBufferDecl", "StructDecl"]);
  const member = (ast.decls[0] as any).members[0];
  assert.equal(member.kind, "StructDecl");
  assert.deepEqual([member.name, member.trailing[0].name, member.fields.map((f: any) => f.declarators[0].name)], [null, "arr0", ["a", "b"]]);
});

test("an undefined block-opening macro is not a function definition (Hammersley.cs.hlsl standalone)", () => {
  // No include defines CBUFFER_START/CBUFFER_END or ADD_FUNC_SUFFIX here, so
  // `CBUFFER_END CBUFFER_START(Seq32)` reads like `type name(params)`.
  const ast = parse([
    "CBUFFER_START(Seq16)",
    "    float4 seq16[16];",
    "CBUFFER_END",
    "CBUFFER_START(Seq32)",
    "    float4 seq32[32];",
    "CBUFFER_END",
    "real4 ADD_FUNC_SUFFIX(SampleUVMapping)(UVMapping uvMapping, real param) { return 0; }",
    "float4 Proto(float2 uv);",
    "float4 Defined(float2 uv) : SV_Target { return 0; }",
    // TextureStack.hlsl: a real function whose parameter list has an unexpanded macro
    "float4 SampleFallback(int mode, TEXTURE2D_PARAM(tex, smp)) { return mode; }",
    "float4 After(float x) { return x; }",
  ].join("\n"));
  const functions = ast.decls.filter((d) => d.kind === "FunctionDecl") as any[];
  assert.deepEqual(functions.map((d) => d.name), ["Proto", "Defined", "SampleFallback", "After"]);
  assert.ok(functions[2].body, "the body after an unreadable parameter list is read");
  // the members after the parentheses are still read
  const vars = ast.decls.filter((d) => d.kind === "VarDecl").flatMap((d: any) => d.declarators.map((x: any) => x.name));
  assert.ok(vars.includes("seq32"));
});

test("recovery stops before the closing brace of the enclosing block", () => {
  const ast = parse("cbuffer B { float a = ; float b; };\nfloat4 F() { float x = 1 }\nstruct After { float y; };\n");
  assert.deepEqual((ast.decls[0] as any).members.map((m: any) => m.declarators[0].name), ["a", "b"]); // `b` after the broken initializer survives
  assert.deepEqual(ast.decls.map((d) => d.kind), ["CBufferDecl", "FunctionDecl", "StructDecl"]); // F's `}` still closes F
});

test("statements written at column 0 stay in their function", () => {
  const ast = parse([
    "float4 f(float4 c) {", "if (c.x > 1)", "return saturate(c);", "else if (c.x > 0)", "return (c);", "else", "discard;", "do", "c.x++;", "while (c.x < 1);", "return float4(1, 1, 1, 1);", "}",
    "float4 g() { return 1; }",
  ].join("\n"));
  assert.deepEqual(ast.errors, []);
  assert.equal(ast.decls.length, 2);
});
