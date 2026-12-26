// How far the rules from settings to keywords (the engine's rendering
// environment) hold for a project. They were measured with some versions of
// Unity and URP; another version can have renamed a setting or a keyword,
// which its C# then does not have.
import fs from "node:fs/promises";
import path from "node:path";
import type { RenderingEnvironmentSettings } from "@clerin/shader-engine/profile/rendering-environment";
import { URP_RULE_VERSIONS } from "@clerin/shader-engine/profile/environment-rules";
import { UNITY_SOURCE_EDITOR_VERSION } from "@clerin/shader-engine/unit/unity-pass-unit";
import type { UnityPackage, UnityProject, UnmeasuredVersion } from "../protocol";
import { URP_PACKAGE } from "./rendering-settings";
import { packageOf } from "./unity-packages";

const CORE_PACKAGE = "com.unity.render-pipelines.core";

/** The names each setting is read by (rendering-settings.ts) and the keywords it turns on. */
const NAMES: Record<Exclude<keyof RenderingEnvironmentSettings, "xrMobile">, readonly string[]> = {
  renderingPath: ["m_RendererDataList", "m_DefaultRendererIndex", "m_RenderingMode", "_CLUSTER_LIGHT_LOOP", "_RENDER_PASS_ENABLED"],
  accurateGbufferNormals: ["m_AccurateGbufferNormals", "_GBUFFER_NORMALS_OCT"],
  msaa: ["m_MSAA"],
  mainLightPerPixel: ["m_MainLightRenderingMode"],
  additionalLights: ["m_AdditionalLightsRenderingMode", "_ADDITIONAL_LIGHTS", "_ADDITIONAL_LIGHTS_VERTEX"],
  renderingLayers: ["m_SupportsLightLayers", "_LIGHT_LAYERS"],
  lightCookies: ["m_SupportsLightCookies", "_LIGHT_COOKIES"],
  mixedLighting: ["m_MixedLightingSupported", "LIGHTMAP_SHADOW_MIXING", "SHADOWS_SHADOWMASK"],
  reflectionProbeBlending: ["m_ReflectionProbeBlending", "_REFLECTION_PROBE_BLENDING"],
  reflectionProbeBoxProjection: ["m_ReflectionProbeBoxProjection", "_REFLECTION_PROBE_BOX_PROJECTION"],
  reflectionProbeAtlas: ["m_ReflectionProbeAtlas", "_REFLECTION_PROBE_ATLAS"],
  adaptiveProbeVolumes: ["m_LightProbeSystem", "PROBE_VOLUMES_L1"],
  probeVolumeShBands: ["m_ProbeVolumeSHBands", "PROBE_VOLUMES_L2"],
  shEvaluation: ["m_ShEvalMode", "EVALUATE_SH_VERTEX", "EVALUATE_SH_MIXED"],
  mainLightShadows: ["m_MainLightShadowsSupported", "_MAIN_LIGHT_SHADOWS"],
  cascadeCount: ["m_ShadowCascadeCount", "_MAIN_LIGHT_SHADOWS_CASCADE"],
  additionalLightShadows: ["m_AdditionalLightShadowsSupported", "_ADDITIONAL_LIGHT_SHADOWS"],
  softShadows: ["m_SoftShadowsSupported", "_SHADOWS_SOFT"],
  softShadowQuality: ["m_SoftShadowQuality", "_SHADOWS_SOFT_LOW", "_SHADOWS_SOFT_MEDIUM", "_SHADOWS_SOFT_HIGH"],
  ssao: ["m_RendererFeatures", "ScreenSpaceAmbientOcclusion", "_SCREEN_SPACE_OCCLUSION"],
  ssaoAfterOpaque: ["AfterOpaque"],
  screenSpaceShadows: ["ScreenSpaceShadows", "_MAIN_LIGHT_SHADOWS_SCREEN"],
  screenSpaceReflection: ["ScreenSpaceReflectionRendererFeature", "_SCREEN_SPACE_REFLECTION", "_WRITE_SMOOTHNESS"],
  screenSpaceReflectionAfterOpaque: ["afterOpaque"],
  decal: ["DecalRendererFeature", "technique", "_DBUFFER_MRT1", "_DBUFFER_MRT2", "_DBUFFER_MRT3"],
  decalSurfaceData: ["dBufferSettings", "surfaceData"],
  decalLayers: ["decalLayers", "_WRITE_RENDERING_LAYERS"],
  volumetricFog: ["VolumetricFogRendererFeature", "_VOLUMETRIC_FOG", "_FOG_ANALYTIC", "_FOG_VOLUMETRIC"],
  shadowmaskMode: ["shadowmaskMode"],
  billboardsFaceCameraPosition: ["billboardsFaceCameraPosition", "BILLBOARD_FACE_CAMERA_POS"],
  gpuResidentDrawer: ["m_GPUResidentDrawerMode", "USE_LEGACY_LIGHTMAPS"],
  lightmapBicubicSampling: ["LightmapSamplingSettings", "m_UseBicubicLightmapSampling", "LIGHTMAP_BICUBIC_SAMPLING"],
  reflectionProbeRotation: ["URPReflectionProbeSettings", "useReflectionProbeRotation", "REFLECTION_PROBE_ROTATION"],
  exposure: ["URPExposureSettings", "m_UseExposure", "_EXPOSURE"],
  lightFalloff: ["URPLightFalloffSettings", "m_LightFalloffMode", "_LIGHT_FALLOFF_QUADRATIC"],
};

const minorOf = (version: string) => /^\d+\.\d+/.exec(version)?.[0] ?? version;

/** The versions of the project whose rules were not measured, with the nearest ones, whose rules it gets. A patch counts as its minor version. */
export function unmeasuredVersions(project: UnityProject): UnmeasuredVersion[] {
  const compare = (product: UnmeasuredVersion["product"], version: string | null | undefined, measured: readonly string[]) => {
    if (!version || measured.includes(minorOf(version))) return [];
    const number = (minor: string) => minor.split(".").reduce((sum, part) => sum * 1000 + Number(part), 0);
    const distance = (minor: string) => Math.abs(number(minor) - number(minorOf(version)));
    return [{ product, version: minorOf(version), used: measured.reduce((best, next) => (distance(next) < distance(best) ? next : best)) }];
  };
  return [
    ...compare("Unity", project.editorVersion, [minorOf(UNITY_SOURCE_EDITOR_VERSION)]),
    ...compare("URP", packageOf(project, URP_PACKAGE)?.version, URP_RULE_VERSIONS),
  ];
}

// The C# of a package stays while the projects are not read again.
const read = new WeakMap<UnityProject, Promise<ReadonlySet<string>>>();

/**
 * The settings the project's URP has under other names or not at all, by their
 * keys in the environment, as far as its C# tells. Empty for a measured
 * version as Unity installs it, whose files are not read.
 */
export function unknownSettings(project: UnityProject): Promise<ReadonlySet<string>> {
  let unknown = read.get(project);
  if (!unknown) read.set(project, unknown = findUnknown(project));
  return unknown;
}

async function findUnknown(project: UnityProject): Promise<ReadonlySet<string>> {
  const urp = packageOf(project, URP_PACKAGE);
  if (!urp?.path || (urp.readOnly && urp.version && URP_RULE_VERSIONS.includes(minorOf(urp.version)))) return new Set();
  const words = new Set<string>();
  for (const { path: folder } of [urp, packageOf(project, CORE_PACKAGE)].filter((found): found is UnityPackage => !!found?.path)) {
    await addWords(path.join(folder!, "Runtime"), words);
  }
  // A package without its C# tells nothing.
  return new Set(words.size ? Object.entries(NAMES).flatMap(([setting, names]) => (names.every((name) => words.has(name)) ? [] : [`settings.${setting}`])) : []);
}

async function addWords(folder: string, words: Set<string>): Promise<void> {
  const files = await fs.readdir(folder, { recursive: true }).catch(() => []);
  await Promise.all(files.filter((file) => file.endsWith(".cs")).map(async (file) => {
    const text = await fs.readFile(path.join(folder, file), "utf8").catch(() => "");
    for (const [word] of text.matchAll(/\w+/g)) words.add(word);
  }));
}
