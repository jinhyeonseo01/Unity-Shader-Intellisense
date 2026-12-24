import { test } from "node:test";
import assert from "node:assert/strict";
import { LanguageService } from "../src/language-service/language-service";
import { builtinDescription } from "../src/types/builtin-docs";
import { intrinsicSignatures, methodNames } from "../src/types/builtin-signatures";
import { intrinsicNames } from "../src/types/builtins";
import { T, type Type } from "../src/types/type";

const ID = "Assets/Main.hlsl";
const noProfile = { keywords: [], host: null };

function hovers(text: string) {
  const service = new LanguageService({
    fetchSource: async () => null, exists: () => false, declarations: () => null, packageContext: async () => null, ready: async () => undefined,
  });
  service.setDocument(ID, text, 1);
  const lines = text.split("\n");
  return (call: string) => {
    const line = lines.findIndex((entry) => entry.includes(call));
    return service.hover(ID, { line: line + 1, col: lines[line].indexOf(call) + 1 }, noProfile);
  };
}

test("hover on an intrinsic shows its signature with the types of the call, what it does and its reference page", async () => {
  const hover = hovers([
    "float4x4 _Matrix;",
    "Texture2D<float4> _Map; SamplerState sampler_Map;",
    "float4 frag(float2 uv, half3 n, float3 v) {",
    "    float angle = atan2(uv.y, uv.x);",
    "    float2 cell = frac(uv * 4);",
    "    float ndotv = dot(n, v);",
    "    half3 mixed = lerp(n, abs(n), 0.5);",
    "    float4 moved = mul(_Matrix, float4(v, 1));",
    "    float s, c; sincos(angle, s, c);",
    "    return _Map.Sample(sampler_Map, cell);",
    "}",
  ].join("\n"));
  const title = async (call: string) => (await hover(call))?.title;
  assert.equal(await title("atan2("), "float atan2(float y, float x)");
  assert.equal(await title("frac("), "float2 frac(float2 x)");
  assert.equal(await title("dot("), "float dot(half3 x, float3 y)");
  assert.equal(await title("lerp("), "float3 lerp(float3 x, float3 y, float3 s)");
  assert.equal(await title("abs("), "half3 abs(half3 x)");
  assert.equal(await title("mul("), "float4 mul(float4x4 x, float4 y)");
  assert.equal(await title("sincos("), "void sincos(float x, out float s, out float c)");
  assert.equal(await title("Sample("), "float4 Sample(SamplerState s, float2 location)");
  const found = (await hover("atan2("))!;
  assert.match(found.doc!, /^The angle of the point \(x, y\)/);
  assert.equal(found.page, "https://learn.microsoft.com/windows/win32/direct3dhlsl/dx-graphics-hlsl-atan2");
  assert.deepEqual(found.titleTypes.map(([start, length]) => found.title.slice(start, start + length)), ["float", "float", "float"]);
  assert.equal((await hover("mul("))!.overloads!.length, 6);
});

test("an intrinsic is told from a name the source declares or only mentions, and is known where nothing is compiled", async () => {
  const hover = hovers([
    "// abs(comment)",
    "float dot(float a, float b) { return a * b; }",
    "#define NEVER_USED(x) saturate(x)",
    "#if 0",
    "float off(float x) { return sqrt(x); }",
    "#endif",
    "float length;",
    "float on() { return dot(1, 2) + length; }",
  ].join("\n"));
  assert.equal(await hover("abs("), null);
  assert.equal((await hover("dot(1"))?.title, "float dot(float a, float b)");
  assert.equal((await hover("length;"))?.title, "float length");
  assert.equal((await hover("saturate("))?.title, "T saturate(T x)");
  assert.equal((await hover("sqrt("))?.title, "T sqrt(T x)");
});

test("every intrinsic and method the language service knows has a signature and a description", () => {
  const undescribed = intrinsicNames(true).filter((name) => !builtinDescription(name) || !intrinsicSignatures(name, true).length);
  const object = (name: string): Type => ({ ...T.unknown, k: "object", name, args: [] } as unknown as Type);
  const objects = ["Texture2D", "Texture2DMS", "ByteAddressBuffer", "RWByteAddressBuffer", "AppendStructuredBuffer", "ConsumeStructuredBuffer", "RWStructuredBuffer", "RayQuery"];
  const methods = objects.flatMap((name) => methodNames(object(name)).map((method) => method.name)).filter((name) => !builtinDescription(name));
  assert.deepEqual([...undescribed, ...new Set(methods)], []);
});
