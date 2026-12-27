#!/usr/bin/env node
// Builds the rendering keywords oracle: which global keywords URP turns on in
// its passes for the settings of the rendering environment.
//
//   pnpm oracle:rendering-keywords --unity "<path to Unity.exe>"   (or UNITY_EXE)
//
// Renders every setting changed alone on each rendering path, and random
// environments, with RenderingKeywordsOracle.cs on Direct3D 11, and writes the
// keywords to libs/engine/tests/urp-keywords-<version of URP>.unity.json, which
// the engine's tests compare its rules with. Run it for a new version of URP,
// before its rules are written, and after adding a setting or a keyword.
//
// Not measured: other platforms, XR and the GPU Resident Drawer (it needs
// project settings that a build uses). The fixture has the scripting define
// that URP needs for volumetric fog.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fieldValues, settingAt, withSetting } from "../../libs/engine/src/profile/environment-fields.ts";
import { RENDERING_ENVIRONMENT_KEYWORDS } from "../../libs/engine/src/profile/environment-rules.ts";
import { DEFAULT_SCENE_ASSUMPTIONS, PC_TEMPLATE_SETTINGS } from "../../libs/engine/src/profile/rendering-environment.ts";
import { keywordFields, NEWEST_URP } from "../../libs/engine/src/profile/urp-versions.ts";
import { seededRandom } from "../_lib/seeded-random.mjs";
import { createTemporaryProject, packagedUrpVersion, unityExecutable } from "../_lib/unity-editor.mjs";

const TAG = "oracle:rendering-keywords";
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const NOT_MEASURED = new Set(["settings.xrMobile", "settings.gpuResidentDrawer"]);
// What a setting needs to say anything.
const NEEDS = {
  "settings.decalSurfaceData": { "settings.decal": "dbuffer" },
  "settings.decalLayers": { "settings.decal": "dbuffer" },
  "settings.probeVolumeShBands": { "settings.adaptiveProbeVolumes": true },
  "settings.screenSpaceReflectionAfterOpaque": { "settings.screenSpaceReflection": true },
  "settings.shadowmaskMode": { "scene.mixedLighting": "shadowmask" },
  "scene.fogVolume": { "settings.volumetricFog": true },
  "scene.screenSpaceReflection": { "settings.screenSpaceReflection": true },
};
const PATHS = ["forward", "forward-plus", "deferred", "deferred-plus"];
const RANDOM_CASES = 200;
// Each renders a part of the cases in an editor of its own.
const EDITORS = 3;

const base = { settings: PC_TEMPLATE_SETTINGS, scene: DEFAULT_SCENE_ASSUMPTIONS };
const fields = keywordFields(NEWEST_URP).filter(({ key }) => !NOT_MEASURED.has(key));

/** The environments to render, as what they change of `base`. `gtao`: with the other kind of occlusion. */
function makeCases() {
  const cases = [];
  const add = (change, gtao = false) => cases.push({ change: Object.fromEntries(Object.entries(change).filter(([key, value]) => settingAt(base, key) !== value)), gtao });
  for (const renderingPath of PATHS) {
    const start = { "settings.renderingPath": renderingPath };
    add(start);
    for (const field of fields.filter(({ key }) => key !== "settings.renderingPath")) {
      for (const value of fieldValues(field)) {
        if (settingAt(base, field.key) !== value) add({ ...start, ...NEEDS[field.key], [field.key]: value });
      }
    }
    for (const occlusion of ["none", "before-opaque", "after-opaque"]) add({ ...start, "scene.ssao": occlusion }, true);
  }
  const random = seededRandom(1);
  for (let index = 0; index < RANDOM_CASES; index++) {
    add(Object.fromEntries(fields.map((field) => {
      const values = fieldValues(field);
      return [field.key, values[Math.floor(random() * values.length)]];
    })), random() < 0.5);
  }
  return cases;
}

const unity = unityExecutable(TAG);
const keywords = [...RENDERING_ENVIRONMENT_KEYWORDS];
const cases = makeCases();
const lineOf = ({ change, gtao }, index) => {
  const environment = Object.entries(change).reduce((values, [key, value]) => withSetting(values, key, value), base);
  const values = ["settings", "scene"].flatMap((group) => Object.entries(environment[group]).map(([name, value]) => `${group}.${name}=${value}`));
  return `${index}\t${[...values, `occlusion.gtao=${gtao}`].join(";")}`;
};

const outputs = await Promise.all(Array.from({ length: EDITORS }, async (_, editor) => {
  const project = createTemporaryProject(TAG, unity);
  fs.cpSync(path.join(repoRoot, "libs", "language-server", "tests", "fixtures", "urp-settings"), project.at(), { recursive: true });
  project.addEditorScript("tools/oracle/rendering-keywords/RenderingKeywordsOracle.cs");
  project.write("OracleInput/keywords.txt", keywords.join("\n"));
  project.write("OracleInput/cases.txt", cases.map(lineOf).filter((_, index) => index % EDITORS === editor).join("\n"));
  await project.start("RenderingKeywordsOracle.Run", ["-force-d3d11", "-quit"]);
  const [about, ...lines] = fs.readFileSync(project.at("OracleOutput", "keywords.txt"), "utf8").trimEnd().split("\n");
  return { about, lines, project };
}));

const [unityVersion, graphicsApi] = outputs[0].about.split("\t");
for (const line of outputs.flatMap(({ lines }) => lines)) {
  const [index, ...passes] = line.split("\t");
  // By their places in `keywords`, which keeps the file small.
  cases[index].on = Object.fromEntries(passes.map((pass) => {
    const [name, on] = pass.split("=");
    return [name, on.split(" ").filter(Boolean).map((keyword) => keywords.indexOf(keyword)).sort((a, b) => a - b).join(" ")];
  }));
}
const missing = cases.filter(({ on }) => !on).length;
if (missing) throw new Error(`${missing} cases have no result`);
const [version] = /^\d+\.\d+/.exec(packagedUrpVersion());
const file = path.join(repoRoot, "libs", "engine", "tests", `urp-keywords-${version}.unity.json`);
const line = (value) => JSON.stringify(value);
fs.writeFileSync(file, `{\n "unity": ${line(unityVersion)},\n "graphicsApi": ${line(graphicsApi)},\n "keywords": ${line(keywords)},\n "base": ${line(base)},\n "cases": [\n${
  cases.map(({ change, gtao, on }) => `  ${line({ change, ...(gtao ? { gtao } : {}), on })}`).join(",\n")}\n ]\n}\n`);
for (const { project } of outputs) project.remove();
console.log(`[${TAG}] ${cases.length} environments -> ${path.relative(repoRoot, file)}; pnpm test:core compares the rules with it`);
