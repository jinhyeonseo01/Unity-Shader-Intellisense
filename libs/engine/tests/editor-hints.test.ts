import { test } from "node:test";
import assert from "node:assert/strict";
import { LanguageService } from "../src/language-service/language-service";

const SHADER = "Assets/Main.shader";
const HEADER = "Assets/Lib.hlsl";
const noProfile = { keywords: [], host: null };

function service(files: Record<string, string>) {
  const made = new LanguageService({
    fetchSource: async (id) => files[id] ?? null, exists: (id) => id in files, declarations: () => null, packageContext: async () => null, ready: async () => undefined,
  });
  for (const [id, text] of Object.entries(files)) made.setDocument(id, text, 1);
  return made;
}

const shaderOf = (...lines: string[]) => ['Shader "Test/Main"', "{", "    SubShader", "    {", "        Pass", "        {", "            HLSLPROGRAM",
  ...lines, "            ENDHLSL", "        }", "    }", "}"].join("\n");

/** The 1-based position of `call` in the text. */
function at(text: string, call: string) {
  const offset = text.indexOf(call);
  assert.ok(offset >= 0, call);
  const before = text.slice(0, offset).split("\n");
  return { line: before.length, col: before.at(-1)!.length + 1 };
}

test("hover on a macro shows what it becomes under the profile, a line for each statement", async () => {
  const text = shaderOf(
    "#pragma multi_compile _ _FAST",
    "#ifdef _FAST", "#define BLEND(a, b) ((a) + (b))", "#else", "#define BLEND(a, b) lerp(a, b, WEIGHT)", "#endif",
    "#define WEIGHT 0.5",
    "#define SETUP(name) float name = 1; for (int i = 0; i < 2; i++) { name += i; }",
    "#define PLAIN 3",
    "#define WRAPPED(a) \\",
    "    BLEND(a, 2)",
    "float4 frag() : SV_Target { SETUP(total) return BLEND(total, 1) + PLAIN + SHADER_API_D3D11 + WRAPPED(3); }");
  const ls = service({ [SHADER]: text });
  const expansion = async (call: string, keywords: string[] = []) => (await ls.hover(SHADER, at(text, call), { keywords, host: null }))?.expansion;
  assert.equal(await expansion("BLEND(total"), "lerp(total, 1, 0.5)");
  assert.equal(await expansion("BLEND(total", ["_FAST"]), "((total) + (1))");
  assert.equal(await expansion("SETUP(total"), "float total = 1;\nfor (int i = 0; i < 2; i++) {\n    total += i;\n}");
  // The definition in the hover already says it.
  assert.equal(await expansion("PLAIN + "), undefined);
  assert.equal(await expansion("SHADER_API_D3D11"), "1");
  // A definition that goes on in the next line is shown without the mark of that.
  assert.equal((await ls.hover(SHADER, at(text, "WRAPPED(3"), { keywords: [], host: null }))?.title, "#define WRAPPED(a)");
  assert.equal(await expansion("WRAPPED(3"), "lerp(3, 2, 0.5)");
});

test("an #endif far from its #if shows the condition, unless a comment does", async () => {
  const filler = Array.from({ length: 10 }, (_, i) => `float f${i};`);
  const text = ["#if defined(OUTER) \\", "    && 1", "#ifdef INNER", "float a;", "#endif", ...filler, "#else", "#ifndef FAR", ...filler, "#endif", "#endif",
    "#if NOTED", ...filler, "#endif // NOTED", "#endif"].join("\n");
  const ls = service({ [HEADER]: text });
  const hints = (await ls.inlayHints(HEADER, 1, text.split("\n").length, { endif: true, macroTypes: false }, noProfile)).endif;
  assert.deepEqual(hints.map(({ line, col, text: shown }) => [line, col, shown]), [[28, 7, "#ifndef FAR"], [29, 7, "#if defined(OUTER) && 1"]]);
  assert.deepEqual((await ls.inlayHints(HEADER, 1, 28, { endif: true, macroTypes: false }, noProfile)).endif.length, 1);
});

test("a macro that stands for a type shows the type the profile gives it, in the lines of its pass", async () => {
  const text = shaderOf("#pragma multi_compile _ _LOW", "#ifdef _LOW", "#define real3 half3", "#else", "#define real3 float3", "#endif",
    "#define ONE 1", "real3 tint(real3 c) { return c * ONE; }");
  const ls = service({ [SHADER]: text });
  const { line, col } = at(text, "real3 tint(");
  const hints = async (keywords: string[]) => (await ls.inlayHints(SHADER, 1, 99, { endif: true, macroTypes: true }, { keywords, host: null })).macroTypes;
  assert.deepEqual(await hints([]), [{ line, col: col + 5, text: "float3" }, { line, col: col + 16, text: "float3" }]);
  assert.deepEqual((await hints(["_LOW"])).map(({ text: shown }) => shown), ["half3", "half3"]);
});

test("names that the conditions skip are found with the condition and the keywords that turn them on", async () => {
  const lib = ["#ifndef LIB_INCLUDED", "#define LIB_INCLUDED",
    "#if defined(_LIGHTS)", "struct LightData { float x; };", "float LightAmount(float x) {", "    float LightLocal = x;", "    return LightLocal;", "}",
    "#define LIGHT_COUNT 4",
    "#if defined(NOWHERE_SET)", "float LightNever() { return 0; }", "#endif", "#endif",
    "float LightAlways() { return 1; }", "#endif"].join("\n");
  const text = shaderOf("#pragma multi_compile _ _LIGHTS", '#include "Lib.hlsl"', "float4 frag() : SV_Target {", "    return Lig;", "}");
  const ls = service({ [SHADER]: text, [HEADER]: lib });
  const position = at(text, "Lig;");
  const found = await ls.skippedNames(SHADER, position, "lig", new Set(["LightAlways"]), noProfile);
  assert.deepEqual(found.map(({ name, kind, condition, line }) => [name, kind, condition, line]), [
    ["LightData", "struct", "#if defined(_LIGHTS)", 4], ["LightNever", "function", "#if defined(NOWHERE_SET)", 11],
    ["LIGHT_COUNT", "macro", "#if defined(_LIGHTS)", 9], ["LightAmount", "function", "#if defined(_LIGHTS)", 5]]);
  const keywords = (name: string) => ls.keywordsOfSkipped(SHADER, position, found.find((entry) => entry.name === name)!, noProfile);
  assert.deepEqual(await keywords("LightAmount"), ["_LIGHTS"]);
  assert.equal(await keywords("LightNever"), null);
  assert.deepEqual(await ls.skippedNames(SHADER, position, "lig", new Set(), { keywords: ["_LIGHTS"], host: null }).then((names) => names.map(({ name }) => name)), ["LightNever"]);
});
