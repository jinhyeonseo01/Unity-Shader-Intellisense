// Checks the TextMate grammars build.mjs writes to dist/syntaxes, with the
// tokenizer and regex engine of the VS Code the extension supports (the
// versions of vscode-textmate and vscode-oniguruma it bundles):
//
// - a sample .shader gets the scopes the grammars are for: property
//   declarations and attributes, render state and Stencil values, Unity
//   pragmas, HLSL types and semantics inside the program block
// - declarations as a hover shows them have their types and names colored:
//   VS Code asks for no semantic tokens there
// - every shader and header of Packages/ and of the e2e fixtures tokenizes
//   and ends in the root state, with no rule left open
//
//   node apps/vscode/scripts/check-grammars.mjs   (after build.mjs)

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import oniguruma from "vscode-oniguruma";
import textmate from "vscode-textmate";

const extensionRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(extensionRoot, "..", "..");
const syntaxes = path.join(extensionRoot, "dist", "syntaxes");
const FILES = { "source.hlsl": "hlsl.tmLanguage.json", "source.shaderlab": "shaderlab.tmLanguage.json" };

const wasm = path.join(path.dirname(createRequire(import.meta.url).resolve("vscode-oniguruma")), "onig.wasm");
await oniguruma.loadWASM(fs.readFileSync(wasm).buffer);
const registry = new textmate.Registry({
  onigLib: Promise.resolve({
    createOnigScanner: (patterns) => new oniguruma.OnigScanner(patterns),
    createOnigString: (text) => new oniguruma.OnigString(text),
  }),
  loadGrammar: async (scopeName) => {
    const file = FILES[scopeName];
    if (!file) return null;
    const grammarPath = path.join(syntaxes, file);
    return textmate.parseRawGrammar(fs.readFileSync(grammarPath, "utf8"), grammarPath);
  },
});
const shaderlab = await registry.loadGrammar("source.shaderlab");
const hlsl = await registry.loadGrammar("source.hlsl");

const failures = [];

// Each line's tokens ({ start, scopes }) and the state after the last line.
function tokenize(grammar, text) {
  let state = textmate.INITIAL;
  const lines = text.split(/\r?\n/).map((line) => {
    const result = grammar.tokenizeLine(line, state);
    state = result.ruleStack;
    return { text: line, tokens: result.tokens.map((token) => ({ start: token.startIndex, scopes: token.scopes })) };
  });
  return { lines, state };
}

const SAMPLE = [
  'Shader "Examples/Grammar"',
  "{",
  "    Properties",
  "    {",
  '        [HDR] _Color ("Color", Color) = (1, 1, 1, 1)',
  "        [Header(Surface Options)] [Space(10)]",
  '        [Toggle(_RIM_LIGHT)] _RimLight ("Rim", Float) = 0',
  '        [Enum(UnityEngine.Rendering.CullMode)] _Cull ("Cull", Float) = 2',
  '        [Enum(Both, 0, Front, 2)] _Side ("Side", Float) = 0',
  '        [KeywordEnum(None, Additive)] _Mode ("Mode", Float) = 0',
  '        [MyDrawer(3)] _Mine ("Mine", Float) = 0',
  "    }",
  "    SubShader",
  "    {",
  "        /* Render state */",
  "        ZWrite [_ZWrite]",
  "        Stencil { Ref 1 Pass Replace }",
  "        Pass",
  "        {",
  "            HLSLPROGRAM",
  "            #pragma vertex vert",
  "            float4 vert(float2 uv : TEXCOORD0) : SV_POSITION { return 0; }",
  "            ENDHLSL",
  "        }",
  "    }",
  "}",
].join("\n");

// [text, a scope at its first character]: the text's first occurrence in the sample.
const EXPECTED = [
  ["HDR", "entity.other.attribute-name.shaderlab"],
  ["_Color", "variable.other.property.shaderlab"],
  ["Color)", "support.type.shaderlab"],
  ["Header", "entity.other.attribute-name.shaderlab"],
  ["Surface Options", "string.unquoted.attribute.shaderlab"],
  ["10)", "constant.numeric.integer.shaderlab"],
  ["_RIM_LIGHT", "entity.name.function.preprocessor.shaderlab"],
  ["_RimLight", "variable.other.property.shaderlab"],
  ["UnityEngine", "entity.name.namespace.shaderlab"],
  ["Rendering.", "entity.name.namespace.shaderlab"],
  ["CullMode", "entity.name.type.enum.shaderlab"],
  ["_Cull ", "variable.other.property.shaderlab"],
  ["Both", "variable.other.enummember.shaderlab"],
  ["Front", "variable.other.enummember.shaderlab"],
  ["2)] _Side", "constant.numeric.integer.shaderlab"],
  ["Additive", "variable.other.enummember.shaderlab"],
  ["MyDrawer", "entity.other.attribute-name.shaderlab"],
  ["/* Render state */", "comment.block.shaderlab"],
  ["ZWrite", "keyword.other.shaderlab"],
  ["_ZWrite", "variable.other.property.shaderlab"],
  ["Replace", "constant.language.shaderlab"],
  ["HLSLPROGRAM", "keyword.other.shaderlab"],
  // The scope names of VS Code's own grammars, so a theme colors them as before.
  ["#pragma", "keyword.control.directive.hlsl"],
  // Only the extension's grammar knows Unity's pragmas.
  ["vertex", "keyword.control.directive.pragma.hlsl"],
  ["float4", "support.type.hlsl"],
  ["float4", "meta.embedded.block.hlsl"],
  ["SV_POSITION", "variable.other.constant.semantic.system.hlsl"],
  ["TEXCOORD0", "support.variable.semantic.hlsl"],
];

const HLSL_SAMPLE = [
  "struct Attributes",
  "Varyings ToonVertex(Interpolators input, inout float3 normalWS)",
  "SurfaceData surfaceData",
  "StructuredBuffer<LightData> _Lights",
  "#pragma multi_compile _ _FIRST _SECOND",
  "#if defined _THIRD",
  "return color;",
].join("\n");

const HLSL_EXPECTED = [
  ["struct", "storage.type.hlsl"],
  ["Attributes", "entity.name.type.hlsl"],
  ["Varyings", "entity.name.type.hlsl"],
  ["ToonVertex", "entity.name.function.hlsl"],
  ["Interpolators", "entity.name.type.hlsl"],
  ["input", "variable.other.hlsl"],
  ["inout", "storage.modifier.hlsl"],
  ["float3", "support.type.hlsl"],
  ["normalWS", "variable.other.hlsl"],
  ["SurfaceData", "entity.name.type.hlsl"],
  ["surfaceData", "variable.other.hlsl"],
  ["StructuredBuffer", "support.type.hlsl"],
  ["LightData", "entity.name.type.hlsl"],
  ["_Lights", "variable.other.hlsl"],
  // Two names in a row that are no declaration.
  ["_FIRST", null],
  ["defined", null],
  ["return", "keyword.control.hlsl"],
  ["color", null],
];

function checkSample(name, grammar, text, expected) {
  const { lines, state } = tokenize(grammar, text);
  for (const [word, scope] of expected) {
    const line = lines.find((candidate) => candidate.text.includes(word));
    const start = line?.text.indexOf(word) ?? -1;
    const token = line?.tokens.findLast((candidate) => candidate.start <= start);
    const found = scope === null ? token?.scopes.length === 1 : token?.scopes.includes(scope);
    if (!found) failures.push(`${name}: "${word}" has ${token?.scopes.join(" ") ?? "no token"}, not ${scope ?? "its grammar's scope alone"}`);
  }
  if (state.depth !== 1) failures.push(`${name}: ends ${state.depth - 1} rules deep`);
}
checkSample("sample", shaderlab, SAMPLE, EXPECTED);
checkSample("HLSL sample", hlsl, HLSL_SAMPLE, HLSL_EXPECTED);

const SOURCE = /\.(shader|hlsl|hlsli|cginc|compute)$/i;
function listSources(folder, out = []) {
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) listSources(full, out);
    else if (SOURCE.test(entry.name)) out.push(full);
  }
  return out;
}

const sources = [...listSources(path.join(repoRoot, "Packages")), ...listSources(path.join(extensionRoot, "fixtures"))];
let lineCount = 0;
for (const file of sources) {
  const { lines, state } = tokenize(file.endsWith(".shader") ? shaderlab : hlsl, fs.readFileSync(file, "utf8"));
  lineCount += lines.length;
  if (state.depth !== 1) failures.push(`${path.relative(repoRoot, file)}: ends ${state.depth - 1} rules deep`);
}

if (failures.length > 0) {
  for (const failure of failures) console.error(`[check-grammars] ${failure}`);
  process.exit(1);
}
console.log(`[check-grammars] ok: the samples' ${EXPECTED.length + HLSL_EXPECTED.length} scopes; ${sources.length} files, ${lineCount} lines, each ending in the root state`);
