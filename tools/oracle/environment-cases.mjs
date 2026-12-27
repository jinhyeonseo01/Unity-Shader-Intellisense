#!/usr/bin/env node
// The rendering-environment cases Unity measures
// (EnvironmentOracle.cs). Each case goes through the viewer's own pipeline:
// keyword preset -> rendering environment -> profile tokens
// (profileKeywordTokens) -> keywords per pass (splitProfileKeywords), so the
// oracle answers "does the IDE dim what Unity compiles out for this setup".
//
//   node --import ./tools/_lib/ts-register.mjs tools/oracle/environment-cases.mjs
//
// Output: tools/oracle/unity-project/OracleOutput/environment-cases.json

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const outPath = path.join(repoRoot, "tools", "oracle", "unity-project", "OracleOutput", "environment-cases.json");
const load = (rel) => import(pathToFileURL(path.join(repoRoot, "apps", "site", "src", rel)).href);

const SHADER = "Universal Render Pipeline/Lit";
// One pass per pass kind (forward, gbuffer, depth-normals, other).
const PASSES = ["ForwardLit", "GBuffer", "DepthNormals", "ShadowCaster"];
// Measured platforms (DefineProbe.Platforms ids): desktop, mobile, Apple, GL.
const PLATFORMS = ["d3d11", "vulkan-windows", "vulkan-android", "gles3-android", "metal-ios", "metal-macos"];
// Case id -> keyword preset (material keywords) + environment preset
// (RENDERING_QUALITY_PRESETS) + extra settings / scene assumptions. The ids
// are the ones measured before the presets were split (2026-12-03).
export const CASES = {
  "baseline-none": { keywords: "baseline-none", environment: "off" },
  "lit-default": { keywords: "lit-default", environment: "pc" },
  "lit-forwardplus": { keywords: "lit-default", environment: "pc", scene: { cookieLights: true } },
  "lit-lightmapped": { keywords: "lit-lightmapped", environment: "pc", settings: { shadowmaskMode: "shadowmask" }, scene: { mixedLighting: "shadowmask" } },
  "lit-deferred": { keywords: "lit-default", environment: "pc-deferred" },
  "lit-deferred-plus": { keywords: "lit-default", environment: "pc-deferred-plus" },
  "lit-deferred-decals": {
    keywords: "lit-default",
    environment: "pc-deferred",
    settings: { accurateGbufferNormals: true, decal: "automatic", decalSurfaceData: "albedo-normal-maos", decalLayers: true },
  },
  "lit-reflection-probes": { keywords: "lit-default", environment: "pc", settings: { reflectionProbeRotation: true } },
  "lit-dots-instanced": { keywords: "lit-dots-instanced", environment: "pc" },
  "lit-probe-volumes-l2": { keywords: "lit-default", environment: "pc", settings: { adaptiveProbeVolumes: true, probeVolumeShBands: 2 } },
  "lit-mobile": { keywords: "lit-default", environment: "mobile" },
  "lit-xr-single-pass": { keywords: "lit-xr-single-pass", environment: "pc" },
  "lit-volumetric-fog": {
    keywords: "lit-default",
    environment: "pc",
    settings: { volumetricFog: true, exposure: false, lightFalloff: "quadratic" },
    scene: { fogVolume: "volumetric" },
  },
};
// Engine settings (DefineProbe.SettingVariations id -> UnitySettings value),
// measured with lit-default on one desktop and one mobile platform.
export const SETTING_VARIATIONS = {
  "colorspace-gamma": { colorSpace: "gamma" },
  "normalmap-dxt5nm": { normalMapEncoding: "dxt5nm" },
  "precision-unified": { shaderPrecision: "unified" },
  "lightmap-encoding-low": { lightmapEncoding: "low" },
  "lightmap-encoding-high": { lightmapEncoding: "high" },
};
const SETTING_PLATFORMS = ["d3d11", "vulkan-android"];

export async function buildEnvironmentCases() {
  const controls = await load("scripts/shader-ide/highlight-macro-controls.ts");
  const envState = await load("scripts/shader-ide/bootstrap/rendering-environment-state.ts");
  const { splitProfileKeywords } = await import(pathToFileURL(path.join(repoRoot, "libs", "engine", "src", "unit", "unity-pass-unit.ts")).href);

  const makeCase = (caseId, platform, variation, engine) => {
    const spec = CASES[caseId];
    const settings = envState.RENDERING_QUALITY_PRESETS[spec.environment];
    if (!settings) throw new Error(`unknown environment preset: ${spec.environment}`);
    const base = envState.createDefaultRenderingEnvironment();
    const environment = {
      ...base,
      platform,
      settings: { ...settings, ...(spec.settings ?? {}) },
      scene: { ...base.scene, ...(spec.scene ?? {}) },
      engine: { ...base.engine, ...engine },
    };
    const profileTokens = envState.profileKeywordTokens(controls.resolveHighlightPresetMacros(spec.keywords), environment);
    return {
      id: [caseId, platform, variation || "default"].join("|"),
      shader: SHADER,
      platform,
      variation,
      profileTokens,
      passes: PASSES.map((passName) => ({ passName, keywords: splitProfileKeywords(profileTokens, passName).keywords })),
    };
  };

  const cases = [];
  for (const platform of PLATFORMS) for (const caseId of Object.keys(CASES)) cases.push(makeCase(caseId, platform, "", {}));
  for (const platform of SETTING_PLATFORMS) {
    for (const [variation, engine] of Object.entries(SETTING_VARIATIONS)) cases.push(makeCase("lit-default", platform, variation, engine));
  }
  return cases;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cases = await buildEnvironmentCases();
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify({ cases }, null, 2)}\n`, "utf8");
  process.stdout.write(`[environment-cases] ${cases.length} cases -> ${path.relative(repoRoot, outPath)}\n`);
}
