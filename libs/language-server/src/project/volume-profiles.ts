// What Volume Profiles say of the effects that turn on keywords of object
// shaders. Each profile lies over those before it, as Unity's VolumeManager
// has it: the project's default one, that of the quality level's URP Asset,
// then those of the scene. Of the other effects of URP, Surface Cache GI has a
// keyword that the rules leave out (check-urp-keywords.mjs), and the rest have
// keywords in the shaders of post-processing only.
import fs from "node:fs/promises";
import path from "node:path";
import { DEFAULT_SCENE_ASSUMPTIONS, type SceneAssumptions } from "@clerin/shader-engine/profile/rendering-environment";
import { isMap, type UnityObject, type YamlValue } from "./unity-yaml";

// The GUIDs of the scripts (their .cs.meta files), which stay from version to version.
const PROFILE = "d7fd9488000d3734a9e00ee676215985"; // com.unity.render-pipelines.core/Runtime/Volume/VolumeProfile.cs
const OCCLUSION = "5182da28fcdc1ac41a47126f0d404cf8"; // com.unity.render-pipelines.universal/Runtime/Overrides/ScreenSpaceAmbientOcclusionVolumeOverride.cs
const REFLECTION = "2274cd80d4e22254d98d0282578183e0"; // .../ScreenSpaceReflectionRendererFeature/ScreenSpaceReflectionVolumeSettings.cs
const FOG = "d36880d8ecb6d4cf1bcf8af388612970"; // .../Runtime/RendererFeatures/Fog/FogVolumeComponent.cs

const scriptOf = ({ fields }: UnityObject) => (isMap(fields.m_Script) ? fields.m_Script.guid : undefined);

/** `unknown`: the values, by key, that have a meaning that is not known, and the ones before them instead. */
export type VolumeValues = { scene: Pick<SceneAssumptions, "ssao" | "screenSpaceReflection" | "fogVolume">; unknown: string[] };

/** What these profiles, the later over the earlier, come to. */
export function volumeValues(profiles: readonly UnityObject[][]): VolumeValues {
  // A parameter that a profile overrides, from the last one that does.
  const parameter = (script: string, name: string): YamlValue | undefined => profiles.reduce<YamlValue | undefined>((before, objects) => {
    const listed = objects.find((object) => scriptOf(object) === PROFILE)?.fields.components;
    const component = objects.find((object) => scriptOf(object) === script && Array.isArray(listed)
      && listed.some((item) => isMap(item) && item.fileID === object.fileId))?.fields;
    const own = component?.active === "0" ? undefined : component?.[name];
    return isMap(own) && own.m_OverrideState === "1" ? own.m_Value : before;
  }, undefined);
  // ScreenSpaceAmbientOcclusionVolumeOverride.IsActive.
  const occludes = ["m_Intensity", "m_Radius", "m_FalloffDistance"].every((name) => {
    const value = parameter(OCCLUSION, name);
    return value === undefined || Number(value) > 0;
  });
  const mode = parameter(REFLECTION, "mode");
  const reflection = mode === undefined ? DEFAULT_SCENE_ASSUMPTIONS.screenSpaceReflection : (["none", "opaque", "opaque-and-transparent"] as const)[Number(mode)];
  return {
    scene: {
      ssao: !occludes ? "none" : parameter(OCCLUSION, "m_AfterOpaque") === "1" ? "after-opaque" : "before-opaque",
      screenSpaceReflection: reflection ?? DEFAULT_SCENE_ASSUMPTIONS.screenSpaceReflection,
      // VolumetricFogGlobalsPass: the volumetric kind goes before the other. A profile with neither has no fog.
      fogVolume: parameter(FOG, "volumetricFogEnabled") === "1" ? "volumetric" : parameter(FOG, "analyticFogEnabled") === "1" ? "analytic" : "none",
    },
    unknown: reflection === undefined ? ["scene.screenSpaceReflection"] : [],
  };
}

// Larger files are terrains and baked data.
const LARGEST_PROFILE = 1024 * 1024;
const READ_AT_ONCE = 32;

/** The Volume Profiles in the project's Assets folder, as file ids. */
export async function volumeProfileFiles(root: string): Promise<string[]> {
  const files = (await fs.readdir(path.join(root, "Assets"), { recursive: true }).catch(() => []))
    .map((file) => `Assets/${file.split(path.sep).join("/")}`)
    // Unity skips hidden folders and those whose name ends in "~".
    .filter((file) => /\.asset$/i.test(file) && !/\/\.|~\//.test(file)).sort();
  const isProfile = async (file: string) => {
    try {
      const at = path.join(root, file);
      return (await fs.stat(at)).size <= LARGEST_PROFILE && (await fs.readFile(at, "utf8")).includes(PROFILE);
    } catch {
      return false;
    }
  };
  const found: string[] = [];
  for (let at = 0; at < files.length; at += READ_AT_ONCE) {
    const part = files.slice(at, at + READ_AT_ONCE);
    const profiles = await Promise.all(part.map(isProfile));
    found.push(...part.filter((_, index) => profiles[index]));
  }
  return found;
}
