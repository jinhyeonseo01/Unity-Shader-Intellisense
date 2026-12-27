// The rendering environment a Unity project sets, read from its text-
// serialized files without Unity: the quality level the editor uses, that
// level's URP Asset (else the Graphics settings' one), the asset's default
// renderer with its renderer features, URP's graphics settings, the Volume
// Profiles of both (volume-profiles.ts), and the
// Player settings (player-settings.ts) with the platform the editor draws with
// (editor-platform.ts). A field a file does not have takes the value URP's C#
// gives it, as Unity does when it loads the file. The rest of the environment
// stays the engine's default: the lights, fog mode and mixed lighting of the
// scene and XR are not project settings.
import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_SCENE_ASSUMPTIONS,
  PC_TEMPLATE_SETTINGS,
  type RenderingEnvironment,
  type RenderingEnvironmentSettings,
} from "@clerin/shader-engine/profile/rendering-environment";
import { resolveRenderingKeywords, urpVersionOf, type UrpVersion } from "@clerin/shader-engine/profile/urp-versions";
import { passKindKeywordTokens, platformToken, settingTokens, type UnitySettings } from "@clerin/shader-engine/unit/unity-pass-unit";
import type { ProjectRendering, RenderingNotice } from "../protocol";
import { projectPlatform } from "./editor-platform";
import { readText } from "./files";
import { engineSettings, readPlayer } from "./player-settings";
import type { UnityEnvironment } from "./unity-bridge";
import { isMap, metaGuid, parseUnityYaml, type UnityObject, type YamlMap, type YamlValue } from "./unity-yaml";
import { volumeValues } from "./volume-profiles";

// The GUIDs of URP's scripts (their .cs.meta files in the package), which
// Unity keeps from version to version so that assets keep their scripts.
const SCRIPTS = {
  asset: "bf2edee5c58d82540a51f03df9d42094", // Runtime/Data/UniversalRenderPipelineAsset.cs
  renderer: "de640fe3d0db1804a85f9fc8f5cadab6", // Runtime/UniversalRendererData.cs
  ssao: "f62c9c65cf3354c93be831c8bc075510", // Runtime/RendererFeatures/ScreenSpaceAmbientOcclusion.cs
  decal: "a1614fc811f8f184697d9bee70ab9fe5", // Runtime/RendererFeatures/DecalRendererFeature.cs
  screenSpaceShadows: "e32e72b6a3f58a24c9033e2b9275eea0", // Runtime/RendererFeatures/ScreenSpaceShadows.cs
  screenSpaceReflection: "fb9f2fe3baf0e8c46bf390df937e6187", // Runtime/RendererFeatures/ScreenSpaceReflectionRendererFeature/ScreenSpaceReflectionRendererFeature.cs
  volumetricFog: "4c92a7d359db04753ad2be12cef90376", // Runtime/RendererFeatures/Fog/VolumetricFogRendererFeature.cs
};
export const URP_PACKAGE = "com.unity.render-pipelines.universal";

/** The version of URP whose rules a project with these packages gets. */
export const urpOf = (packages: readonly { name: string; version?: string | null }[] | null): UrpVersion => urpVersionOf(packages?.find(({ name }) => name === URP_PACKAGE)?.version);

/** One quality level's environment: null when it renders without URP (the Built-in Render Pipeline or another pipeline). */
export type QualityLevelEnvironment = Pick<ProjectRendering, "pipelineAsset" | "renderer" | "globalSettings" | "volumeProfile" | "environment" | "unknownValues">;
export const NO_ASSETS = { pipelineAsset: null, renderer: null, globalSettings: null, volumeProfile: null, unknownValues: [] };

// A file the environment needs and cannot be read; the project then gets a preset.
class Unreadable extends Error {
  readonly notice: RenderingNotice;

  constructor(notice: RenderingNotice) {
    super(`${notice.reason}: ${notice.file}`);
    this.notice = notice;
  }
}

type ReferencedAsset = { file: string; objects: UnityObject[] };

class ProjectReader {
  readonly root: string;
  /** The files read, as absolute paths. */
  readonly files: string[] = [];
  /** What the editor has in memory, which goes before the files. */
  readonly unity: UnityEnvironment | null;
  // Each file is read once: levels can share assets.
  private readonly read = new Map<string, UnityObject[] | null | "binary">();
  private guids: Map<string, string> | undefined;

  constructor(root: string, unity: UnityEnvironment | null = null) {
    this.root = root;
    this.unity = unity;
  }

  /** The objects of a file of the project, or null when it is missing. */
  objects(relative: string): UnityObject[] | null {
    // The editor tells of a file as a whole.
    const inMemory = this.unity?.assets.find((asset) => path.relative(asset.path, relative) === "");
    if (inMemory) return inMemory.objects;
    const file = path.join(this.root, relative);
    if (!this.read.has(file)) {
      this.files.push(file);
      const text = readText(file);
      this.read.set(file, text === null ? null : parseUnityYaml(text) ?? "binary");
    }
    const objects = this.read.get(file);
    if (objects === "binary") throw new Unreadable({ reason: "binary", file: relative.replaceAll("\\", "/") });
    return objects ?? null;
  }

  /**
   * The objects of the asset a reference (`{fileID, guid, type}`) names; null
   * for no reference, and for an asset that is not there unless `required`.
   */
  referenced(reference: YamlValue | undefined, from: string, required = true): ReferencedAsset | null {
    const guid = isMap(reference) && typeof reference.guid === "string" && reference.fileID !== "0" ? reference.guid : null;
    if (!guid) return null;
    const file = this.assetPath(guid);
    const objects = file ? this.objects(file) : null;
    if (file && objects) return { file: file.replaceAll("\\", "/"), objects };
    if (required) throw new Unreadable({ reason: "missing", file: from });
    return null;
  }

  // Assets are found by GUID in the .meta files beside them, in Assets/ and
  // in the project's own packages. Unity skips hidden folders and folders
  // whose name ends in "~"; so does this.
  private assetPath(guid: string): string | null {
    const inMemory = this.unity?.assets.find((asset) => asset.guid === guid);
    if (inMemory) return inMemory.path;
    if (!this.guids) {
      const guids = new Map<string, string>();
      const walk = (folder: string) => {
        let entries: fs.Dirent[];
        try {
          entries = fs.readdirSync(path.join(this.root, folder), { withFileTypes: true });
        } catch {
          return;
        }
        for (const entry of entries) {
          const child = path.join(folder, entry.name);
          if (entry.isDirectory() && !entry.name.startsWith(".") && !entry.name.endsWith("~")) walk(child);
          else if (entry.isFile() && entry.name.endsWith(".asset.meta")) {
            const found = metaGuid(readText(path.join(this.root, child)) ?? "");
            if (found) guids.set(found, child.slice(0, -".meta".length));
          }
        }
      };
      walk("Assets");
      walk("Packages");
      this.guids = guids;
    }
    return this.guids.get(guid) ?? null;
  }
}

const int = (value: YamlValue | undefined, fallback: number) => {
  const number = typeof value === "string" ? Number.parseInt(value, 10) : Number.NaN;
  return Number.isFinite(number) ? number : fallback;
};
const bool = (value: YamlValue | undefined, fallback: boolean) => (value === "1" ? true : value === "0" ? false : fallback);
const scriptOf = (object: UnityObject) => (isMap(object.fields.m_Script) ? object.fields.m_Script.guid : undefined);

/** The quality levels' names and the level the editor uses: the one it tells of, else the one it last saved. */
function readQualityLevels(reader: ProjectReader): { levels: YamlMap[]; current: number | null } {
  const fields = reader.objects("ProjectSettings/QualitySettings.asset")?.[0]?.fields;
  const levels = Array.isArray(fields?.m_QualitySettings) ? fields.m_QualitySettings.filter(isMap) : [];
  const current = reader.unity?.quality ?? int(fields?.m_CurrentQuality, 0);
  return { levels, current: levels.length === 0 ? null : Math.min(Math.max(current, 0), levels.length - 1) };
}

const urpAsset = (objects: UnityObject[] | undefined) => objects?.find((object) => scriptOf(object) === SCRIPTS.asset)?.fields;

/** The pipeline asset of a level; one without its own uses the Graphics settings' one. */
function pipelineOf(reader: ProjectReader, graphics: YamlMap, level: YamlMap | undefined): ReferencedAsset | null {
  const own = level?.customRenderPipeline;
  return isMap(own) && own.fileID !== "0"
    ? reader.referenced(own, "ProjectSettings/QualitySettings.asset")
    : reader.referenced(graphics.m_CustomRenderPipeline, "ProjectSettings/GraphicsSettings.asset");
}

/** The default renderer of a URP Asset. `feature`: the fields of a renderer feature that is on, by its script. */
function readRenderer(reader: ProjectReader, asset: YamlMap, pipelineFile: string) {
  const renderers = Array.isArray(asset.m_RendererDataList) ? asset.m_RendererDataList : [];
  const found = reader.referenced(renderers[int(asset.m_DefaultRendererIndex, 0)], pipelineFile);
  const fields = found?.objects.find((object) => scriptOf(object) === SCRIPTS.renderer)?.fields ?? {};
  // A renderer's features are objects of its own file, listed by file id.
  const listed = new Set((Array.isArray(fields.m_RendererFeatures) ? fields.m_RendererFeatures : []).flatMap((item) =>
    isMap(item) && typeof item.fileID === "string" ? [item.fileID] : []));
  const feature = (script: string) => found?.objects.find((object) =>
    listed.has(object.fileId) && scriptOf(object) === script && bool(object.fields.m_Active, true))?.fields;
  return { file: found?.file ?? null, fields, feature };
}

/** URP's graphics settings, which its global settings asset has. `setting`: the fields of one, by its C# class. */
function readGlobalSettings(reader: ProjectReader, graphics: YamlMap) {
  const assets = graphics.m_RenderPipelineGlobalSettingsMap;
  const reference = isMap(assets) ? assets["UnityEngine.Rendering.Universal.UniversalRenderPipeline"] : undefined;
  // Unity makes new global settings when they are missing, with URP's defaults.
  const found = reader.referenced(reference, "ProjectSettings/GraphicsSettings.asset", false);
  const references = found?.objects[0]?.fields.references;
  const listed = isMap(references) && Array.isArray(references.RefIds) ? references.RefIds.filter(isMap) : [];
  const setting = (className: string) => {
    const data = listed.find(({ type }) => isMap(type) && type.class === className)?.data;
    return isMap(data) ? data : null;
  };
  return { file: found?.file ?? null, setting };
}

/**
 * Whether a project from before the falloff was a graphics setting had it
 * quadratic. It was a field of each URP Asset then, and Unity adds the setting
 * as Quadratic when any URP Asset in Assets/ was
 * (URPLightFalloffSettings.MigrateLightFalloffMode); this looks at the assets
 * the quality levels use.
 */
function hadQuadraticFalloff(reader: ProjectReader, graphics: YamlMap, levels: YamlMap[]): boolean {
  return [undefined, ...levels].some((level) => {
    try {
      const asset = urpAsset(pipelineOf(reader, graphics, level)?.objects);
      return int(asset?.m_ObsoleteLightFalloffMode ?? asset?.m_LightFalloffMode, 0) === 1;
    } catch (error) {
      if (error instanceof Unreadable) return false;
      throw error;
    }
  });
}

function readLevel(reader: ProjectReader, levels: YamlMap[], index: number | null, sceneProfile: string | null = null): QualityLevelEnvironment {
  const graphics = reader.objects("ProjectSettings/GraphicsSettings.asset")?.[0]?.fields ?? {};
  const quality = index === null ? undefined : levels[index];
  const pipeline = pipelineOf(reader, graphics, quality);
  const asset = urpAsset(pipeline?.objects);
  if (!pipeline || !asset) return { ...NO_ASSETS, pipelineAsset: pipeline?.file ?? null, environment: null };

  const { file: renderer, fields: rendererFields, feature } = readRenderer(reader, asset, pipeline.file);
  const { file: globalSettings, setting: graphicsSetting } = readGlobalSettings(reader, graphics);
  const unknownValues: string[] = [];
  // What a number means: by its place, `standard` where the file has none. A
  // newer URP can have more of them; one that is not known is told of, since
  // the analysis then goes by the standard one.
  const oneOf = <const Meaning>(name: keyof RenderingEnvironmentSettings, meanings: Readonly<Record<number, Meaning>>, value: YamlValue | undefined, standard: number): Meaning => {
    const number = int(value, standard);
    if (Object.hasOwn(meanings, number)) return meanings[number];
    unknownValues.push(`settings.${name}`);
    return meanings[standard];
  };
  const on = (name: keyof RenderingEnvironmentSettings, value: YamlValue | undefined, standard: boolean) => oneOf(name, [false, true], value, standard ? 1 : 0);
  const reflection = feature(SCRIPTS.screenSpaceReflection);
  const decal = feature(SCRIPTS.decal);
  const decalSettings = isMap(decal?.m_Settings) ? decal.m_Settings : {};
  const dbuffer = isMap(decalSettings.dBufferSettings) ? decalSettings.dBufferSettings : {};
  const falloff = graphicsSetting("URPLightFalloffSettings");
  const settings: RenderingEnvironmentSettings = {
    // URP Asset
    gpuResidentDrawer: oneOf("gpuResidentDrawer", [false, true], asset.m_GPUResidentDrawerMode, 0),
    msaa: int(asset.m_MSAA, 1) > 1,
    mainLightPerPixel: oneOf("mainLightPerPixel", { 0: false, 1: true, 2: false }, asset.m_MainLightRenderingMode, 1),
    mainLightShadows: on("mainLightShadows", asset.m_MainLightShadowsSupported, true),
    additionalLights: oneOf("additionalLights", { 0: "disabled", 1: "per-pixel", 2: "per-vertex" }, asset.m_AdditionalLightsRenderingMode, 1),
    additionalLightShadows: on("additionalLightShadows", asset.m_AdditionalLightShadowsSupported, false),
    cascadeCount: Math.min(Math.max(int(asset.m_ShadowCascadeCount, 1), 1), 4) as 1 | 2 | 3 | 4,
    softShadows: on("softShadows", asset.m_SoftShadowsSupported, false),
    softShadowQuality: oneOf("softShadowQuality", { 1: "low", 2: "medium", 3: "high" }, asset.m_SoftShadowQuality, 2),
    renderingLayers: on("renderingLayers", asset.m_SupportsLightLayers, false),
    lightCookies: on("lightCookies", asset.m_SupportsLightCookies, true),
    mixedLighting: on("mixedLighting", asset.m_MixedLightingSupported, true),
    reflectionProbeBlending: on("reflectionProbeBlending", asset.m_ReflectionProbeBlending, false),
    reflectionProbeBoxProjection: on("reflectionProbeBoxProjection", asset.m_ReflectionProbeBoxProjection, false),
    reflectionProbeAtlas: on("reflectionProbeAtlas", asset.m_ReflectionProbeAtlas, true),
    adaptiveProbeVolumes: oneOf("adaptiveProbeVolumes", [false, true], asset.m_LightProbeSystem, 0),
    probeVolumeShBands: oneOf("probeVolumeShBands", { 1: 1, 2: 2 }, asset.m_ProbeVolumeSHBands, 1),
    shEvaluation: oneOf("shEvaluation", ["auto", "per-vertex", "mixed", "per-pixel"], asset.m_ShEvalMode, 0),
    // Renderer
    renderingPath: oneOf("renderingPath", ["forward", "deferred", "forward-plus", "deferred-plus"], rendererFields.m_RenderingMode, 0),
    accurateGbufferNormals: on("accurateGbufferNormals", rendererFields.m_AccurateGbufferNormals, false),
    // Renderer Features
    ssao: feature(SCRIPTS.ssao) !== undefined,
    screenSpaceShadows: feature(SCRIPTS.screenSpaceShadows) !== undefined,
    screenSpaceReflection: reflection !== undefined,
    screenSpaceReflectionAfterOpaque: on("screenSpaceReflectionAfterOpaque", reflection?.afterOpaque, false),
    decal: decal ? oneOf("decal", ["automatic", "dbuffer", "screen-space"], decalSettings.technique, 0) : "none",
    decalSurfaceData: oneOf("decalSurfaceData", ["albedo", "albedo-normal", "albedo-normal-maos"], dbuffer.surfaceData, 2),
    decalLayers: on("decalLayers", decalSettings.decalLayers, false),
    volumetricFog: feature(SCRIPTS.volumetricFog) !== undefined,
    // Quality
    shadowmaskMode: oneOf("shadowmaskMode", ["shadowmask", "distance-shadowmask"], quality?.shadowmaskMode, 1),
    billboardsFaceCameraPosition: on("billboardsFaceCameraPosition", quality?.billboardsFaceCameraPosition, true),
    // Graphics
    exposure: on("exposure", graphicsSetting("URPExposureSettings")?.m_UseExposure, true),
    lightFalloff: falloff
      ? oneOf("lightFalloff", ["inverse-squared", "quadratic"], falloff.m_LightFalloffMode, 0)
      : hadQuadraticFalloff(reader, graphics, levels) ? "quadratic" : "inverse-squared",
    lightmapBicubicSampling: on("lightmapBicubicSampling", graphicsSetting("LightmapSamplingSettings")?.m_UseBicubicLightmapSampling, false),
    reflectionProbeRotation: on("reflectionProbeRotation", graphicsSetting("URPReflectionProbeSettings")?.useReflectionProbeRotation, true),
    // XR
    xrMobile: false,
  };
  // Unity goes on without a profile that is not there.
  const sceneObjects = sceneProfile === null ? null : reader.objects(sceneProfile);
  const profiles = [
    reader.referenced(graphicsSetting("URPDefaultVolumeProfileSettings")?.m_VolumeProfile, globalSettings ?? "", false),
    reader.referenced(asset.m_VolumeProfile, pipeline.file, false),
    sceneObjects && { file: sceneProfile!, objects: sceneObjects },
  ].filter((profile) => profile !== null);
  const volumes = volumeValues(profiles.map(({ objects }) => objects));
  return {
    pipelineAsset: pipeline.file, renderer, globalSettings, volumeProfile: profiles.at(-1)?.file ?? null,
    environment: { settings, scene: { ...DEFAULT_SCENE_ASSUMPTIONS, ...volumes.scene } }, unknownValues: [...unknownValues, ...volumes.unknown],
  };
}

/**
 * The environment of a quality level, by index (null: the editor's level).
 * `sceneProfile`: a Volume Profile of a scene, which lies over the project's.
 * Throws when a file it needs is binary or missing.
 */
export function readQualityLevel(root: string, level: number | null, unity: UnityEnvironment | null = null, sceneProfile: string | null = null): QualityLevelEnvironment & { files: string[] } {
  const reader = new ProjectReader(root, unity);
  const { levels, current } = readQualityLevels(reader);
  return { ...readLevel(reader, levels, level ?? current, sceneProfile), files: reader.files };
}

/** The profile tokens of an environment on a platform: the platform, the Player settings, then the keywords it turns on. */
export function environmentTokens(environment: RenderingEnvironment | null, platform: string, engine: Required<UnitySettings>, urp: UrpVersion): string[] {
  return [platformToken(platform), ...settingTokens(engine), ...(environment ? environmentKeywords(environment, platform, urp) : [])];
}

/** The keywords an environment turns on on a platform in that version of URP, as profile tokens. */
export function environmentKeywords(environment: RenderingEnvironment, platform: string, urp: UrpVersion): string[] {
  return passKindKeywordTokens((kind) => resolveRenderingKeywords(environment, platform, kind, urp)).sort();
}

/**
 * What decides a project's platform: `unityShader.platform` (a platform id or
 * `auto`) and the OS the editor runs on.
 */
export type PlatformChoice = { setting: string; os: NodeJS.Platform };

// A Player settings file that is not text leaves the editor's own picks; the
// other settings files are then not text either, and their notice says so.
function readPlayerSettings(reader: ProjectReader): YamlMap | undefined {
  try {
    return reader.objects("ProjectSettings/ProjectSettings.asset")?.[0]?.fields;
  } catch (error) {
    if (error instanceof Unreadable) return undefined;
    throw error;
  }
}

/**
 * What the server analyzes a project's files under: the environment of the
 * editor's quality level, on the editor's platform. A project whose files
 * cannot be read gets URP's PC template if it has the URP package, else no
 * environment. `unity`: what its running editor tells, which goes before the
 * files.
 */
export function readProjectRendering(
  root: string, packages: Parameters<typeof urpOf>[0], choice: PlatformChoice, unity: UnityEnvironment | null = null,
): ProjectRendering {
  const reader = new ProjectReader(root, unity);
  const playerSettings = readPlayerSettings(reader);
  const platform = projectPlatform(choice.setting, choice.os, playerSettings, unity?.graphicsApi);
  const player = readPlayer(playerSettings);
  let qualityLevels: string[] = [];
  let quality: number | null = null;
  const as = (source: ProjectRendering["source"], { environment, ...assets }: QualityLevelEnvironment, notice: RenderingNotice | null): ProjectRendering => ({
    qualityLevels, quality, ...assets, source, notice, platform, environment, player,
    keywords: environmentTokens(environment, platform.id, engineSettings(platform.id, player), urpOf(packages)), files: reader.files,
  });
  try {
    const { levels, current } = readQualityLevels(reader);
    qualityLevels = levels.map((level) => (typeof level.name === "string" ? level.name : ""));
    quality = current;
    const level = readLevel(reader, levels, current);
    return as(level.environment ? "project" : "none", level, null);
  } catch (error) {
    if (!(error instanceof Unreadable)) throw error;
    const urp = packages?.some((unityPackage) => unityPackage.name === URP_PACKAGE) ?? false;
    const environment = urp ? { settings: PC_TEMPLATE_SETTINGS, scene: DEFAULT_SCENE_ASSUMPTIONS } : null;
    return as(urp ? "preset" : "none", { ...NO_ASSETS, environment }, error.notice);
  }
}
