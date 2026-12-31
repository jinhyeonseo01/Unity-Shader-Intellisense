import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { WorkspaceAnalyzer } from "../src/unit/workspace-analyzer";
import { PACKAGE_SOURCE_DIRS as DIRS } from "../src/preprocess/include-resolver";
import { signatureHelp, type SignatureHelp } from "../src/services/signature-help";
import { intrinsicNames, intrinsicReturnType } from "../src/types/builtins";
import { intrinsicSignatures } from "../src/types/builtin-signatures";
import { T } from "../src/types/type";

const fetchSource = async (fileId: string) => {
  const root = Object.keys(DIRS).find((r) => fileId.startsWith(`${r}/`));
  if (!root) return null;
  const abs = path.join(process.cwd(), DIRS[root], fileId.slice(root.length + 1));
  return fs.existsSync(abs) ? fs.readFileSync(abs, "utf8") : null;
};

const FILE = "<WS>/Sig.hlsl";

// Signature help where `|` stands in the text (the marker is removed).
async function helpAt(source: string): Promise<SignatureHelp | null> {
  const offset = source.indexOf("|");
  assert.ok(offset >= 0, "no cursor marker");
  const text = source.slice(0, offset) + source.slice(offset + 1);
  const analyzer = new WorkspaceAnalyzer({ fetchSource });
  analyzer.setDocument(FILE, text);
  const line = text.slice(0, offset).split("\n").length;
  const analyzed = await analyzer.analyze(FILE, line);
  assert.ok(analyzed, "analysis failed");
  return signatureHelp(analyzed!.services, FILE, offset);
}

const shown = (help: SignatureHelp, k = help.activeSignature) => {
  const sig = help.signatures[k];
  return { label: sig.label, params: sig.parameters.map(([a, b]) => sig.label.slice(a, b)) };
};

test("signature help: parameter names, modifiers, defaults and array sizes", async () => {
  const help = await helpAt([
    "float Blend(inout float3 color, const float weights[4], float scale = 1.0) { return scale; }",
    "void F() { float3 c; float w[4]; Blend(c, |) }",
  ].join("\n"));
  assert.ok(help);
  assert.deepEqual(shown(help!), {
    label: "float Blend(inout float3 color, const float weights[4], float scale = 1.0)",
    params: ["inout float3 color", "const float weights[4]", "float scale = 1.0"],
  });
  assert.equal(help!.activeParameter, 1);
});

test("signature help: same-looking parameters get separate ranges", async () => {
  const help = await helpAt([
    "float Mix(float, float) { return 0; }",
    "void F() { Mix(1, |) }",
  ].join("\n"));
  const sig = help!.signatures[0];
  assert.equal(sig.label, "float Mix(float, float)");
  assert.deepEqual(sig.parameters, [[10, 15], [17, 22]]);
  assert.equal(help!.activeParameter, 1);
});

test("signature help: commas and parentheses in comments and strings do not count", async () => {
  const help = await helpAt([
    "float Pick(float a, float b, float c) { return a; }",
    "void F() { Pick(1, /* (x, y) */ 2 // , )\n , |) }",
  ].join("\n"));
  assert.equal(help!.activeParameter, 2);
  assert.equal(shown(help!).label, "float Pick(float a, float b, float c)");
});

test("signature help: nested calls and the overload that fits the typed arguments", async () => {
  const help = await helpAt([
    "float Tone(float x, float k) { return x; }",
    "float3 Tone(float3 x, float k) { return x; }",
    "void F() { float3 v; Tone(v, max(1, 2), |) }",
  ].join("\n"));
  // Two arguments of a two-parameter function typed: the cursor is past them (no overload has a third).
  assert.equal(help!.activeParameter, 2);
  const second = await helpAt([
    "float Tone(float x, float k) { return x; }",
    "float3 Tone(float3 x, float k) { return x; }",
    "void F() { float3 v; Tone(v, max(1, |)) }",
  ].join("\n"));
  // Inside max(...): the intrinsic's signature.
  assert.deepEqual(shown(second!), { label: "T max(T x, T y)", params: ["T x", "T y"] });
  assert.equal(second!.activeParameter, 1);
  const third = await helpAt([
    "float Tone(float x, float k) { return x; }",
    "float3 Tone(float3 x, float k) { return x; }",
    "void F() { float3 v; Tone(v, |) }",
  ].join("\n"));
  assert.equal(shown(third!).label, "float3 Tone(float3 x, float k)");
});

test("signature help: nothing outside a call, in an index, or on a directive line", async () => {
  assert.equal(await helpAt("float G(float a) { return a; }\nvoid F() { G(1); | }"), null);
  assert.equal(await helpAt("float G(float a) { return a; }\nvoid F() { float w[4]; G(w[|]) }"), null);
  assert.equal(await helpAt("float G(float a) { return a; }\n#if defined(G|\n#endif"), null);
});

test("signature help: a function-like macro, every definition, the one in effect active", async () => {
  const help = await helpAt([
    "#if defined(FOO)",
    "#define PICK(a, b) a",
    "#else",
    "#define PICK(value) value",
    "#endif",
    "float F() { return PICK(1|); }",
  ].join("\n"));
  assert.equal(help!.signatures.length, 2);
  assert.deepEqual(help!.signatures.map((s) => [s.label, s.source?.line, s.source?.inEffect]), [
    ["PICK(a, b)", 2, false],
    ["PICK(value)", 4, true],
  ]);
  assert.equal(help!.activeSignature, 1);
  assert.equal(help!.activeParameter, 0);
});

test("signature help: a variadic macro keeps `...` current past its last parameter", async () => {
  const help = await helpAt("#define LOG(fmt, ...) fmt\nvoid F() { LOG(1, 2, 3|); }");
  assert.deepEqual(shown(help!), { label: "LOG(fmt, ...)", params: ["fmt", "..."] });
  assert.equal(help!.activeParameter, 1);
});

test("signature help: URP API macros from the included package sources", async () => {
  const help = await helpAt([
    '#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"',
    "TEXTURE2D(_BaseMap); SAMPLER(sampler_BaseMap);",
    "half4 F(float2 uv) { return SAMPLE_TEXTURE2D(_BaseMap, |); }",
  ].join("\n"));
  assert.ok(help, "no help for SAMPLE_TEXTURE2D");
  const active = help!.signatures[help!.activeSignature];
  assert.equal(active.label, "SAMPLE_TEXTURE2D(textureName, samplerName, coord2)");
  // URP's Core.hlsl redefines it (global mip bias) after the platform API header: that one is in effect.
  assert.deepEqual(help!.signatures.filter((s) => s.source?.inEffect).map((s) => s.source!.fileId), ["Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"]);
  assert.equal(active.source!.fileId, "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl");
  assert.ok(help!.signatures.some((s) => /^Packages\/com\.unity\.render-pipelines\.core\/ShaderLibrary\/API\//.test(s.source!.fileId) && !s.source!.inEffect));
  assert.equal(help!.activeParameter, 1);
  // A texture declared through URP's macro has its methods.
  const level = await helpAt([
    '#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"',
    "TEXTURE2D(_BaseMap); SAMPLER(sampler_BaseMap);",
    "half4 F(float2 uv) { return _BaseMap.SampleLevel(sampler_BaseMap, uv, |); }",
  ].join("\n"));
  assert.equal(level!.signatures[level!.activeSignature].label, "float4 SampleLevel(SamplerState s, float2 location, float lod)");
});

test("signature help: every intrinsic has a named signature, and a call of it a type", () => {
  const missing = intrinsicNames().filter((n) => intrinsicSignatures(n).length === 0);
  assert.deepEqual(missing, []);
  const args = Array.from({ length: 3 }, () => T.scalar("float"));
  assert.deepEqual(intrinsicNames().filter((n) => intrinsicReturnType(n, args) === T.unknown), []);
});

test("intrinsics: the legacy 1D/3D/cube samplers, attribute evaluation and tessellation factors are known", () => {
  // The editor colors exactly these names as intrinsics, so each one needs a return type and a signature.
  const names = ["tex1D", "tex1Dgrad", "tex3Dlod", "texCUBEbias", "asdouble", "D3DCOLORtoUBYTE4", "EvaluateAttributeSnapped",
    "GetRenderTargetSamplePosition", "CheckAccessFullyMapped", "ProcessTriTessFactorsAvg", "ProcessIsolineTessFactors"];
  assert.deepEqual(names.filter((n) => !intrinsicNames().includes(n)), []);
  assert.equal(intrinsicSignatures("tex3Dgrad")[0].params.join(", "), "sampler3D s, float3 t, float3 ddx, float3 ddy");
});

test("signature help: intrinsics, the overload picked by the shape of the typed arguments", async () => {
  const lerp = await helpAt("void F() { float3 a; float3 b; lerp(a, b, |) }");
  assert.deepEqual(shown(lerp!), { label: "T lerp(T x, T y, T s)", params: ["T x", "T y", "T s"] });
  assert.deepEqual(lerp!.signatures[0].builtin, { object: null });
  assert.equal(lerp!.signatures[0].describedAs, "lerp");
  assert.equal(lerp!.activeParameter, 2);
  const byShape = async (decl: string) => {
    const help = await helpAt(`void F() { ${decl} mul(x, |) }`);
    return help!.signatures[help!.activeSignature].label;
  };
  assert.equal(await byShape("float s; float x = s;"), "T mul(float x, T y)");
  assert.equal(await byShape("float3 x;"), "float mul(floatN x, floatN y)");
  assert.equal(await byShape("float4x4 x;"), "floatN mul(floatNxM x, floatM y)");
});

test("signature help: texture methods, overloads by how many arguments are typed", async () => {
  const source = (call: string) => [
    "Texture2D _T; SamplerState s;",
    `float4 F(float2 uv) { return _T.${call}; }`,
  ].join("\n");
  const sample = await helpAt(source("Sample(s, |)"));
  assert.deepEqual(sample!.signatures.map((x) => x.label), [
    "float4 Sample(SamplerState s, float2 location)",
    "float4 Sample(SamplerState s, float2 location, int2 offset)",
    "float4 Sample(SamplerState s, float2 location, int2 offset, float clamp)",
    "float4 Sample(SamplerState s, float2 location, int2 offset, float clamp, out uint status)",
  ]);
  assert.deepEqual(sample!.signatures[0].builtin, { object: "Texture2D" });
  assert.equal(sample!.activeSignature, 0);
  const third = await helpAt(source("Sample(s, uv, int2(0, 0), |)"));
  assert.equal(third!.activeSignature, 2);
  assert.equal(third!.activeParameter, 3);
  // Not a method of the type, or a receiver of no known type: nothing.
  assert.equal(await helpAt(source("Append(|)")), null);
  assert.equal(await helpAt("float4 F() { return _Nope.Sample(|); }"), null);
});

test("signature help: the overload is picked by the type of whole argument expressions", async () => {
  const tone = async (arg: string) => {
    const help = await helpAt([
      "float Tone(float x, float k) { return x; }",
      "float3 Tone(float3 x, float k) { return x; }",
      "struct S { float3 n; };",
      `void F() { float4 c; S s; Tone(${arg}, |) }`,
    ].join("\n"));
    return help!.signatures[help!.activeSignature].label;
  };
  assert.equal(await tone("c.xyz * 2"), "float3 Tone(float3 x, float k)");
  assert.equal(await tone("c.x + 1"), "float Tone(float x, float k)");
  assert.equal(await tone("float3(0, 1, 0)"), "float3 Tone(float3 x, float k)");
  assert.equal(await tone("normalize(s.n)"), "float3 Tone(float3 x, float k)");
  assert.equal(await tone("dot(c, c) > 0 ? c.w : 1"), "float Tone(float x, float k)");
  assert.equal(await tone("(float)c"), "float Tone(float x, float k)");
  const mul = async (arg: string) => {
    const help = await helpAt(`void F() { float4x4 m; float3 p; mul(${arg}, |) }`);
    return help!.signatures[help!.activeSignature].label;
  };
  assert.equal(await mul("transpose(m)"), "floatN mul(floatNxM x, floatM y)");
  assert.equal(await mul("float4(p, 1)"), "float mul(floatN x, floatN y)");
  assert.equal(await mul("m[0]"), "float mul(floatN x, floatN y)");
});

test("signature help: argument types inside a call the parser could not close", async () => {
  // The open call runs into the next statement: no binder types for its arguments.
  const help = await helpAt([
    "float Tone(float x, float k) { return x; }",
    "float3 Tone(float3 x, float k) { return x; }",
    "struct V { float3 positionWS; };",
    "float4 F(V input) {",
    "  float3 f = Tone(input.positionWS.xy * 2, |",
    "  return 0;",
    "}",
  ].join("\n"));
  assert.equal(help!.signatures[help!.activeSignature].label, "float Tone(float x, float k)");
  const vector = await helpAt([
    "float Tone(float x, float k) { return x; }",
    "float3 Tone(float3 x, float k) { return x; }",
    "struct V { float3 positionWS; };",
    "float4 F(V input) {",
    "  float3 f = Tone(input.positionWS * 2, |",
    "  return 0;",
    "}",
  ].join("\n"));
  assert.equal(vector!.signatures[vector!.activeSignature].label, "float3 Tone(float3 x, float k)");
});

test("signature help: the comment above a declaration is its documentation", async () => {
  const help = await helpAt([
    "// Brightens a color.",
    "// k: how much",
    "float3 Brighten(float3 c, float k) { return c * k; }",
    "// a macro's own note",
    "#define TWICE(x) ((x) * 2)",
    "void F() { float3 c; Brighten(c, TWICE(|)); }",
  ].join("\n"));
  assert.equal(help!.signatures[0].label, "TWICE(x)");
  assert.equal(help!.signatures[0].doc, "a macro's own note");
  const outer = await helpAt([
    "// Brightens a color.",
    "// k: how much",
    "float3 Brighten(float3 c, float k) { return c * k; }",
    "void F() { float3 c; Brighten(c, |); }",
  ].join("\n"));
  assert.equal(outer!.signatures[0].doc, "Brightens a color.\nk: how much");
  assert.equal(outer!.signatures[0].fileId, FILE);
  // URP: SampleSHVertex has a comment right above it.
  const urp = await helpAt([
    '#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"',
    "half3 F(half3 n) { return SampleSHVertex(|); }",
  ].join("\n"));
  assert.match(urp!.signatures[0].doc ?? "", /See SampleSHPixel$/);
});
