// What is said between material properties and HLSL, against what Unity
// answered for the same shaders (tools/oracle/shader-properties-oracle.mjs),
// and the links between the two.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import type { Diagnostic, TextEdit } from "../src/language-service/diagnostics.ts";
import { LanguageService } from "../src/language-service/language-service.ts";
import { formatMessage } from "../src/text/message.ts";
import { SourceFile } from "../src/text/source-file.ts";

type Oracle = {
  shaders: Record<string, string>;
  values: { shader: string; drawn: (number | null)[]; messages: string[] }[];
  batcher: { shader: string; code: number; reason: string; messages: string[] }[];
};
const oracle: Oracle = JSON.parse(fs.readFileSync(new URL("./shader-properties.unity.json", import.meta.url), "utf8"));
const root = new URL("../../../", import.meta.url);
const FILE = "Assets/Test.shader";
const profile = { keywords: [], host: null };
const caseName = (shader: string) => shader.split("/").at(-1)!;

const sources = new Map<string, string | null>();
function read(fileId: string): string | null {
  if (!sources.has(fileId)) {
    const file = new URL(fileId, root);
    sources.set(fileId, fileId.startsWith("Packages/") && fs.existsSync(file) ? fs.readFileSync(file, "utf8").replaceAll("\r\n", "\n") : null);
  }
  return sources.get(fileId)!;
}
const service = new LanguageService({
  fetchSource: async (fileId) => read(fileId),
  exists: (fileId) => read(fileId) !== null,
  declarations: () => null,
  packageContext: async () => null,
  ready: async () => undefined,
});
let version = 0;
async function diagnosticsOf(text: string, fileId = FILE): Promise<Diagnostic[]> {
  service.setDocument(fileId, text, ++version);
  return (await service.fileView(fileId, profile))!.diagnostics!;
}
const described = (found: Diagnostic[]) => found.map(({ code, severity, message, line }) => `${line} ${code} ${severity}: ${formatMessage(message)}`);

function applied(text: string, edits: readonly TextEdit[]): string {
  const file = new SourceFile(FILE, text);
  const offset = (line: number, col: number) => file.lineStartOffset(line) + col - 1;
  return [...edits].sort((a, b) => offset(b.line, b.col) - offset(a.line, a.col))
    .reduce((s, e) => s.slice(0, offset(e.line, e.col)) + e.text + s.slice(offset(e.endLine, e.endCol)), text);
}

test("a variable is said to miss its property where Unity's program read something else", async () => {
  for (const { shader, drawn, messages } of oracle.values) {
    assert.deepEqual(messages, [], shader);
    const [first] = drawn;
    const reads = first === 3 || first === 0.25 || (shader.endsWith("_bool") && first === 1);
    const found = await diagnosticsOf(oracle.shaders[shader]);
    assert.deepEqual(found.map(({ code, severity }) => `${code} ${severity}`), reads ? [] : ["SL_PROPERTY_TYPE warning"], shader);
    if (!reads) assert.equal(found[0].message.key, first === 0.502 ? "sl.propertyReadsGray" : "sl.propertyReadsZero", shader);
  }
});

// The program of another keyword, and a pass of another shader, are not looked at.
const NOT_SEEN = new Set(["KeywordMember", "KeywordMemberRead", "UsePass"]);

test("the SRP Batcher is said to be off where Unity says so, naming what Unity names", async () => {
  for (const { shader, code, reason, messages } of oracle.batcher) {
    const name = caseName(shader);
    if (NOT_SEEN.has(name)) continue;
    const found = await diagnosticsOf(oracle.shaders[shader]);
    const said = found.filter(({ code }) => code !== "SL_TOGGLE_KEYWORD");
    if (messages.length) {
      assert.deepEqual(said.map(({ code, severity }) => [code, severity]), [["SL_MISSING_ST", "error"]], shader);
      assert.match(messages[0], /undeclared identifier '_Map_ST'/);
      continue;
    }
    assert.equal(said.length > 0, code !== 0, `${shader}: ${reason} / ${described(said)}`);
    if (!code) continue;
    const named = reason.match(/\((\w+)\)$/)![1];
    assert.ok(said.some(({ message }) => formatMessage(message).includes(named)), `${shader}: ${reason} / ${described(said)}`);
    assert.deepEqual([...new Set(said.map(({ code }) => code))], [reason.includes("type mismatch") ? "SL_PROPERTY_TYPE" : "SL_SRP_BATCHER"], shader);
  }
});

const batcher = (name: string) => oracle.shaders[`Hidden/ShaderPropertiesOracle/${name}`];

test("each problem is at the line that has it, with the other side beside it", async () => {
  const outside = batcher("OutsideRead");
  const lineOf = (text: string, part: string, after = 0) => text.split("\n").findIndex((line, i) => i >= after && line.includes(part)) + 1;
  const [found] = await diagnosticsOf(outside);
  assert.equal(found.line, lineOf(outside, "float _Amount;"));
  assert.equal(found.col, outside.split("\n")[found.line - 1].indexOf("_Amount") + 1);

  const narrowed = batcher("SecondNarrowsType");
  const [differs] = await diagnosticsOf(narrowed);
  const second = lineOf(narrowed, 'Name "Second"');
  assert.equal(differs.line, lineOf(narrowed, "CBUFFER_START", second));
  assert.match(formatMessage(differs.message), /-float4 _Tint, \+float3 _Tint/);
  assert.deepEqual(differs.related?.map(({ line }) => line), [lineOf(narrowed, "CBUFFER_START")]);

  const mismatch = batcher("TypeMismatch");
  const [wrong] = await diagnosticsOf(mismatch);
  assert.equal(wrong.line, lineOf(mismatch, "float _Color;"));
  assert.deepEqual(wrong.related?.map(({ line }) => line), [lineOf(mismatch, "_Color (")]);
});

test("a fix leaves nothing to say", async () => {
  for (const [name, expected] of [["ScaleMissing", null], ["SecondLacksMember", ""], ["ToggleUndeclared", ""]] as const) {
    let text = batcher(name);
    // The scale and offset has a place to go once the shader has the buffer.
    if (expected === null) text = text.replace("            TEXTURE2D(_Map);", "            CBUFFER_START(UnityPerMaterial)\n            CBUFFER_END\n            TEXTURE2D(_Map);");
    // The number alone is a use of the property.
    if (name === "ToggleUndeclared") text = text.replace("            float _Use;\n", "").replace("_Color * _Use", "_Color");
    const found = await diagnosticsOf(text);
    assert.equal(found.length, 1, `${name}: ${described(found)}`);
    assert.equal(found[0].fixes?.length, 1, name);
    assert.deepEqual(described(await diagnosticsOf(applied(text, found[0].fixes![0].edits))), [], name);
  }
});

test("a property without its variable gets the declaration, not only an unknown name", async () => {
  const shader = (property: string, read: string, declare = "") => `Shader "A" { Properties { ${property} } SubShader { Pass {
    HLSLPROGRAM
    #pragma vertex Vertex
    #pragma fragment Fragment
    #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
    CBUFFER_START(UnityPerMaterial)
    CBUFFER_END
    ${declare}
    float4 Vertex(float4 p : POSITION) : SV_POSITION { return TransformObjectToHClip(p.xyz); }
    float4 Fragment() : SV_Target { return ${read}; }
    ENDHLSL
  } } }`;
  const map = '_Map ("a", 2D) = "white" {}';
  for (const [property, read, added] of [
    ['_Rim ("a", Range(0, 1)) = 1', "_Rim", "        float _Rim;\n    CBUFFER_END"],
    ['_Count ("a", Integer) = 1', "_Count", "        int _Count;\n    CBUFFER_END"],
    ['_Tint ("a", Color) = (1, 1, 1, 1)', "_Tint", "        half4 _Tint;\n    CBUFFER_END"],
    [map, "SAMPLE_TEXTURE2D(_Map, sampler_Map, float2(0, 0))", "    TEXTURE2D(_Map);\n    SAMPLER(sampler_Map);\n    CBUFFER_START"],
    [map, "_Map.Sample(sampler_LinearClamp, float2(0, 0))", "    TEXTURE2D(_Map);\n    CBUFFER_START"],
    [map, "tex2D(_Map, float2(0, 0))", "    sampler2D _Map;\n    CBUFFER_START"],
  ]) {
    const text = shader(property, read);
    const found = await diagnosticsOf(text);
    assert.deepEqual([...new Set(found.map(({ code, severity }) => `${code} ${severity}`))], ["SL_MISSING_VARIABLE error"], read);
    assert.deepEqual(found[0].related?.map(({ fileId, line }) => [fileId, line]), [[FILE, 1]]);
    const fixed = applied(text, found[0].fixes![0].edits);
    assert.ok(fixed.includes(added), fixed);
    assert.deepEqual(described(await diagnosticsOf(fixed)), [], read);
  }
  // The buffer of another file, or an include that was not found, leaves no sure place or no sure problem.
  const [alone] = await diagnosticsOf(shader('_Rim ("a", Float) = 1', "_Rim").replace(/ +CBUFFER_\w+.*\n/g, ""));
  assert.deepEqual([alone.code, alone.fixes], ["SL_MISSING_VARIABLE", undefined]);
  const unsure = await diagnosticsOf(shader('_Rim ("a", Float) = 1', "_Rim", '#include "Missing.hlsl"'));
  assert.ok(unsure.some(({ code }) => code === "HLSL_UNRESOLVED") && !unsure.some(({ code }) => code === "SL_MISSING_VARIABLE"));
});

test("a buffer is not copied over one that reads what the first lacks", async () => {
  const [found] = await diagnosticsOf(batcher("SecondAddsMember"));
  assert.equal(found.code, "SL_SRP_BATCHER");
  assert.equal(found.fixes, undefined);
});

test("a toggle whose number HLSL reads, or whose keyword another shader's pass can declare, is not said to do nothing", async () => {
  const silent = batcher("ToggleUndeclared");
  assert.deepEqual(described(await diagnosticsOf(silent)), []);
  const alone = silent.replace("            float _Use;\n", "").replace("_Color * _Use", "_Color");
  assert.deepEqual((await diagnosticsOf(alone)).map(({ code, severity }) => [code, severity]), [["SL_TOGGLE_KEYWORD", "warning"]]);
  assert.deepEqual(described(await diagnosticsOf(alone.replace("ZWrite Off", "ZWrite [_Use]"))), []);
  const usesPass = alone.replace("    SubShader\n    {\n", '    SubShader\n    {\n        UsePass "Hidden/Other/SHADOWCASTER"\n');
  assert.deepEqual(described(await diagnosticsOf(usesPass)), []);
});

test("go to, hover and references join a property and its variables in every pass", async () => {
  const text = batcher("SecondNarrowsType");
  service.setDocument(FILE, text, ++version);
  const rows = text.split("\n");
  const at = (part: string, after = 0) => {
    const row = rows.findIndex((line, i) => i >= after && line.includes(part));
    return { line: row + 1, col: rows[row].indexOf("_Tint") + 1 };
  };
  const entry = at("_Tint (");
  const variables = [at("float4 _Tint;"), at("float3 _Tint;")];
  const lines = (found: readonly { fileId: string; line: number }[]) => found.map(({ line }) => line).sort((a, b) => a - b);
  assert.deepEqual(lines(await service.definition(FILE, entry, profile)), lines(variables.map((place) => ({ fileId: FILE, ...place }))));
  for (const variable of variables) {
    assert.deepEqual(lines(await service.definition(FILE, variable, profile)), [entry.line]);
    assert.equal((await service.hover(FILE, variable, profile))!.linked, rows[entry.line - 1].trim());
  }
  assert.equal((await service.hover(FILE, entry, profile))!.linked, "float4 _Tint");
  const found = await service.referenceSearch(FILE, entry, profile, true);
  assert.ok(found!.locations.some(({ line }) => line === entry.line));
});
