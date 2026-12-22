// What a new material turns on, and which keyword of a group a pass uses,
// against what Unity answered for the same shaders
// (tools/oracle/material-defaults-oracle.mjs).
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { parseKeywordGroups } from "../src/profile/build-profile.ts";
import { keywordGroupValue } from "../src/profile/keyword-layers.ts";
import { URP_PRESET_IDS, urpPresets } from "../src/profile/urp-presets.ts";
import { newMaterialKeywords, propertyKeywords } from "../src/shaderlab/property-keywords.ts";
import { parseShaderLab } from "../src/shaderlab/shaderlab-parser.ts";
import { SourceFile } from "../src/text/source-file.ts";
import { effectiveKeywords, preprocessUnityPass } from "../src/unit/unity-pass-unit.ts";

type Oracle = {
  shaders: Record<string, string>;
  created: { shader: string; keywords: string[]; ways: string[] }[];
  groups: { shader: string; global: string[]; material: string[]; drawn: string[] }[];
};
const oracle: Oracle = JSON.parse(fs.readFileSync(new URL("./material-defaults.unity.json", import.meta.url), "utf8"));
const source = (name: string) => new SourceFile("Assets/Test.shader", oracle.shaders[name]);

test("a new material's keywords are those Unity gives it, however it is made", () => {
  let compared = 0;
  for (const { shader, keywords, ways } of oracle.created) {
    assert.equal(ways.length, 5, `${shader}: Unity's ways agree`);
    if (!oracle.shaders[shader]) continue;
    const parsed = parseShaderLab(source(shader));
    // Unity reads no property of a shader with a syntax error.
    if (shader.endsWith("_Hyphen")) continue;
    assert.deepEqual(newMaterialKeywords(parsed).sort(), keywords, shader);
    compared++;
  }
  assert.ok(compared > 35);
});

test("a drawer tells every keyword its property can turn on", () => {
  const [, kind] = parseShaderLab(source("Hidden/MaterialDefaultsOracle/Declared")).properties;
  assert.deepEqual(propertyKeywords(kind)?.keywords, ["_KIND_X", "_KIND_Y"]);
  assert.equal(propertyKeywords(kind)?.initial, "_KIND_Y");
});

test("a group uses the keyword Unity's program had", () => {
  for (const { shader, global, material, drawn } of oracle.groups) {
    const file = source(shader);
    const unit = preprocessUnityPass({
      file, subShaderIndex: 0, passIndex: 0, stage: "fragment", keywords: [], platform: "d3d12", resolveInclude: () => null, loadFile: () => null,
    })!;
    const label = `${shader} ${[...global, "|", ...material].join(" ")}`;
    const used = [...effectiveKeywords(unit.facts, [...global, ...material])].filter((keyword) => unit.facts.declaredKeywords.has(keyword));
    assert.deepEqual(used.sort(), drawn, label);
    const groups = parseKeywordGroups(unit.result.pragmas);
    const values = groups.map((group) => keywordGroupValue(group, { environment: global, material, selections: [] }, null).applied.value);
    assert.deepEqual([...new Set(values.filter((value) => value !== null))].sort(), drawn, label);
  }
});

test("URP's presets come from the nearest version measured", () => {
  const lit = "Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader";
  assert.deepEqual(Object.keys(urpPresets(lit, "17.7.0")!.presets), [...URP_PRESET_IDS]);
  assert.deepEqual(urpPresets(lit, "17.9.3")?.presets.normalMap, ["_NORMALMAP"]);
  assert.equal(urpPresets(lit, "17.9.3")?.version, "17.7.0");
  assert.equal(urpPresets("Assets/My.shader", "17.7.0"), null);
});
