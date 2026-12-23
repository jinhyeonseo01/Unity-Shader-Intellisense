#!/usr/bin/env node
// Keyword list and preset check: the keyword sections and presets of the
// preprocess settings (`highlight-macro-controls.ts`) against the keyword
// groups the packages actually declare (`#pragma multi_compile*`,
// `shader_feature*`, `dynamic_branch*`).
//
// - every listed keyword is declared by some package pass (platform defines
//   such as SHADER_API_* are not keywords)
// - every keyword of the main surface shaders' passes is listed
// - the listed keywords that passes declare in one group are one choice of
//   KEYWORD_CHOICES, and nothing else is
// - every preset: its target pass exists, declares each of its keywords, and
//   gets at most one option per keyword group
//
//   node --import ./tools/_lib/ts-register.mjs tools/checks/check-keyword-presets.mjs

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const core = (rel) => import(pathToFileURL(path.join(repoRoot, "libs", "engine", "src", rel)).href);
const { PACKAGE_SOURCE_DIRS } = await core("preprocess/include-resolver.ts");
const { parseShaderLab } = await core("shaderlab/shaderlab-parser.ts");
const { preprocessUnityPass } = await core("unit/unity-pass-unit.ts");
const { parseKeywordGroups } = await core("profile/build-profile.ts");
const controls = await import(pathToFileURL(path.join(repoRoot, "apps", "site", "src", "scripts", "shader-ide", "highlight-macro-controls.ts")).href);
const envState = await import(pathToFileURL(path.join(repoRoot, "apps", "site", "src", "scripts", "shader-ide", "bootstrap", "rendering-environment-state.ts")).href);

// Shaders whose every pass keyword must be in the lists.
const MAIN_SHADERS = [
  "Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader",
  "Packages/com.unity.render-pipelines.universal/Shaders/ComplexLit.shader",
  "Packages/com.unity.render-pipelines.universal/Shaders/SimpleLit.shader",
  "Packages/com.unity.render-pipelines.universal/Shaders/BakedLit.shader",
  "Packages/com.unity.render-pipelines.universal/Shaders/Unlit.shader",
  "Packages/com.unity.render-pipelines.universal/Shaders/Terrain/TerrainLit.shader",
];

const { createPackageSourceFiles } = await import(pathToFileURL(path.join(repoRoot, "tools", "_lib", "package-source-files.mjs")).href);
const { load, resolveInclude } = createPackageSourceFiles(repoRoot);

const shaders = [];
for (const [root, dir] of Object.entries(PACKAGE_SOURCE_DIRS)) {
  const walk = (abs, rel) => {
    for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
      const childRel = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(abs, e.name), childRel);
      else if (e.name.endsWith(".shader")) shaders.push(`${root}/${childRel}`);
    }
  };
  walk(path.join(repoRoot, dir), "");
}

const passes = []; // { shader, name, groups }
for (const shader of shaders.sort()) {
  const file = load(shader);
  const structure = parseShaderLab(file);
  for (const sub of structure.subShaders) {
    for (const pass of sub.passes) {
      if (!pass.program) continue;
      const unit = preprocessUnityPass({ file, structure, subShaderIndex: sub.index, passIndex: pass.index, platform: "d3d", stage: "fragment", keywords: [], resolveInclude, loadFile: load });
      if (!unit) continue;
      passes.push({ shader, sub: sub.index, name: pass.name, groups: parseKeywordGroups(unit.result.pragmas) });
    }
  }
}
const declared = new Set(passes.flatMap((p) => p.groups.flatMap((g) => g.options)).filter((o) => o !== "_"));
const listed = new Set(controls.HIGHLIGHT_BUILTIN_MACRO_NAMES);

const failures = [];
// Listed without a declaring pass: Unity settings and Shader Graph defines (not keywords) and
// the keywords Unity declares on every pass without a pragma (XR).
const { UNITY_SETTING_DEFINES, UNITY_IMPLICIT_KEYWORDS, SHADER_GRAPH_DEFINES } = await core("unit/unity-pass-unit.ts");
const settingDefines = new Set([...UNITY_SETTING_DEFINES, ...UNITY_IMPLICIT_KEYWORDS, ...SHADER_GRAPH_DEFINES]);
for (const name of listed) {
  if (settingDefines.has(name)) continue;
  if (!declared.has(name)) failures.push(`listed but declared by no package pass: ${name}`);
}
for (const shader of MAIN_SHADERS) {
  const own = passes.filter((p) => p.shader === shader);
  if (own.length === 0) failures.push(`main shader not found: ${shader}`);
  for (const pass of own) {
    for (const group of pass.groups) {
      for (const option of group.options) {
        if (option !== "_" && !listed.has(option)) failures.push(`not listed: ${option} (${shader} ${pass.name}, ${group.directive})`);
      }
    }
  }
}
// 2D passes share a group between two keywords that have nothing to do with
// each other, and that other passes declare on their own.
const UNRELATED = "DEBUG_DISPLAY SKINNED_SPRITE";
const { KEYWORD_CHOICES } = await core("profile/keyword-catalog.ts");
const together = new Map(); // keyword -> the set of those declared with it
for (const group of passes.flatMap((p) => p.groups)) {
  const names = group.options.filter((option) => listed.has(option));
  if (names.length < 2 || [...names].sort().join(" ") === UNRELATED) continue;
  const joined = new Set(names.flatMap((name) => [...(together.get(name) ?? [name])]));
  for (const name of joined) together.set(name, joined);
}
const textOf = (names) => [...names].sort().join(" ");
const found = new Set([...together.values()].map(textOf));
const choices = new Set(KEYWORD_CHOICES.map(textOf));
for (const names of found) if (!choices.has(names)) failures.push(`declared in one group but not one choice: ${names}`);
for (const names of choices) if (!found.has(names)) failures.push(`a choice that no group of the packages makes: ${names}`);
for (const preset of controls.HIGHLIGHT_MACRO_PRESETS) {
  if (!preset.target) {
    if (preset.macroNames.length > 0) failures.push(`preset ${preset.presetId}: keywords without a target pass`);
    continue;
  }
  // The first SubShader's pass of that name (URP shaders list the main SubShader first).
  const pass = passes.find((p) => p.shader === preset.target.shader && p.name === preset.target.pass);
  if (!pass) {
    failures.push(`preset ${preset.presetId}: target pass not found: ${preset.target.shader} ${preset.target.pass}`);
    continue;
  }
  for (const name of preset.macroNames) {
    // Implicit keywords (XR stereo) are declared by Unity on every pass.
    if (UNITY_IMPLICIT_KEYWORDS.includes(name)) continue;
    if (!pass.groups.some((g) => g.options.includes(name))) failures.push(`preset ${preset.presetId}: ${name} is not declared by ${preset.target.pass}`);
  }
  // The effective set adds the default rendering environment; its
  // keywords may be undeclared by the pass (ignored there) but not conflict.
  const effective = [...envState.presetSelection(envState.createDefaultRenderingEnvironment(), preset.presetId).enabledMacros];
  for (const group of pass.groups) {
    const chosen = [...new Set(effective.filter((name) => group.options.includes(name)))];
    if (chosen.length > 1) failures.push(`preset ${preset.presetId}: one group, several options: ${chosen.join(" + ")} (${group.directive})`);
  }
}

if (failures.length > 0) {
  for (const failure of failures) console.error(`[check-keyword-presets] ${failure}`);
  console.error(`[check-keyword-presets] FAILED (${failures.length})`);
  process.exit(1);
}
console.log(`[check-keyword-presets] ok passes=${passes.length} declared=${declared.size} listed=${listed.size} presets=${controls.HIGHLIGHT_MACRO_PRESETS.length}`);
