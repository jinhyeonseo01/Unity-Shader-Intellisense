// Which keywords URP turns on for one pass of one frame, by topic. These are
// the rules of the newest version; urp-versions.ts says which of them another
// version has otherwise. The rules and their URP C# evidence (file:line of the
// package version the comments name): docs/reviews/urp-settings-keywords-2026-12-01.md.
import { resolveUnityPlatform, unityPlatformDefines } from "../unit/unity-pass-unit";
import type { RenderingEnvironment, RenderingEnvironmentSettings, RenderingPassKind, RenderingPath } from "./rendering-environment";

const isClustered = (path: RenderingPath) => path === "forward-plus" || path === "deferred-plus";
const isDeferred = (path: RenderingPath) => path === "deferred" || path === "deferred-plus";
const isGlPlatform = (platform: string) => /^(gles3|glcore)/.test(resolveUnityPlatform(platform));
const isWebGl = (platform: string) => resolveUnityPlatform(platform) === "gles3-web";
const isShaderApiMobile = (platform: string) => unityPlatformDefines(platform, "SHADER_API_MOBILE");

/** What the rules read. What several topics go by is worked out once, so that they cannot disagree. */
export type RuleFrame = {
  settings: RenderingEnvironmentSettings;
  scene: RenderingEnvironment["scene"];
  platform: string;
  pass: RenderingPassKind;
  clustered: boolean;
  deferred: boolean;
  gl: boolean;
  xrMobile: boolean;
};
/** Adds the keywords of its topic that are on. */
export type KeywordRule = (frame: RuleFrame, add: (...names: string[]) => void) => void;

export const ruleFrame = ({ settings, scene }: RenderingEnvironment, platform: string, pass: RenderingPassKind): RuleFrame => ({
  settings,
  scene,
  platform,
  pass,
  clustered: isClustered(settings.renderingPath),
  deferred: isDeferred(settings.renderingPath),
  gl: isGlPlatform(platform),
  // Meta Quest is XR mobile by platform; other XR mobile targets by setting.
  xrMobile: settings.xrMobile || resolveUnityPlatform(platform) === "vulkan-quest",
});

/**
 * The rendering path (ForwardLights.cs:621-625, DeferredLights.cs:368-376).
 * The keywords of additional lights stay on in a view without such lights,
 * since builds leave out the variants without them; XR mobile keeps those.
 */
export const renderingPath: KeywordRule = ({ settings: s, scene, clustered, deferred, xrMobile }, add) => {
  const additional = !xrMobile || scene.additionalLightsVisible;
  // URP still sets the old name of the keyword, for shaders that declare it.
  if (clustered) add("_CLUSTER_LIGHT_LOOP", "_FORWARD_PLUS");
  else if (s.additionalLights === "per-pixel" && additional) add("_ADDITIONAL_LIGHTS");
  else if (s.additionalLights === "per-vertex" && additional) add("_ADDITIONAL_LIGHTS_VERTEX");
  if (deferred) {
    add("_RENDER_PASS_ENABLED");
    if (s.accurateGbufferNormals) add("_GBUFFER_NORMALS_OCT");
  }
};

/** Lights other than their shadows, and light that is baked. */
export const lighting: KeywordRule = ({ settings: s, scene, platform, clustered, deferred, xrMobile }, add) => {
  if (s.renderingLayers) add("_LIGHT_LAYERS");
  // LightCookieManager.Setup: cookies of lights that light nothing do not count.
  if (s.lightCookies && scene.cookieLights && (s.mainLightPerPixel || s.additionalLights !== "disabled")) add("_LIGHT_COOKIES");
  // Only a light that casts shadows counts, and in forward only one that lights
  // something (ForwardLights.UpdateMixedLightingSetup, DeferredLights.ResolveMixedLightingMode).
  // Without a main light per pixel the brightest directional light is an additional one.
  const additional = deferred || s.additionalLights !== "disabled";
  const mixedLight = (scene.mainLightCastsShadows && (s.mainLightPerPixel || additional))
    || (scene.additionalLightsVisible && scene.additionalLightsCastShadows && additional);
  if (s.mixedLighting && mixedLight) {
    // ForwardLights.cs:627-632; the second keyword of Subtractive is its old name.
    if (scene.mixedLighting === "subtractive") add("LIGHTMAP_SHADOW_MIXING", "_MIXED_LIGHTING_SUBTRACTIVE");
    if (scene.mixedLighting === "shadowmask") add("SHADOWS_SHADOWMASK", ...(s.shadowmaskMode === "shadowmask" ? ["LIGHTMAP_SHADOW_MIXING"] : []));
  }
  const blending = s.reflectionProbeBlending || s.gpuResidentDrawer;
  if (blending) add("_REFLECTION_PROBE_BLENDING");
  if (s.reflectionProbeBoxProjection) add("_REFLECTION_PROBE_BOX_PROJECTION");
  if (clustered && blending && (s.reflectionProbeAtlas || s.renderingPath === "deferred-plus" || s.gpuResidentDrawer)) {
    add("_REFLECTION_PROBE_ATLAS");
  }
  if (s.adaptiveProbeVolumes && !isWebGl(platform)) add(s.probeVolumeShBands === 2 ? "PROBE_VOLUMES_L2" : "PROBE_VOLUMES_L1");
  const sh = s.shEvaluation === "auto"
    ? (isShaderApiMobile(platform) || /^switch2?$/.test(resolveUnityPlatform(platform)) || xrMobile ? "per-vertex" : "per-pixel")
    : s.shEvaluation;
  if (sh === "per-vertex") add("EVALUATE_SH_VERTEX");
  if (sh === "mixed") add("EVALUATE_SH_MIXED");
};

/**
 * MainLightShadowCasterPass.cs:321-323, ShadowUtils.cs:662-708. A view whose
 * lights cast no shadows keeps the plain keywords, with an empty shadow map,
 * since builds leave out the variants without shadows
 * (ShadowUtils.ShouldEnableKeywordForEmptyShadowmap).
 */
export const shadows: KeywordRule = ({ settings: s, scene, pass, xrMobile }, add) => {
  const main = s.mainLightPerPixel && s.mainLightShadows;
  const mainShadows = main && scene.mainLightCastsShadows;
  // UniversalRenderPipeline.cs:2318: Forward+ has them whatever the mode of the lights, Deferred+ does not.
  const additional = s.additionalLightShadows && (s.additionalLights === "per-pixel" || s.renderingPath === "forward-plus");
  const additionalShadows = additional && scene.additionalLightsCastShadows && scene.additionalLightsVisible;
  if (mainShadows && s.screenSpaceShadows && (pass === "forward" || pass === "gbuffer")) add("_MAIN_LIGHT_SHADOWS_SCREEN");
  else if (main) add(mainShadows && s.cascadeCount > 1 ? "_MAIN_LIGHT_SHADOWS_CASCADE" : "_MAIN_LIGHT_SHADOWS");
  if (additional) add("_ADDITIONAL_LIGHT_SHADOWS");
  if (s.softShadows && scene.mainLightSoftShadows && (mainShadows || additionalShadows)) {
    add(xrMobile ? `_SHADOWS_SOFT_${s.softShadowQuality.toUpperCase()}` : "_SHADOWS_SOFT");
  }
};

/** Renderer Features but decals and fog. */
export const rendererFeatures: KeywordRule = ({ settings: s, scene, pass }, add) => {
  // The volume decides over the feature's own settings (ScreenSpaceAmbientOcclusion.AddRenderPasses).
  if (s.ssao && scene.ssao === "before-opaque" && (pass === "forward" || pass === "gbuffer")) add("_SCREEN_SPACE_OCCLUSION");
  // ScreenSpaceReflectionRendererFeature.AddRenderPasses. After Opaque leaves
  // the opaque pass without the texture (ScreenSpaceReflectionPass), so the
  // keyword is off, but the pass still reads the smoothness of depth normals.
  // Transparent objects have it with their own mode only; this is the opaque
  // objects' answer.
  if (s.screenSpaceReflection && scene.screenSpaceReflection !== "none") {
    if (pass === "depth-normals") add("_WRITE_SMOOTHNESS");
    if (!s.screenSpaceReflectionAfterOpaque && (pass === "forward" || pass === "gbuffer")) add("_SCREEN_SPACE_REFLECTION");
  }
};

/** DecalRendererFeature.GetTechnique / IsAutomaticDBuffer (DecalRendererFeature.cs:302-326, 362-373). */
export function resolveDecalTechnique(
  settings: RenderingEnvironmentSettings,
  platform: string,
): "none" | "dbuffer" | "screen-space" | "gbuffer" {
  if (settings.decal === "none") return "none";
  const deferred = isDeferred(settings.renderingPath);
  const nonDbuffer = deferred ? "gbuffer" : "screen-space";
  if (settings.decal === "screen-space") return nonDbuffer;
  if (isGlPlatform(platform)) return settings.decal === "dbuffer" ? "none" : nonDbuffer;
  if (settings.decal === "dbuffer") return "dbuffer";
  const automaticDbuffer = (!isShaderApiMobile(platform) && !isWebGl(platform)) || (deferred && settings.accurateGbufferNormals);
  return automaticDbuffer ? "dbuffer" : nonDbuffer;
}

/** Decals, and which pass writes the rendering layers they read. */
export const decals: KeywordRule = ({ settings: s, platform, pass, deferred, gl }, add) => {
  const decal = resolveDecalTechnique(s, platform);
  if (decal === "dbuffer" && !gl && (pass === "forward" || pass === "gbuffer")) {
    // Automatic renders all surface data, whatever the setting of the DBuffer says (GetDBufferSettings).
    const data = s.decal === "automatic" ? "albedo-normal-maos" : s.decalSurfaceData;
    add({ albedo: "_DBUFFER_MRT1", "albedo-normal": "_DBUFFER_MRT2", "albedo-normal-maos": "_DBUFFER_MRT3" }[data]);
  }
  // Rendering layers written (RenderingLayerUtils.cs:53-87); GL strips it.
  const decalLayers = decal !== "none" && s.decalLayers;
  // The DBuffer reads them before the opaque pass, in deferred also from what only the forward pass draws.
  const inPrepass = decalLayers && (decal === "dbuffer" || (s.msaa && !deferred));
  const writers: RenderingPassKind[] = [
    ...(inPrepass ? ["depth-normals" as const] : []),
    ...(deferred ? (decalLayers || s.renderingLayers ? ["gbuffer" as const] : []) : decalLayers && !inPrepass ? ["forward" as const] : []),
  ];
  if (!gl && writers.includes(pass)) add("_WRITE_RENDERING_LAYERS");
};

/** Fog, and the settings that turn on a keyword of their own. */
export const others: KeywordRule = ({ settings: s, scene, gl }, add) => {
  if (s.billboardsFaceCameraPosition) add("BILLBOARD_FACE_CAMERA_POS");
  if (s.gpuResidentDrawer && !gl) add("USE_LEGACY_LIGHTMAPS");
  if (s.lightmapBicubicSampling) add("LIGHTMAP_BICUBIC_SAMPLING");
  if (s.reflectionProbeRotation) add("REFLECTION_PROBE_ROTATION");
  if (scene.fog !== "none") add({ linear: "FOG_LINEAR", exp: "FOG_EXP", exp2: "FOG_EXP2" }[scene.fog]);
  // ForwardLights.cs (exposure, falloff); VolumetricFogRendererFeature.AddRenderPasses
  // and VolumetricFogGlobalsPass (fog). The fog mode pair (_FOG_ANALYTIC
  // _FOG_VOLUMETRIC) has no off variant: without fog the analyzer takes its
  // first keyword as Unity does, so this adds one only when a Fog volume runs.
  if (s.exposure) add("_EXPOSURE");
  if (s.lightFalloff === "quadratic") add("_LIGHT_FALLOFF_QUADRATIC");
  if (s.volumetricFog && scene.fogVolume !== "none") {
    add("_VOLUMETRIC_FOG", scene.fogVolume === "volumetric" ? "_FOG_VOLUMETRIC" : "_FOG_ANALYTIC");
  }
};

/** Every keyword the rules of some version can turn on; the rest stay with the per-keyword list. */
export const RENDERING_ENVIRONMENT_KEYWORDS: ReadonlySet<string> = new Set([
  "_CLUSTER_LIGHT_LOOP", "_FORWARD_PLUS", "_ADDITIONAL_LIGHTS", "_ADDITIONAL_LIGHTS_VERTEX", "_RENDER_PASS_ENABLED", "_GBUFFER_NORMALS_OCT",
  "_LIGHT_LAYERS", "_LIGHT_COOKIES", "LIGHTMAP_SHADOW_MIXING", "SHADOWS_SHADOWMASK", "_MIXED_LIGHTING_SUBTRACTIVE",
  "_REFLECTION_PROBE_BLENDING", "_REFLECTION_PROBE_BOX_PROJECTION", "_REFLECTION_PROBE_ATLAS",
  "PROBE_VOLUMES_L1", "PROBE_VOLUMES_L2", "EVALUATE_SH_VERTEX", "EVALUATE_SH_MIXED",
  "_MAIN_LIGHT_SHADOWS", "_MAIN_LIGHT_SHADOWS_CASCADE", "_MAIN_LIGHT_SHADOWS_SCREEN", "_ADDITIONAL_LIGHT_SHADOWS",
  "_SHADOWS_SOFT", "_SHADOWS_SOFT_LOW", "_SHADOWS_SOFT_MEDIUM", "_SHADOWS_SOFT_HIGH",
  "_SCREEN_SPACE_OCCLUSION", "_DBUFFER_MRT1", "_DBUFFER_MRT2", "_DBUFFER_MRT3", "_WRITE_RENDERING_LAYERS",
  "_SCREEN_SPACE_REFLECTION", "_WRITE_SMOOTHNESS", "BILLBOARD_FACE_CAMERA_POS",
  "USE_LEGACY_LIGHTMAPS", "LIGHTMAP_BICUBIC_SAMPLING", "REFLECTION_PROBE_ROTATION",
  "FOG_LINEAR", "FOG_EXP", "FOG_EXP2",
  "_EXPOSURE", "_LIGHT_FALLOFF_QUADRATIC", "_VOLUMETRIC_FOG", "_FOG_ANALYTIC", "_FOG_VOLUMETRIC",
]);
