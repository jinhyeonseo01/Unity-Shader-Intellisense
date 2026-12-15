#!/usr/bin/env node
// ShaderLab Monarch tokenizer check (`createShaderTokenProvider`), run with
// Monaco's own Monarch compiler and lexer:
//
// - render-state commands and their values (`ZTest NotEqual`, `Blend One
//   SrcAlpha, Zero One`, `Offset -1, -1`, `ZWrite [_ZWrite]`, several on one
//   line) get the render-state tokens
// - a `Stencil { ... }` block (braces on the same or the next line, one-line
//   form too) colours its commands and values, and its `Pass` is the stencil
//   operation, not the SubShader `Pass` block keyword
// - HLSL inside the program block is untouched (`float Offset = 1;`), and the
//   `hlsl` language has no render-state rules
// - every package .shader tokenizes without a lexer error and ends in the
//   root state (no render-state or Stencil state left open)
//
//   node tools/checks/check-shaderlab-tokens.mjs

import fs from "node:fs";
import path from "node:path";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

register("../_lib/ts-resolve-hook.mjs", import.meta.url);

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const fromRoot = (...parts) => pathToFileURL(path.join(repoRoot, ...parts)).href;
const monarchDir = ["apps", "site", "node_modules", "monaco-editor", "esm", "vs", "editor", "standalone", "common", "monarch"];
const { compile } = await import(fromRoot(...monarchDir, "monarchCompile.js"));
const { MonarchTokenizer } = await import(fromRoot(...monarchDir, "monarchLexer.js"));
const { createShaderTokenProvider } = await import(fromRoot("apps", "site", "src", "scripts", "shader-ide", "language", "monaco-languages.ts"));
const catalog = JSON.parse(fs.readFileSync(path.join(repoRoot, "apps", "site", "src", "scripts", "shader-ide", "language", "unity-language-catalog.json"), "utf8"));

const failures = [];
const fail = (message) => failures.push(message);

function createTokenizer(languageId) {
  const lexer = compile(languageId, createShaderTokenProvider(catalog, languageId));
  const languageService = { requestRichLanguageFeatures() {}, isRegisteredLanguageId: () => false };
  const themeService = { onDidChangeColorTheme: () => ({ dispose() {} }) };
  const configurationService = { getValue: () => 20000, onDidChangeConfiguration: () => ({ dispose() {} }) };
  return new MonarchTokenizer(languageService, themeService, languageId, lexer, configurationService);
}

// Tokenizes `text`; returns per line its text and tokens ({ offset, type }
// with the ".shader" postfix removed), and the state after the last line.
function tokenize(tokenizer, text) {
  let state = tokenizer.getInitialState();
  const lines = text.split(/\r?\n/).map((lineText) => {
    const result = tokenizer.tokenize(lineText, true, state);
    state = result.endState;
    return { text: lineText, tokens: result.tokens.map((t) => ({ offset: t.offset, type: t.type.replace(/\.shader$/, "") })) };
  });
  return { lines, endState: state };
}

function typeAt(line, offset) {
  let type = null;
  for (const token of line.tokens) {
    if (token.offset > offset) break;
    type = token.type;
  }
  return type;
}

// Expectations: [line text fragment, word, nth occurrence of word, token type].
function expectTokens(label, tokenized, expectations) {
  for (const [fragment, word, nth, expected] of expectations) {
    const line = tokenized.lines.find((l) => l.text.includes(fragment));
    if (!line) {
      fail(`${label}: no line contains "${fragment}"`);
      continue;
    }
    const re = new RegExp(`(?<![\\w])${word.replace(/[[\]\\.-]/g, "\\$&")}(?![\\w])`, "g");
    const offsets = [...line.text.matchAll(re)].map((m) => m.index);
    if (offsets[nth] === undefined) {
      fail(`${label}: "${fragment}" has no occurrence ${nth} of "${word}"`);
      continue;
    }
    const actual = typeAt(line, offsets[nth]);
    if (actual !== expected) fail(`${label}: "${line.text.trim()}" ${word}#${nth}: expected ${expected}, got ${actual}`);
  }
}

const SAMPLE = `Shader "Check/RenderState"
{
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" }
        Pass
        {
            Name "Deferred Clustered Lights (SimpleLit)"
            ZTest NotEqual
            ZWrite Off
            Cull Off
            Blend One SrcAlpha, Zero One
            Stencil {
                Ref [_SimpleLitStencilRef]
                ReadMask [_SimpleLitStencilReadMask]
                WriteMask 255
                Comp Equal
                Pass Keep
                Fail Keep
                ZFail Keep // keep it
                CompBack Always
                PassFront Replace
            }
            Offset -1, -1
            ColorMask RGB 1
            ZTest [_ZTest]
            Cull Off ZWrite On
            Stencil
            {
                Ref 1 Comp Always Pass IncrSat
            }
            HLSLPROGRAM
            float Offset = 1;
            float3 Blend(float a) { return Offset; }
            ENDHLSL
        }
        Pass { Cull Front }
    }
}`;

const shaderlab = createTokenizer("shaderlab");
const sample = tokenize(shaderlab, SAMPLE);
const COMMAND = "keyword.render-state";
const VALUE = "constant.render-state";
expectTokens("shaderlab", sample, [
  ["        Pass", "Pass", 0, "keyword"],
  ["Pass { Cull Front }", "Pass", 0, "keyword"],
  ["Pass { Cull Front }", "Cull", 0, COMMAND],
  ["Pass { Cull Front }", "Front", 0, VALUE],
  ["ZTest NotEqual", "ZTest", 0, COMMAND],
  ["ZTest NotEqual", "NotEqual", 0, VALUE],
  ["ZWrite Off", "Off", 0, VALUE],
  ["Blend One SrcAlpha", "Blend", 0, COMMAND],
  ["Blend One SrcAlpha", "One", 0, VALUE],
  ["Blend One SrcAlpha", "SrcAlpha", 0, VALUE],
  ["Blend One SrcAlpha", "Zero", 0, VALUE],
  ["Blend One SrcAlpha", "One", 1, VALUE],
  ["Stencil {", "Stencil", 0, COMMAND],
  ["Ref [_SimpleLitStencilRef]", "Ref", 0, COMMAND],
  ["Ref [_SimpleLitStencilRef]", "_SimpleLitStencilRef", 0, "variable.property"],
  ["ReadMask [", "ReadMask", 0, COMMAND],
  ["WriteMask 255", "WriteMask", 0, COMMAND],
  ["WriteMask 255", "255", 0, "number"],
  ["Comp Equal", "Comp", 0, COMMAND],
  ["Comp Equal", "Equal", 0, VALUE],
  ["Pass Keep", "Pass", 0, COMMAND],
  ["Pass Keep", "Keep", 0, VALUE],
  ["Fail Keep", "Fail", 0, COMMAND],
  ["ZFail Keep", "ZFail", 0, COMMAND],
  ["ZFail Keep", "keep", 0, "comment"],
  ["CompBack Always", "CompBack", 0, COMMAND],
  ["CompBack Always", "Always", 0, VALUE],
  ["PassFront Replace", "PassFront", 0, COMMAND],
  ["PassFront Replace", "Replace", 0, VALUE],
  ["Offset -1, -1", "Offset", 0, COMMAND],
  ["Offset -1, -1", "1", 1, "number"],
  ["ColorMask RGB 1", "RGB", 0, VALUE],
  ["ColorMask RGB 1", "1", 0, "number"],
  ["ZTest [_ZTest]", "_ZTest", 0, "variable.property"],
  ["Cull Off ZWrite On", "ZWrite", 0, COMMAND],
  ["Cull Off ZWrite On", "On", 0, VALUE],
  ["Ref 1 Comp Always Pass IncrSat", "Comp", 0, COMMAND],
  ["Ref 1 Comp Always Pass IncrSat", "Pass", 0, COMMAND],
  ["Ref 1 Comp Always Pass IncrSat", "IncrSat", 0, VALUE],
  ["HLSLPROGRAM", "HLSLPROGRAM", 0, "keyword"],
  ["float Offset = 1;", "Offset", 0, "keyword"],
  ["float3 Blend(float a)", "Blend", 0, "keyword"],
  ["float3 Blend(float a)", "Offset", 0, "keyword"],
  ["Tags {", "Tags", 0, "keyword"],
]);
if (sample.endState.stack.depth !== 1) fail(`shaderlab: sample ends in state ${sample.endState.stack.state}, not root`);

// The `hlsl` language keeps no ShaderLab render-state rules.
const hlsl = tokenize(createTokenizer("hlsl"), "ZTest NotEqual\nPass Keep");
expectTokens("hlsl", hlsl, [
  ["ZTest NotEqual", "NotEqual", 0, "identifier"],
  ["Pass Keep", "Keep", 0, "identifier"],
]);

// Every package .shader: no lexer error, back in root at the end.
function listShaders(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) listShaders(full, out);
    else if (entry.name.endsWith(".shader")) out.push(full);
  }
  return out;
}
const shaders = listShaders(path.join(repoRoot, "Packages"));
let stencilBlocks = 0;
for (const file of shaders) {
  const rel = path.relative(repoRoot, file);
  let tokenized;
  try {
    tokenized = tokenize(shaderlab, fs.readFileSync(file, "utf8"));
  } catch (error) {
    fail(`${rel}: ${String(error?.message ?? error)}`);
    continue;
  }
  if (tokenized.endState.stack.depth !== 1) fail(`${rel}: ends in state ${tokenized.endState.stack.state}, not root`);
  stencilBlocks += tokenized.lines.filter((l) => /^\s*Stencil\b/.test(l.text)).length;
}
if (shaders.length === 0) fail("no package .shader files found");

if (failures.length) {
  for (const message of failures) process.stderr.write(`[check-shaderlab-tokens] ${message}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`[check-shaderlab-tokens] ok: sample, hlsl, ${shaders.length} package shaders (${stencilBlocks} Stencil blocks)\n`);
}
