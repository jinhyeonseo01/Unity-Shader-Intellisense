import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { SourceFile } from "../src/text/source-file";
import { createIncludeResolver, PACKAGE_SOURCE_DIRS } from "../src/preprocess/include-resolver";
import { preprocessUnityPass } from "../src/unit/unity-pass-unit";
import { parseShaderLab } from "../src/shaderlab/shaderlab-parser";
import { parseKeywordGroups } from "../src/profile/build-profile";

const pragma = (text: string, line: number) => ({ fileId: "a.shader", line, text, honored: true });

test("keyword groups: options, implicit off, stage, shortcuts", () => {
  const groups = parseKeywordGroups([
    pragma("multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE", 1),
    pragma("shader_feature_local _NORMALMAP", 2),
    pragma("multi_compile_fragment _ _SHADOWS_SOFT", 3),
    pragma("dynamic_branch _ FOG_LINEAR FOG_EXP", 4),
    pragma("multi_compile_fog", 5),
    pragma("target 4.5", 6),
    { ...pragma("multi_compile IGNORED", 7), honored: false },
  ]);
  assert.deepEqual(groups.map((g) => [g.kind, g.local, g.stage, g.options.join(" ")]), [
    ["multi_compile", false, "all", "_ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE"],
    ["shader_feature", true, "all", "_ _NORMALMAP"],
    ["multi_compile", false, "fragment", "_ _SHADOWS_SOFT"],
    ["dynamic_branch", false, "all", "_ FOG_LINEAR FOG_EXP"],
    ["multi_compile", false, "all", "_ FOG_LINEAR FOG_EXP FOG_EXP2"],
  ]);
});

test("Lit ForwardLit pass: real keyword groups from the URP package", () => {
  const repo = process.cwd();
  const dirs = PACKAGE_SOURCE_DIRS;
  const load = (id: string) => {
    const root = Object.keys(dirs).find((a) => id.startsWith(`${a}/`));
    if (!root) return null;
    const abs = path.join(repo, dirs[root], id.slice(root.length + 1));
    return fs.existsSync(abs) ? new SourceFile(id, fs.readFileSync(abs, "utf8")) : null;
  };
  const file = load("Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader")!;
  const structure = parseShaderLab(file);
  assert.equal(structure.name, "Universal Render Pipeline/Lit");
  const unit = preprocessUnityPass({
    file, structure, subShaderIndex: 0, passIndex: 0, platform: "d3d", stage: "fragment", keywords: [],
    resolveInclude: createIncludeResolver({ exists: (id) => load(id) !== null }), loadFile: load,
  })!;
  assert.equal(unit.facts.shaderTarget, 20); // ForwardLit: #pragma target 2.0 (DOTS.hlsl targets are conditional)
  const groups = parseKeywordGroups(unit.result.pragmas);
  const all = new Set(groups.flatMap((g) => g.options));
  for (const keyword of ["_NORMALMAP", "_MAIN_LIGHT_SHADOWS", "_ADDITIONAL_LIGHTS", "LIGHTMAP_ON", "_CLUSTER_LIGHT_LOOP", "FOG_LINEAR"]) {
    assert.ok(all.has(keyword), `missing keyword ${keyword}`);
  }
  assert.ok(groups.find((g) => g.options.includes("_MAIN_LIGHT_SHADOWS"))!.options.includes("_MAIN_LIGHT_SHADOWS_CASCADE")); // one choice
  const normalmap = groups.find((g) => g.options.includes("_NORMALMAP"))!;
  assert.equal(normalmap.kind, "shader_feature");
  assert.deepEqual(normalmap.options, ["_", "_NORMALMAP"]); // shader_feature: implicit off
});
