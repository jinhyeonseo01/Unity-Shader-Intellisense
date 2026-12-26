// Rendering environment: URP Asset / Renderer / Renderer
// Feature / engine settings plus scene assumptions, resolved to the keywords
// URP enables for one pass of one frame. Rules and their URP C# evidence
// (file:line of the package version the comments name): docs/reviews/urp-settings-keywords-2026-12-01.md. Material and
// object keywords (_NORMALMAP, LIGHTMAP_ON, INSTANCING_ON ...) stay outside:
// they are chosen per keyword as before.
import { unityPlatformDefines, resolveUnityPlatform } from "../unit/unity-pass-unit";

export type RenderingPath = "forward" | "forward-plus" | "deferred" | "deferred-plus";
export type AdditionalLightsMode = "disabled" | "per-vertex" | "per-pixel";
export type ShEvaluationMode = "auto" | "per-vertex" | "mixed" | "per-pixel";
export type DecalTechnique = "none" | "automatic" | "dbuffer" | "screen-space";
export type DecalSurfaceData = "albedo" | "albedo-normal" | "albedo-normal-maos";
export type MixedLightingScene = "none" | "baked-indirect" | "subtractive" | "shadowmask";
export type ShadowmaskMode = "shadowmask" | "distance-shadowmask";
/** The mode of the Screen Space Reflection volume override. */
export type ScreenSpaceReflectionMode = "none" | "opaque" | "opaque-and-transparent";
export type FogMode = "none" | "linear" | "exp" | "exp2";
/** The Fog volume override the Volumetric Fog renderer feature reads. */
export type FogVolumeMode = "none" | "analytic" | "volumetric";
export type LightFalloffMode = "inverse-squared" | "quadratic";

export type RenderingEnvironmentSettings = {
  // Rendering (Renderer, URP Asset)
  renderingPath: RenderingPath;
  accurateGbufferNormals: boolean;
  msaa: boolean;
  // Lighting (URP Asset)
  mainLightPerPixel: boolean;
  additionalLights: AdditionalLightsMode;
  renderingLayers: boolean;
  lightCookies: boolean;
  mixedLighting: boolean;
  reflectionProbeBlending: boolean;
  reflectionProbeBoxProjection: boolean;
  reflectionProbeAtlas: boolean;
  adaptiveProbeVolumes: boolean;
  probeVolumeShBands: 1 | 2;
  shEvaluation: ShEvaluationMode;
  // Shadows (URP Asset)
  mainLightShadows: boolean;
  cascadeCount: 1 | 2 | 3 | 4;
  additionalLightShadows: boolean;
  softShadows: boolean;
  softShadowQuality: "low" | "medium" | "high";
  // Renderer Features
  ssao: boolean;
  ssaoAfterOpaque: boolean;
  screenSpaceShadows: boolean;
  screenSpaceReflection: boolean;
  screenSpaceReflectionAfterOpaque: boolean;
  decal: DecalTechnique;
  decalSurfaceData: DecalSurfaceData;
  decalLayers: boolean;
  volumetricFog: boolean;
  // Quality
  shadowmaskMode: ShadowmaskMode;
  billboardsFaceCameraPosition: boolean;
  // Other URP / Graphics settings
  gpuResidentDrawer: boolean;
  lightmapBicubicSampling: boolean;
  reflectionProbeRotation: boolean;
  exposure: boolean;
  lightFalloff: LightFalloffMode;
  // XR
  xrMobile: boolean;
};

/** What the frame contains; URP only enables some keywords when it does. */
export type SceneAssumptions = {
  mainLightCastsShadows: boolean;
  mainLightSoftShadows: boolean;
  additionalLightsVisible: boolean;
  additionalLightsCastShadows: boolean;
  cookieLights: boolean;
  mixedLighting: MixedLightingScene;
  fog: FogMode;
  fogVolume: FogVolumeMode;
  screenSpaceReflection: ScreenSpaceReflectionMode;
};

/** Which pass of the object shader is analyzed (keywords differ per pass). */
export type RenderingPassKind = "forward" | "gbuffer" | "depth-normals" | "other";

export type RenderingEnvironment = {
  settings: RenderingEnvironmentSettings;
  scene: SceneAssumptions;
};

// URP 3D template assets (PackageLoader/Assets/Settings/PC_RPAsset + PC_Renderer) and quality level.
export const PC_TEMPLATE_SETTINGS: RenderingEnvironmentSettings = {
  renderingPath: "forward-plus",
  accurateGbufferNormals: false,
  msaa: false,
  mainLightPerPixel: true,
  additionalLights: "per-pixel",
  renderingLayers: true,
  lightCookies: true,
  mixedLighting: true,
  reflectionProbeBlending: true,
  reflectionProbeBoxProjection: true,
  reflectionProbeAtlas: true,
  adaptiveProbeVolumes: false,
  probeVolumeShBands: 1,
  shEvaluation: "auto",
  mainLightShadows: true,
  cascadeCount: 4,
  additionalLightShadows: true,
  softShadows: true,
  softShadowQuality: "high",
  ssao: true,
  ssaoAfterOpaque: false,
  screenSpaceShadows: false,
  screenSpaceReflection: false,
  screenSpaceReflectionAfterOpaque: false,
  decal: "none",
  decalSurfaceData: "albedo-normal-maos",
  decalLayers: false,
  volumetricFog: false,
  shadowmaskMode: "distance-shadowmask",
  billboardsFaceCameraPosition: true,
  gpuResidentDrawer: false,
  lightmapBicubicSampling: false,
  reflectionProbeRotation: false,
  // URP Graphics settings defaults (URPExposureSettings, URPLightFalloffSettings).
  exposure: true,
  lightFalloff: "inverse-squared",
  xrMobile: false,
};

// Mobile_RPAsset + Mobile_Renderer.
export const MOBILE_TEMPLATE_SETTINGS: RenderingEnvironmentSettings = {
  ...PC_TEMPLATE_SETTINGS,
  renderingPath: "forward",
  reflectionProbeAtlas: false,
  cascadeCount: 1,
  additionalLightShadows: false,
  softShadows: false,
  ssao: false,
  shadowmaskMode: "shadowmask",
};

export const DEFAULT_SCENE_ASSUMPTIONS: SceneAssumptions = {
  mainLightCastsShadows: true,
  mainLightSoftShadows: true,
  additionalLightsVisible: true,
  additionalLightsCastShadows: true,
  cookieLights: false,
  mixedLighting: "none",
  fog: "none",
  fogVolume: "none",
  // What the volume override says until a scene changes it; it does nothing without the renderer feature.
  screenSpaceReflection: "opaque",
};

const isClustered = (path: RenderingPath) => path === "forward-plus" || path === "deferred-plus";
const isDeferred = (path: RenderingPath) => path === "deferred" || path === "deferred-plus";
const isGlPlatform = (platform: string) => /^(gles3|glcore)/.test(resolveUnityPlatform(platform));
const isWebGl = (platform: string) => resolveUnityPlatform(platform) === "gles3-web";
const isShaderApiMobile = (platform: string) => unityPlatformDefines(platform, "SHADER_API_MOBILE");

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

/** The minor versions of URP these rules were measured with. */
export const URP_RULE_VERSIONS: readonly string[] = ["17.7"];

/** URP global keywords for one pass of a frame in this environment. */
export function resolveRenderingKeywords(
  environment: RenderingEnvironment,
  platform: string,
  pass: RenderingPassKind = "forward",
): Set<string> {
  const { settings: s, scene } = environment;
  const out = new Set<string>();
  const add = (...names: string[]) => names.forEach((name) => out.add(name));
  const clustered = isClustered(s.renderingPath);
  const deferred = isDeferred(s.renderingPath);
  const gl = isGlPlatform(platform);
  // Meta Quest is XR mobile by platform; other XR mobile targets by setting.
  const xrMobile = s.xrMobile || resolveUnityPlatform(platform) === "vulkan-quest";

  // Rendering path (ForwardLights.cs:578-582, DeferredLights.cs:368-376).
  // URP still sets the old name of the keyword, for shaders that declare it.
  if (clustered) add("_CLUSTER_LIGHT_LOOP", "_FORWARD_PLUS");
  else if (s.additionalLights === "per-pixel" && scene.additionalLightsVisible) add("_ADDITIONAL_LIGHTS");
  else if (s.additionalLights === "per-vertex" && scene.additionalLightsVisible) add("_ADDITIONAL_LIGHTS_VERTEX");
  if (deferred) {
    add("_RENDER_PASS_ENABLED");
    if (s.accurateGbufferNormals) add("_GBUFFER_NORMALS_OCT");
  }

  // Lighting.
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

  // Shadows (MainLightShadowCasterPass.cs:321-323, ShadowUtils.cs:662-708).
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

  // Renderer features.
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

  // Other settings.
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
  return out;
}

/** Every keyword this model can turn on; the rest stay with the per-keyword list. */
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
