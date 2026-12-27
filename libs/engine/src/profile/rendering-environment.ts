// The rendering environment: URP Asset / Renderer / Renderer Feature / engine
// settings plus scene assumptions, and the values of URP's templates. Which
// keywords URP turns on under them: environment-rules.ts.
// Material and object keywords (_NORMALMAP, LIGHTMAP_ON, INSTANCING_ON ...)
// stay outside: they are chosen per keyword as before.

export type RenderingPath = "forward" | "forward-plus" | "deferred" | "deferred-plus";
export const isDeferred = (path: RenderingPath) => path === "deferred" || path === "deferred-plus";
export type AdditionalLightsMode = "disabled" | "per-vertex" | "per-pixel";
export type ShEvaluationMode = "auto" | "per-vertex" | "mixed" | "per-pixel";
export type DecalTechnique = "none" | "automatic" | "dbuffer" | "screen-space";
export type DecalSurfaceData = "albedo" | "albedo-normal" | "albedo-normal-maos";
export type MixedLightingScene = "none" | "baked-indirect" | "subtractive" | "shadowmask";
export type ShadowmaskMode = "shadowmask" | "distance-shadowmask";
/** The mode of the Screen Space Reflection volume override. */
export type ScreenSpaceReflectionMode = "none" | "opaque" | "opaque-and-transparent";
/** What the volume says of ambient occlusion: off (Intensity 0), or rendered before or after opaque objects. */
export type SsaoMode = "none" | "before-opaque" | "after-opaque";
export type FogMode = "none" | "linear" | "exp" | "exp2";
/** The Fog volume override the Volumetric Fog renderer feature reads. */
export type FogVolumeMode = "none" | "analytic" | "volumetric";
export type LightFalloffMode = "inverse-squared" | "quadratic";

export type RenderingEnvironmentSettings = {
  // URP Asset
  gpuResidentDrawer: boolean;
  msaa: boolean;
  mainLightPerPixel: boolean;
  mainLightShadows: boolean;
  additionalLights: AdditionalLightsMode;
  additionalLightShadows: boolean;
  cascadeCount: 1 | 2 | 3 | 4;
  softShadows: boolean;
  softShadowQuality: "low" | "medium" | "high";
  renderingLayers: boolean;
  lightCookies: boolean;
  mixedLighting: boolean;
  reflectionProbeBlending: boolean;
  reflectionProbeBoxProjection: boolean;
  reflectionProbeAtlas: boolean;
  adaptiveProbeVolumes: boolean;
  probeVolumeShBands: 1 | 2;
  shEvaluation: ShEvaluationMode;
  // Renderer
  renderingPath: RenderingPath;
  accurateGbufferNormals: boolean;
  // Renderer Features
  ssao: boolean;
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
  // Graphics
  exposure: boolean;
  lightFalloff: LightFalloffMode;
  lightmapBicubicSampling: boolean;
  reflectionProbeRotation: boolean;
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
  ssao: SsaoMode;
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
  // URP Asset
  gpuResidentDrawer: false,
  msaa: false,
  mainLightPerPixel: true,
  mainLightShadows: true,
  additionalLights: "per-pixel",
  additionalLightShadows: true,
  cascadeCount: 4,
  softShadows: true,
  softShadowQuality: "high",
  renderingLayers: true,
  lightCookies: true,
  mixedLighting: true,
  reflectionProbeBlending: true,
  reflectionProbeBoxProjection: true,
  reflectionProbeAtlas: true,
  adaptiveProbeVolumes: false,
  probeVolumeShBands: 1,
  shEvaluation: "auto",
  // Renderer
  renderingPath: "forward-plus",
  accurateGbufferNormals: false,
  // Renderer Features
  ssao: true,
  screenSpaceShadows: false,
  screenSpaceReflection: false,
  screenSpaceReflectionAfterOpaque: false,
  decal: "none",
  decalSurfaceData: "albedo-normal-maos",
  decalLayers: false,
  volumetricFog: false,
  // Quality
  shadowmaskMode: "distance-shadowmask",
  billboardsFaceCameraPosition: true,
  // Graphics (URP's defaults: URPExposureSettings, URPLightFalloffSettings)
  exposure: true,
  lightFalloff: "inverse-squared",
  lightmapBicubicSampling: false,
  reflectionProbeRotation: false,
  // XR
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
  // What the volume overrides say until a profile changes them; they do nothing without their renderer features.
  ssao: "before-opaque",
  screenSpaceReflection: "opaque",
};
