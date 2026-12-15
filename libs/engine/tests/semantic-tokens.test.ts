import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ensureIndex } from "../../tools/_lib/index-build.mjs";
import { unitKey } from "../../src/analysis-core/index-client/chunk";
import { encodeSemanticTokens, symbolKindFromId, tokenTypeFor } from "../../src/analysis-core/services/semantic-tokens";
import { fileViewFromIndexUnit, inactiveRegionTokens, inactiveSpanAt, kindsOfResolvedNames, ROLE_CODE } from "../../src/analysis-core/services/file-view";
import { packageLineWith as lineWith } from "../../src/lib/package-lines";

test("symbol id -> kind -> token type", () => {
  assert.equal(symbolKindFromId("Packages/com.unity.render-pipelines.universal/Shaders/LitInput.hlsl#function:InitializeStandardLitSurfaceData(float2,struct x)"), "function");
  assert.equal(tokenTypeFor("Packages/com.unity.render-pipelines.universal/ShaderLibrary/Input.hlsl#field:InputData.positionWS"), "property");
  assert.equal(tokenTypeFor("Packages/com.unity.render-pipelines.universal/a.hlsl#function:Foo(float2)/parameter:uv@120"), "parameter");
  assert.equal(tokenTypeFor("Packages/com.unity.render-pipelines.universal/a.hlsl#function:Foo(float2)/variable:color@180"), "variable");
  assert.equal(tokenTypeFor("Packages/com.unity.render-pipelines.core/ShaderLibrary/API/D3D11.hlsl#macro:TEXTURE2D_ARGS"), "macro");
  assert.equal(tokenTypeFor("Packages/com.unity.render-pipelines.core/x.hlsl#function:S.Get()"), "method");
});

test("encoding is relative and 0-based", () => {
  const data = encodeSemanticTokens([
    { line: 1, col: 5, length: 3, type: "function", modifiers: 1 },
    { line: 1, col: 12, length: 2, type: "variable", modifiers: 0 },
    { line: 3, col: 2, length: 4, type: "macro", modifiers: 0 },
  ]);
  assert.deepEqual(data, [0, 4, 3, 5, 1, 0, 7, 2, 3, 0, 2, 1, 4, 7, 0]);
});

test("file view: one token per position, declaration bit, sorted unique inactive ranges", () => {
  const view = fileViewFromIndexUnit("a.hlsl", {
    refs: ["a.hlsl#function:Foo()", "a.hlsl#macro:BAR", "a.hlsl#unknownkind:x"],
    occurrences: [[3, 1, 3, 0, ROLE_CODE.call], [1, 5, 3, 0, ROLE_CODE.decl], [2, 1, 1, 2, ROLE_CODE.read]],
    macroOccurrences: [[3, 1, 3, 1, ROLE_CODE.use], [4, 2, 3, 1, ROLE_CODE.condition]],
    inactive: [[9, 12], [5, 6], [9, 12]],
  });
  assert.deepEqual(view.tokens.map((t) => [t.line, t.col, t.type, t.modifiers]), [
    [1, 5, "function", 1], // declaration
    [3, 1, "function", 0], // identifier row wins over the macro row at the same position
    [4, 2, "macro", 0],
  ]); // unknown kinds are not highlighted
  assert.deepEqual(view.inactive, [{ startLine: 5, endLine: 6 }, { startLine: 9, endLine: 12 }]);
});

test("inactive-region tokens: other profiles' rows, then names; only inside inactive ranges, never over view tokens", () => {
  const INACTIVE = 1 << 4;
  const text = [
    "float4 Shade(float3 n) {", // 1 active
    "#if defined(_KEY)",        // 2 directive nested in an inactive branch: macro rows only
    "  n = Helper(n);",          // 3 inactive: rows of the _KEY profile
    "  Other(n); // Helper",     // 4 inactive: name lookup, comment ignored
    "#endif",                    // 5
    "  return Helper(n);",       // 6 active
    "}",
  ].join("\n");
  const view = {
    fileId: "f.hlsl",
    tokens: [{ line: 1, col: 8, length: 5, type: "function" as const, modifiers: 1 }, { line: 6, col: 10, length: 6, type: "function" as const, modifiers: 0 }, { line: 6, col: 17, length: 1, type: "parameter" as const, modifiers: 0 }],
    inactive: [{ startLine: 2, endLine: 5 }],
    inactiveSpans: [],
  };
  const otherProfiles = {
    refs: ["f.hlsl#function:Shade(float3)/parameter:n@20", "f.hlsl#function:Helper(float3)", "f.shader#keyword:_KEY@9"],
    occurrences: [
      [3, 3, 1, 0, ROLE_CODE.write, "+1"], [3, 7, 6, 1, ROLE_CODE.call, "+1"], [3, 14, 1, 0, ROLE_CODE.read, "+1"],
      [6, 10, 6, 1, ROLE_CODE.call], // active position: the view's token stays
    ] as Array<[number, number, number, number, number, string?]>,
    macroOccurrences: [[2, 13, 4, 2, ROLE_CODE.condition, "+1"]] as Array<[number, number, number, number, number, string?]>,
  };
  const kindByName = new Map([...kindsOfResolvedNames(view.tokens, text), ["Other", "function" as const]]);
  const tokens = inactiveRegionTokens(view, { otherProfiles, text, kindByName });
  assert.deepEqual(tokens.map((t) => `${t.line}:${t.col}:${t.type}:${t.modifiers}`), [
    `2:13:macro:${INACTIVE}`,
    `3:3:parameter:${INACTIVE}`, `3:7:function:${INACTIVE}`, `3:14:parameter:${INACTIVE}`,
    `4:3:function:${INACTIVE}`, `4:9:parameter:${INACTIVE}`,
  ]);
  assert.deepEqual(inactiveRegionTokens({ ...view, inactive: [] }, { otherProfiles, text, kindByName }), []);
});

test("inactive-span tokens: only words wholly inside a dropped argument, other profiles' rows first", () => {
  const INACTIVE = 1 << 4;
  const text = [
    "void F(inout V o) {",
    "  OUT(o.a, o.extra);", // 2: OUT drops its second argument `o.extra` (cols 12-18)
    "}",
  ].join("\n");
  const view = {
    fileId: "f.hlsl",
    tokens: [{ line: 2, col: 7, length: 1, type: "parameter" as const, modifiers: 0 }, { line: 2, col: 9, length: 1, type: "property" as const, modifiers: 0 }],
    inactive: [],
    inactiveSpans: [{ startLine: 2, startCol: 12, endLine: 2, endCol: 19, macro: "OUT", definition: null, emptyBody: false, otherLines: [] }],
  };
  const otherProfiles = {
    refs: ["f.hlsl#field:V.extra"],
    occurrences: [[2, 14, 5, 0, ROLE_CODE.read, "+1"]] as Array<[number, number, number, number, number, string?]>,
    macroOccurrences: [],
  };
  const kindByName = kindsOfResolvedNames(view.tokens, text); // o: parameter, a: property
  const tokens = inactiveRegionTokens(view, { otherProfiles, text, kindByName });
  assert.deepEqual(tokens.map((t) => `${t.line}:${t.col}:${t.type}:${t.modifiers}`), [`2:12:parameter:${INACTIVE}`, `2:14:property:${INACTIVE}`]);
  assert.equal(inactiveSpanAt(view, 2, 11), null);
  assert.equal(inactiveSpanAt(view, 2, 12)?.macro, "OUT");
  assert.equal(inactiveSpanAt(view, 2, 19), null);
});

// Reads the current index: built from the current inputs, or built now when
// they changed (tools/_lib/index-build.mjs), so it is what build-index writes.
test("LitInput.hlsl tokens from the v6 index", () => {
  const out = ensureIndex({ quiet: true });
  assert.ok(out, "no index");
  const unit = JSON.parse(fs.readFileSync(path.join(out, "units", `${unitKey("Packages/com.unity.render-pipelines.universal/Shaders/LitInput.hlsl")}.json`), "utf8"));
  const tokens = fileViewFromIndexUnit("Packages/com.unity.render-pipelines.universal/Shaders/LitInput.hlsl", unit).tokens;
  const src = fs.readFileSync("Packages/com.unity.render-pipelines.universal/Shaders/LitInput.hlsl", "utf8").replace(/\r\n/g, "\n").split("\n");
  const tokenAt = (line: number, word: string) => tokens.find((t) => t.line === line && t.col === src[line - 1].indexOf(word) + 1);
  const lit = "Packages/com.unity.render-pipelines.universal/Shaders/LitInput.hlsl";
  const declaration = lineWith(lit, "void InitializeStandardLitSurfaceData(");
  const sample = lineWith(lit, "SAMPLE_TEXTURE2D(_BaseMap");
  const albedo = lineWith(lit, "albedoAlpha = SampleBaseMap(");
  assert.equal(tokenAt(declaration, "InitializeStandardLitSurfaceData")?.type, "function");
  assert.equal(tokenAt(declaration, "InitializeStandardLitSurfaceData")?.modifiers, 1); // declaration
  assert.equal(tokenAt(sample, "_BaseMap")?.type, "variable");
  assert.equal(tokenAt(sample, "SAMPLE_TEXTURE2D")?.type, "macro");
  assert.equal(tokenAt(albedo, "SampleBaseMap")?.type, "function");
  assert.equal(tokenAt(albedo, "albedoAlpha")?.type, "variable");
  assert.equal(tokenAt(declaration, "uv")?.type, "parameter");
});
