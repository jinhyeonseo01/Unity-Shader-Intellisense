import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { IndexClient, rowInProfile } from "../../src/analysis-core/index-client/index-client";
import { unitKey } from "../../src/analysis-core/index-client/chunk";
import { fileViewFromIndexUnit } from "../../src/analysis-core/services/file-view";
import { ensureIndex, INDEX_INPUTS } from "../../tools/_lib/index-build.mjs";
import { packageLineWith as lineWith } from "../../src/lib/package-lines";

// The stamp only covers INDEX_INPUTS, so every local module the generator
// loads must be one of them (or under one): a missing one would leave a stale
// index looking current.
test("index inputs cover the generator's local modules", () => {
  const covered = (rel: string) => INDEX_INPUTS.some((input: string) => rel === input || rel.startsWith(`${input}/`));
  const seen = new Set<string>();
  const visit = (rel: string) => {
    if (seen.has(rel) || rel.startsWith("src/analysis-core/")) return;
    seen.add(rel);
    assert.ok(covered(rel), `${rel} is loaded by build-index but not in INDEX_INPUTS`);
    const text = fs.readFileSync(rel, "utf8");
    const specifiers = [
      ...[...text.matchAll(/(?:from |import\(|register\()\s*"(\.{1,2}\/[^"]+\.m?[jt]s)"/g)].map((m) => path.join(path.dirname(rel), m[1])),
      ...[...text.matchAll(/path\.join\(repoRoot, ((?:"[^"]+",? ?)+)\)/g)]
        .map((m) => path.join(...[...m[1].matchAll(/"([^"]+)"/g)].map((p) => p[1])))
        .filter((p) => /\.m?[jt]s$/.test(p)),
    ];
    for (const specifier of specifiers) visit(specifier.replace(/\\/g, "/"));
  };
  visit("tools/build-index.mjs");
  assert.ok(seen.has("tools/_lib/parallel-tasks.mjs") && seen.has("src/lib/package-source-files.mjs"), [...seen].join(", "));
});

// The current index: built from the current inputs, or built now when they
// changed (tools/_lib/index-build.mjs), so it is what build-index writes.
const out = ensureIndex({ quiet: true }) ?? ""; // "" when there is no index (the next test fails)

const client = new IndexClient(async (rel) => JSON.parse(fs.readFileSync(path.join(out, rel), "utf8")));
const src = (fileId: string) => {
  const rel = fileId.startsWith("<URP>/") ? `Packages/com.unity.render-pipelines.universal/${fileId.slice(6)}` : `Packages/com.unity.render-pipelines.core/${fileId.slice(7)}`;
  return fs.readFileSync(rel, "utf8").replace(/\r\n/g, "\n").split("\n");
};
const pos = (fileId: string, line: number, word: string) => ({ line, col: src(fileId)[line - 1].indexOf(word) + 2 }); // inside the word

test("index is current", () => assert.ok(out && fs.existsSync(path.join(out, "manifest.json"))));

test("unitKey matches the generator's base64url keys", () => {
  assert.equal(unitKey("<URP>/Shaders/LitInput.hlsl"), Buffer.from("<URP>/Shaders/LitInput.hlsl").toString("base64url"));
});

test("definition from the index (no analysis at runtime)", async () => {
  const lit = "<URP>/Shaders/LitInput.hlsl";
  assert.deepEqual((await client.definition(lit, pos(lit, lineWith(lit, "SAMPLE_TEXTURE2D(_BaseMap"), "_BaseMap"))).map((l) => `${l.fileId}:${l.line}`),
    [`${lit}:${lineWith(lit, "TEXTURE2D(_BaseMap);")}`]);
  const lighting = "<URP>/ShaderLibrary/Lighting.hlsl";
  const lights = "<URP>/ShaderLibrary/RealtimeLights.hlsl";
  assert.deepEqual((await client.definition(lighting, pos(lighting, lineWith(lighting, "= GetMainLight(inputData, shadowMask, aoFactor,"), "GetMainLight"))).map((l) => `${l.fileId}:${l.line}`),
    [`${lights}:${lineWith(lights, "Light GetMainLight(InputData inputData, half4 shadowMask, AmbientOcclusionFactor aoFactor, bool")}`]);
});

test("definition on an include literal opens the target file", async () => {
  const lit = "<URP>/Shaders/LitInput.hlsl";
  const lines = src(lit);
  const line = lines.findIndex((l) => l.includes('#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"')) + 1;
  assert.ok(line > 0);
  const at = (col: number) => client.definition(lit, { line, col }).then((ls) => ls.map((l) => `${l.fileId}:${l.line}`));
  assert.deepEqual(await at(lines[line - 1].indexOf("Core.hlsl") + 1), ["<URP>/ShaderLibrary/Core.hlsl:1"]);
  assert.deepEqual(await at(1), []);
});

test("references across files from the xref chunks", async () => {
  const lit = "<URP>/Shaders/LitInput.hlsl";
  const refs = await client.references(lit, pos(lit, lineWith(lit, "TEXTURE2D(_BaseMap);"), "_BaseMap"));
  const where = refs.map((r) => `${r.fileId}:${r.line}`);
  assert.ok(where.includes(`${lit}:${lineWith(lit, "SAMPLE_TEXTURE2D(_BaseMap")}`), where.slice(0, 10).join(" "));
  assert.ok(refs.length >= 2);
});

test("hover and semantic tokens from the index", async () => {
  const lighting = "<URP>/ShaderLibrary/Lighting.hlsl";
  const h = await client.hover(lighting, pos(lighting, lineWith(lighting, "= GetMainLight(inputData, shadowMask, aoFactor,"), "GetMainLight"));
  // The same title as hover from a unit: parameters with their names.
  assert.equal(h?.title, "Light GetMainLight(InputData inputData, half4 shadowMask, AmbientOcclusionFactor aoFactor, bool receiveShadows, bool isSurfaceTypeTransparent)");
  // The same types marked as hover from a unit marks them.
  assert.deepEqual(h?.titleTypes.map(([start, length]) => h.title.slice(start, start + length)), ["Light", "InputData", "half4", "AmbientOcclusionFactor", "bool", "bool"]);
  const unit = await client.unit("<URP>/Shaders/LitInput.hlsl");
  assert.ok(unit && fileViewFromIndexUnit("<URP>/Shaders/LitInput.hlsl", unit).tokens.length > 20);
});

test("profile masks: rows of single-keyword profiles", () => {
  assert.equal(rowInProfile(undefined, []), true);
  assert.equal(rowInProfile("+3", []), false);
  assert.equal(rowInProfile("+3", [3]), true);
  assert.equal(rowInProfile("-1,7", []), true);
  assert.equal(rowInProfile("-1,7", [7]), false);
  assert.equal(rowInProfile("-1,7", [2, 3]), true);
  assert.equal(rowInProfile("+2,3", [1, 3]), true);
});

test("keyword profiles: occurrences that only exist with a keyword", async () => {
  // The lightmap UV transform sits in `#if USE_LIGHTMAP_UV_INTERPOLATOR`, which only LIGHTMAP_ON turns on.
  const forward = "<URP>/Shaders/LitForwardPass.hlsl";
  const line = lineWith(forward, "TransformLightmapUV(input.staticLightmapUV.xy, unity_LightmapST)");
  const at = pos(forward, line, "unity_LightmapST");
  const lightmap = await client.profileSelection(["LIGHTMAP_ON"]);
  assert.equal(lightmap.length, 1);
  assert.deepEqual(await client.profileSelection(["NOT_A_KEYWORD"]), []);
  assert.deepEqual(await client.definition(forward, at), []);
  assert.deepEqual((await client.definition(forward, at, lightmap)).map((l) => l.fileId), ["<URP>/ShaderLibrary/UnityInput.hlsl"]);
  const where = async (selection: readonly number[]) => (await client.references("<URP>/ShaderLibrary/UnityInput.hlsl", pos("<URP>/ShaderLibrary/UnityInput.hlsl", src("<URP>/ShaderLibrary/UnityInput.hlsl").findIndex((l) => /float4\s+unity_LightmapST\b/.test(l)) + 1, "unity_LightmapST"), selection))
    .map((r) => `${r.fileId}:${r.line}`);
  assert.ok(!(await where([])).includes(`${forward}:${line}`));
  assert.ok((await where(lightmap)).includes(`${forward}:${line}`));
});

