// Which keywords URP turns on for one pass of one frame, by topic. The rules
// and their URP C# evidence (file:line of the package version the comments
// name): docs/reviews/urp-settings-keywords-2026-12-01.md.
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

/** The rendering path (ForwardLights.cs:578-582, DeferredLights.cs:368-376). */
export const renderingPath: KeywordRule = ({ settings: s, scene, clustered, deferred }, add) => {
  // URP still sets the old name of the keyword, for shaders that declare it.
  if (clustered) add("_CLUSTER_LIGHT_LOOP", "_FORWARD_PLUS");
  else if (s.additionalLights === "per-pixel" && scene.additionalLightsVisible) add("_ADDITIONAL_LIGHTS");
  else if (s.additionalLights === "per-vertex" && scene.additionalLightsVisible) add("_ADDITIONAL_LIGHTS_VERTEX");
  if (deferred) {
    add("_RENDER_PASS_ENABLED");
    if (s.accurateGbufferNormals) add("_GBUFFER_NORMALS_OCT");
  }
};

/** Lights other than their shadows, and light that is baked. */
export const lighting: KeywordRule = ({ settings: s, scene, platform, clustered, xrMobile }, add) => {
  if (s.renderingLayers) add("_LIGHT_LAYERS");
  if (s.lightCookies && scene.cookieLights) add("_LIGHT_COOKIES");
  if (s.mixedLighting) {
    // ForwardLights.cs:626-632; the second keyword of Subtractive is its old name.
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

/** MainLightShadowCasterPass.cs:321-323, ShadowUtils.cs:662-708. */
export const shadows: KeywordRule = ({ settings: s, scene, pass, clustered, xrMobile }, add) => {
  const mainShadows = s.mainLightPerPixel && s.mainLightShadows && scene.mainLightCastsShadows;
  const additionalShadows = s.additionalLightShadows && scene.additionalLightsCastShadows && scene.additionalLightsVisible
    && (clustered || s.additionalLights === "per-pixel");
  if (mainShadows) {
    if (s.screenSpaceShadows && pass === "forward") add("_MAIN_LIGHT_SHADOWS_SCREEN");
    else add(s.cascadeCount > 1 ? "_MAIN_LIGHT_SHADOWS_CASCADE" : "_MAIN_LIGHT_SHADOWS");
  }
  if (additionalShadows) add("_ADDITIONAL_LIGHT_SHADOWS");
  if (s.softShadows && scene.mainLightSoftShadows && (mainShadows || additionalShadows)) {
    add(xrMobile ? `_SHADOWS_SOFT_${s.softShadowQuality.toUpperCase()}` : "_SHADOWS_SOFT");
  }
};

/** Renderer Features but decals and fog. */
export const rendererFeatures: KeywordRule = ({ settings: s, scene, pass }, add) => {
  if (s.ssao && !s.ssaoAfterOpaque && pass === "forward") add("_SCREEN_SPACE_OCCLUSION");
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
    add({ albedo: "_DBUFFER_MRT1", "albedo-normal": "_DBUFFER_MRT2", "albedo-normal-maos": "_DBUFFER_MRT3" }[s.decalSurfaceData]);
  }
  // Rendering layers written (RenderingLayerUtils.cs:53-87); GL strips it.
  const writesLayers = (decal !== "none" && s.decalLayers) || (deferred && s.renderingLayers);
  if (writesLayers && !gl) {
    const writer: RenderingPassKind = deferred ? "gbuffer" : decal === "dbuffer" || s.msaa ? "depth-normals" : "forward";
    if (writer === pass) add("_WRITE_RENDERING_LAYERS");
  }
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

/** The minor versions of URP these rules were measured with. */
export const URP_RULE_VERSIONS: readonly string[] = ["17.7"];

/** URP global keywords for one pass of a frame in this environment. */
export function resolveRenderingKeywords(environment: RenderingEnvironment, platform: string, pass: RenderingPassKind = "forward"): Set<string> {
  const out = new Set<string>();
  const frame = ruleFrame(environment, platform, pass);
  for (const rule of [renderingPath, lighting, shadows, rendererFeatures, decals, others]) rule(frame, (...names) => names.forEach((name) => out.add(name)));
  return out;
}

/** Every keyword the rules can turn on; the rest stay with the per-keyword list. */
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
