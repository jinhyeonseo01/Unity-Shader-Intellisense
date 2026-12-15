// R11 rendering environment: settings -> URP keywords
// (docs/reviews/urp-settings-keywords-2026-12-01.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SCENE_ASSUMPTIONS,
  MOBILE_TEMPLATE_SETTINGS,
  PC_TEMPLATE_SETTINGS,
  resolveDecalTechnique,
  resolveRenderingKeywords,
  type RenderingEnvironmentSettings,
} from "../../src/scripts/shader-ide/rendering-environment";
import { splitProfileKeywords } from "../../src/analysis-core/unit/unity-pass-unit";
import { WorkspaceAnalyzer } from "../../src/analysis-core/unit/workspace-analyzer";
import {
  createDefaultRenderingEnvironment,
  enabledMacrosWithEnvironment,
  overridesFromEnabled,
  profileKeywordTokens,
} from "../../src/scripts/shader-ide/bootstrap/rendering-environment-state";

const keywords = (settings: RenderingEnvironmentSettings, platform: string, pass: "forward" | "gbuffer" | "depth-normals" = "forward") =>
  [...resolveRenderingKeywords({ settings, scene: DEFAULT_SCENE_ASSUMPTIONS }, platform, pass)].sort();

test("PC template on D3D11 matches the review's template table", () => {
  assert.deepEqual(keywords(PC_TEMPLATE_SETTINGS, "d3d11"), [
    "_ADDITIONAL_LIGHT_SHADOWS", "_CLUSTER_LIGHT_LOOP", "_LIGHT_LAYERS", "_MAIN_LIGHT_SHADOWS_CASCADE",
    "_REFLECTION_PROBE_ATLAS", "_REFLECTION_PROBE_BLENDING", "_REFLECTION_PROBE_BOX_PROJECTION",
    "_SCREEN_SPACE_OCCLUSION", "_SHADOWS_SOFT", "_EXPOSURE",
  ].sort());
});

test("Mobile template on Android: Forward, no atlas, SH per vertex", () => {
  assert.deepEqual(keywords(MOBILE_TEMPLATE_SETTINGS, "vulkan-android"), [
    "EVALUATE_SH_VERTEX", "_ADDITIONAL_LIGHTS", "_LIGHT_LAYERS", "_MAIN_LIGHT_SHADOWS",
    "_REFLECTION_PROBE_BLENDING", "_REFLECTION_PROBE_BOX_PROJECTION", "_EXPOSURE",
  ].sort());
});

test("a Fog volume picks the fog mode keyword; exposure and falloff follow Graphics settings", () => {
  const scene = (fogVolume: "none" | "analytic" | "volumetric") => ({ ...DEFAULT_SCENE_ASSUMPTIONS, fogVolume });
  const fog = (volumetricFog: boolean, fogVolume: "none" | "analytic" | "volumetric") =>
    [...resolveRenderingKeywords({ settings: { ...PC_TEMPLATE_SETTINGS, volumetricFog }, scene: scene(fogVolume) }, "d3d11")]
      .filter((k) => /FOG/.test(k)).sort();
  assert.deepEqual(fog(false, "volumetric"), []);
  assert.deepEqual(fog(true, "none"), []);
  assert.deepEqual(fog(true, "analytic"), ["_FOG_ANALYTIC", "_VOLUMETRIC_FOG"]);
  assert.deepEqual(fog(true, "volumetric"), ["_FOG_VOLUMETRIC", "_VOLUMETRIC_FOG"]);
  const other = keywords({ ...PC_TEMPLATE_SETTINGS, exposure: false, lightFalloff: "quadratic" }, "d3d11");
  assert.ok(!other.includes("_EXPOSURE") && other.includes("_LIGHT_FALLOFF_QUADRATIC"));
});

test("atlas needs a clustered path; deferred always enables the render pass keyword", () => {
  assert.ok(!keywords({ ...PC_TEMPLATE_SETTINGS, renderingPath: "forward" }, "d3d11").includes("_REFLECTION_PROBE_ATLAS"));
  const deferred = keywords({ ...PC_TEMPLATE_SETTINGS, renderingPath: "deferred", accurateGbufferNormals: true }, "d3d11", "gbuffer");
  for (const name of ["_RENDER_PASS_ENABLED", "_GBUFFER_NORMALS_OCT", "_WRITE_RENDERING_LAYERS"]) assert.ok(deferred.includes(name), name);
  assert.ok(!deferred.includes("_SCREEN_SPACE_OCCLUSION"));
});

test("decal technique follows path and platform", () => {
  const decal = { ...PC_TEMPLATE_SETTINGS, decal: "automatic" as const };
  assert.equal(resolveDecalTechnique(decal, "d3d11"), "dbuffer");
  assert.equal(resolveDecalTechnique(decal, "vulkan-android"), "screen-space");
  assert.equal(resolveDecalTechnique({ ...decal, renderingPath: "deferred" }, "gles3-android"), "gbuffer");
  assert.equal(resolveDecalTechnique({ ...decal, renderingPath: "deferred", accurateGbufferNormals: true }, "vulkan-android"), "dbuffer");
  assert.ok(keywords(decal, "d3d11").includes("_DBUFFER_MRT3"));
  assert.ok(!keywords({ ...decal, decal: "dbuffer" }, "gles3-android").includes("_DBUFFER_MRT3"));
});

test("XR mobile uses soft shadow tiers; WebGL drops APV", () => {
  const quest = keywords({ ...PC_TEMPLATE_SETTINGS, softShadowQuality: "medium" }, "vulkan-quest");
  assert.ok(quest.includes("_SHADOWS_SOFT_MEDIUM") && !quest.includes("_SHADOWS_SOFT"));
  const apv = { ...PC_TEMPLATE_SETTINGS, adaptiveProbeVolumes: true, probeVolumeShBands: 2 as const };
  assert.ok(keywords(apv, "d3d11").includes("PROBE_VOLUMES_L2"));
  assert.ok(!keywords(apv, "gles3-web").includes("PROBE_VOLUMES_L2"));
  assert.ok(keywords(apv, "webgpu-web").includes("PROBE_VOLUMES_L2"));
});

// ---- profile tokens: the environment travels inside the keyword list ----

test("profile tokens split into platform, settings and the keywords of a pass", () => {
  const split = splitProfileKeywords(
    ["@platform:vulkan-android", "@setting:lightmapEncoding=low", "@setting:colorSpace=bogus", "_A", "_W@depth-normals", "_F@forward"],
    "DepthNormals",
  );
  assert.equal(split.platform, "vulkan-android");
  assert.deepEqual(split.settings, { lightmapEncoding: "low" });
  assert.deepEqual(split.keywords.sort(), ["_A", "_W"]);
  assert.deepEqual(splitProfileKeywords(["_F@forward"], null).keywords, ["_F"]);
});

test("environment tokens: defaults send none, pass-specific keywords get a kind", () => {
  const env = createDefaultRenderingEnvironment();
  const tokens = profileKeywordTokens(["_NORMALMAP"], env);
  assert.ok(tokens.includes("_NORMALMAP") && tokens.includes("_CLUSTER_LIGHT_LOOP"));
  assert.ok(tokens.includes("_SCREEN_SPACE_OCCLUSION@forward"));
  assert.ok(!tokens.some((t) => t.startsWith("@")));
  const android = profileKeywordTokens([], { ...env, platform: "vulkan-android", engine: { ...env.engine, lightmapEncoding: "low" } });
  assert.ok(android.includes("@platform:vulkan-android") && android.includes("@setting:lightmapEncoding=low"));
});

test("keyword tab choices on environment keywords become overrides", () => {
  const env = createDefaultRenderingEnvironment();
  const enabled = enabledMacrosWithEnvironment(["_NORMALMAP"], env);
  enabled.delete("_SCREEN_SPACE_OCCLUSION");
  enabled.add("_LIGHT_COOKIES");
  const overrides = overridesFromEnabled(enabled, env);
  assert.deepEqual(overrides, { _LIGHT_COOKIES: true, _SCREEN_SPACE_OCCLUSION: false });
  const again = enabledMacrosWithEnvironment(enabled, { ...env, overrides });
  assert.deepEqual([...again].sort(), [...enabled].sort());
});

test("the analyzer reads platform tokens", async () => {
  const analyzer = new WorkspaceAnalyzer({ fetchSource: async () => null });
  analyzer.setDocument("virtual:Assets/P.hlsl", "#if defined(SHADER_API_MOBILE)\nfloat mobile;\n#endif\n");
  const inactive = async (keywords: string[]) =>
    ((await analyzer.analyze("virtual:Assets/P.hlsl", 1, { keywords }))!.services.unit.result.inactiveRanges.get("virtual:Assets/P.hlsl") ?? []).length;
  assert.equal(await inactive([]), 1);
  assert.equal(await inactive(["@platform:vulkan-android"]), 0);
});

test("keyword presets hold material keywords; environment presets hold URP settings", async () => {
  const { resolveHighlightPresetMacros, detectHighlightMacroPresetId } = await import("../../src/scripts/shader-ide/highlight-macro-controls");
  const { RENDERING_QUALITY_PRESETS, environmentKeywords, presetSelection } = await import("../../src/scripts/shader-ide/bootstrap/rendering-environment-state");
  const env = (settings: RenderingEnvironmentSettings, platform?: string) => {
    const base = createDefaultRenderingEnvironment();
    return { ...base, platform: platform ?? base.platform, settings: { ...settings } };
  };
  const pc = environmentKeywords(env(RENDERING_QUALITY_PRESETS.pc), "forward");
  assert.ok(pc.has("_REFLECTION_PROBE_ATLAS") && pc.has("_CLUSTER_LIGHT_LOOP") && !pc.has("_ADDITIONAL_LIGHTS"));
  assert.ok(environmentKeywords(env(RENDERING_QUALITY_PRESETS["pc-deferred"]), "gbuffer").has("_RENDER_PASS_ENABLED"));
  assert.ok(!environmentKeywords(env(RENDERING_QUALITY_PRESETS["pc-forward"]), "forward").has("_CLUSTER_LIGHT_LOOP"));
  assert.equal(environmentKeywords(env(RENDERING_QUALITY_PRESETS.off), "forward").size, 0);
  assert.ok(environmentKeywords(env(RENDERING_QUALITY_PRESETS.mobile, "vulkan-android"), "forward").has("EVALUATE_SH_VERTEX"));
  assert.deepEqual(resolveHighlightPresetMacros("baseline-none"), []);
  // A keyword preset leaves the environment alone and is found again under any environment.
  const deferred = env(RENDERING_QUALITY_PRESETS["pc-deferred"]);
  const applied = presetSelection(deferred, "lit-default");
  assert.equal(applied.environment, deferred);
  assert.equal(detectHighlightMacroPresetId(applied.enabledMacros), "lit-default");
});

test("each environment keyword names the settings that turned it on (R11 leftovers)", async () => {
  const { environmentKeywordSources } = await import("../../src/scripts/shader-ide/bootstrap/rendering-environment-controls");
  const names = (sources: ReturnType<typeof environmentKeywordSources>, keyword: string) =>
    (sources.get(keyword) ?? []).map((s) => (s.kind === "control" ? s.control.key : s.kind));
  const pc = environmentKeywordSources(createDefaultRenderingEnvironment());
  assert.deepEqual(names(pc, "_CLUSTER_LIGHT_LOOP"), ["renderingPath"]);
  // Switches that are off (Screen Space Shadows, XR mobile) turned nothing on.
  assert.deepEqual(names(pc, "_MAIN_LIGHT_SHADOWS_CASCADE"), ["mainLightPerPixel", "mainLightShadows", "cascadeCount", "mainLightCastsShadows"]);
  const mobile = environmentKeywordSources({
    ...createDefaultRenderingEnvironment(),
    platform: "vulkan-android",
    settings: { ...MOBILE_TEMPLATE_SETTINGS },
    overrides: { _LIGHT_LAYERS: true },
  });
  assert.deepEqual(names(mobile, "EVALUATE_SH_VERTEX"), ["platform", "shEvaluation"]);
  assert.deepEqual(names(mobile, "_LIGHT_LAYERS"), ["override"]);
});
