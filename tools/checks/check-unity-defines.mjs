#!/usr/bin/env node
// Unity injected-define check: the analysis core's
// predefines against what Unity's own preprocessor produced
// (tools/oracle DefineProbe.cs -> summarize-define-probe.mjs ->
// tools/checks/oracle/unity-defines.json).
//
// - the generated core data (unity-defines.generated.ts) is the fixture's
//   projection, so nobody edited one without the other
// - every preprocessed program (platform x shader target x stage) is rebuilt by
//   unityPredefines() name for name and value for value; every compiled program
//   (DefineProbeExtra.cs: GLES3 / GLCore fragment, WebGPU) name for name
// - the compiled programs agree with the preprocessed ones where both exist
// - an inferred platform names its template and its evidence
// - UNITY_VERSION follows the measured layout, and the core's source editor
//   version is the one the package sources came from
//
//   node --import ./tools/_lib/ts-register.mjs tools/checks/check-unity-defines.mjs

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const core = (rel) => import(pathToFileURL(path.join(repoRoot, "libs", "engine", "src", rel)).href);
const { UNITY_MEASURED_DEFINES } = await core("unit/unity-defines.generated.ts");
const { unityPredefines, unityVersionDefine, UNITY_SOURCE_EDITOR_VERSION, UNITY_MEASURED_VERSIONS, UNITY_PLATFORM_IDS } = await core("unit/unity-pass-unit.ts");
const fixture = JSON.parse(fs.readFileSync(path.join(repoRoot, "tools", "checks", "oracle", "unity-defines.json"), "utf8"));
const packageSource = JSON.parse(fs.readFileSync(path.join(repoRoot, "Packages", "UNITY_PACKAGE_SOURCE.json"), "utf8"));

const failures = [];
const notes = [];

// 1. Generated core data = fixture projection (same fields, same order as the summarizer writes).
const projection = {
  unityVersion: fixture.unityVersion,
  previousPlatformDefines: fixture.previousPlatformDefines,
  stageDefines: fixture.stageDefines,
  implicitKeywords: fixture.implicitKeywords,
  keywordTargetMinimum: fixture.keywordTargetMinimum,
  keywordDeclaredValue: fixture.keywordDeclaredValue,
  shortcuts: fixture.shortcuts,
  instancingOptions: fixture.instancingOptions,
  settingDefaults: fixture.settingDefaults,
  platforms: Object.fromEntries(Object.entries(fixture.platforms).map(([id, p]) => [id, { source: p.source, base: p.base, builtinConstants: p.builtinConstants, targets: p.targets, settings: p.settings, pragmas: p.pragmas }])),
  wholeFilePrograms: fixture.wholeFilePrograms,
};
if (JSON.stringify(projection) !== JSON.stringify(UNITY_MEASURED_DEFINES)) {
  failures.push("unity-defines.generated.ts differs from tools/checks/oracle/unity-defines.json; rerun node tools/oracle/summarize-define-probe.mjs");
}
const measuredIds = Object.keys(fixture.platforms).sort();
if (JSON.stringify([...UNITY_PLATFORM_IDS]) !== JSON.stringify(measuredIds)) failures.push(`UNITY_PLATFORM_IDS ${UNITY_PLATFORM_IDS.join(",")} != fixture ${measuredIds.join(",")}`);
const bySource = (source) => Object.entries(fixture.platforms).filter(([, p]) => p.source === source).map(([id]) => id);
for (const id of bySource("inferred")) {
  const p = fixture.platforms[id];
  if (fixture.platforms[p.template]?.source !== "preprocess") failures.push(`${id}: template ${p.template} is not a preprocessed platform`);
  if (!p.evidence?.length) failures.push(`${id}: inferred without evidence`);
  for (const n of p.identity ?? []) if (!(n in p.base)) failures.push(`${id}: identity define ${n} missing from base`);
}
for (const mismatch of fixture.compileMismatches ?? []) failures.push(`compiled vs preprocessed: ${mismatch}`);

// 2. Every measured program rebuilt by the core. The probe project's own
// settings (color space, encodings) are read back from each program through
// the measured setting table: a program whose setting names match no option fails.
function settingsOf(platform, defines) {
  const settings = {};
  for (const [group, options] of Object.entries(fixture.platforms[platform].settings)) {
    const names = new Set(Object.values(options).flatMap((d) => Object.keys(d ?? {})));
    const seen = Object.keys(defines).filter((n) => names.has(n)).sort().join(",");
    const option = Object.entries(options).find(([, d]) => d && Object.keys(d).sort().join(",") === seen)?.[0];
    if (!option) return { error: `${group}: measured ${seen || "(none)"} matches no option` };
    settings[group] = option;
  }
  return { settings };
}
let rebuilt = 0;
for (const sample of fixture.samples) {
  const label = `${sample.platform} ${sample.pass} ${sample.stage} (target ${sample.shaderTarget})`;
  const { settings, error } = settingsOf(sample.platform, sample.defines);
  if (error) {
    failures.push(`${label}: ${error}`);
    continue;
  }
  const expected = { ...sample.defines };
  const actual = unityPredefines({ platform: sample.platform, stage: sample.stage, shaderTarget: sample.shaderTarget, settings });
  // UNITY_VERSION is the probing editor's; checked on its own below. Names only
  // the compiler adds (compileOnly) are not in preprocessed output.
  delete expected.UNITY_VERSION;
  delete actual.UNITY_VERSION;
  for (const n of fixture.platforms[sample.platform].compileOnly ?? []) delete actual[n];
  const problems = [];
  for (const name of new Set([...Object.keys(expected), ...Object.keys(actual)])) {
    if (!(name in actual)) problems.push(`missing ${name}`);
    else if (!(name in expected)) problems.push(`extra ${name}`);
    else if (expected[name] !== actual[name]) problems.push(`${name} = ${JSON.stringify(actual[name])}, Unity ${JSON.stringify(expected[name])}`);
  }
  if (problems.length > 0) failures.push(`${label}: ${problems.join("; ")}`);
  else rebuilt += 1;
}

// 3. Compiled programs: the defined names among the probed ones. Settings are
// the probe project's, read back like above.
const compileNames = new Set(fixture.compileNames ?? []);
let compiledRebuilt = 0;
for (const sample of fixture.compiledSamples ?? []) {
  if (!fixture.platforms[sample.platform]) continue;
  const label = `${sample.platform} compiled ${sample.stage} (target ${sample.shaderTarget})`;
  const defines = Object.fromEntries(sample.names.map((n) => [n, "1"]));
  const { settings, error } = settingsOf(sample.platform, defines);
  if (error) {
    failures.push(`${label}: ${error}`);
    continue;
  }
  const actual = new Set(Object.keys(unityPredefines({ platform: sample.platform, stage: sample.stage, shaderTarget: sample.shaderTarget, settings })).filter((n) => compileNames.has(n)));
  const expected = new Set(sample.names);
  const missing = [...expected].filter((n) => !actual.has(n));
  const extra = [...actual].filter((n) => !expected.has(n));
  if (missing.length || extra.length) failures.push(`${label}: ${[...missing.map((n) => `missing ${n}`), ...extra.map((n) => `extra ${n}`)].join("; ")}`);
  else compiledRebuilt += 1;
}

// 4. Versions.
if (unityVersionDefine(fixture.unityVersion) !== fixture.unityVersionDefine) {
  failures.push(`UNITY_VERSION layout: unityVersionDefine(${fixture.unityVersion}) = ${unityVersionDefine(fixture.unityVersion)}, Unity ${fixture.unityVersionDefine}`);
}
if (!UNITY_SOURCE_EDITOR_VERSION.startsWith(`${UNITY_MEASURED_VERSIONS[0]}.`)) {
  failures.push(`UNITY_MEASURED_VERSIONS starts with ${UNITY_MEASURED_VERSIONS[0]}, not with the version of ${UNITY_SOURCE_EDITOR_VERSION}`);
}
if (UNITY_SOURCE_EDITOR_VERSION !== packageSource.editorVersion) {
  failures.push(`UNITY_SOURCE_EDITOR_VERSION ${UNITY_SOURCE_EDITOR_VERSION} != Packages/UNITY_PACKAGE_SOURCE.json editorVersion ${packageSource.editorVersion}`);
}
if (fixture.unityVersion !== packageSource.editorVersion) {
  notes.push(`measured with ${fixture.unityVersion}, package sources from ${packageSource.editorVersion}`);
}
if (fixture.unmeasuredPlatforms.length > 0) notes.push(`unmeasured: ${fixture.unmeasuredPlatforms.join(", ")}`);

if (failures.length > 0) {
  for (const failure of failures) console.error(`[check-unity-defines] ${failure}`);
  console.error(`[check-unity-defines] FAILED (${failures.length})`);
  process.exit(1);
}
const counts = ["preprocess", "compile", "inferred"].map((s) => `${s} ${bySource(s).length}`).join(", ");
console.log(`[check-unity-defines] ok platforms=${measuredIds.length} (${counts}) programs=${rebuilt} compiled=${compiledRebuilt}${notes.length ? ` (${notes.join("; ")})` : ""}`);
