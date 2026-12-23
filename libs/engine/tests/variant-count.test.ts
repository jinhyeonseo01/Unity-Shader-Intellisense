import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { parseKeywordGroups } from "../src/profile/build-profile";
import { variantStages } from "../src/profile/variant-count";
import { effectiveKeywords } from "../src/unit/unity-pass-unit";

type Case = { name: string; pragmas: string[]; materials: string[][]; built: Record<string, string[]> };
const { cases } = JSON.parse(fs.readFileSync(new URL("./variant-count.unity.json", import.meta.url), "utf8")) as { cases: Case[] };
const groupsOf = (pragmas: string[]) => parseKeywordGroups(pragmas.map((text, line) => ({ text, line, fileId: "Case.shader", honored: true })));

// Unity removes these variants by the project's settings, not by the shader.
const STRIPPED = new Set(["Instancing", "Fog", "ForwardBase"]);

for (const { name, pragmas, materials, built } of cases) {
  if (STRIPPED.has(name)) continue;
  test(`Unity makes as many variants of ${name}`, () => {
    const keywordGroups = groupsOf(pragmas);
    const used = [[], ...materials].map((keywords) => effectiveKeywords({ keywordGroups }, keywords));
    const stages = variantStages(keywordGroups, Object.keys(built), used);
    assert.deepEqual(stages.map(({ stage, estimate }) => [stage, Number(estimate)]), Object.entries(built).map(([stage, variants]) => [stage, variants.length]));
    for (const { declared, estimate } of stages) assert.ok(declared >= estimate);
  });
}

test("a stage allows every combination of its own groups, however many", () => {
  const pragmas = Array.from({ length: 80 }, (_, i) => `multi_compile _ K${i}`);
  const [vertex, fragment] = variantStages(groupsOf([...pragmas, "shader_feature_local_fragment A", "dynamic_branch _ D"]), ["vertex", "fragment"], [new Set()]);
  assert.deepEqual([vertex.declared, fragment.declared, fragment.estimate], [2n ** 80n, 2n ** 81n, 2n ** 80n]);
});
