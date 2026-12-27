// The Player settings that change what Unity defines for a shader, and not its
// keywords: the color space, the precision model, and the lightmap and normal
// map encodings, which each build target has its own of.
import { UNITY_SETTING_DEFAULTS, type UnitySettings } from "@clerin/shader-engine/unit/unity-pass-unit";
import type { PlayerSettings } from "../protocol";
import { isMap, type YamlMap } from "./unity-yaml";

// The values of Player settings by their number in Unity: ColorSpace,
// ShaderPrecisionModel, LightmapEncodingQuality and NormalMapEncoding.
const COLOR_SPACES = ["gamma", "linear"] as const;
const PRECISION_MODELS = ["platformDefault", "unified"] as const;
const LIGHTMAP_ENCODINGS = ["low", "normal", "high"] as const;
const NORMAL_MAP_ENCODINGS = ["xyz", "dxt5nm"] as const;

// The build target of the engine's platforms in Player settings, and how Unity
// 6000.7 encodes its lightmaps with no entry there. The others are Standalone.
const BUILD_TARGETS: readonly { platforms: RegExp; target: string; encoding: (typeof LIGHTMAP_ENCODINGS)[number] }[] = [
  { platforms: /-android$|-quest$/, target: "Android", encoding: "normal" },
  { platforms: /-ios$/, target: "iOS", encoding: "low" },
  { platforms: /-tvos$/, target: "tvOS", encoding: "low" },
  { platforms: /-visionos$/, target: "VisionOS", encoding: "low" },
  { platforms: /-embedded-linux$/, target: "EmbeddedLinux", encoding: "low" },
  { platforms: /-qnx$/, target: "QNX", encoding: "low" },
  { platforms: /-web$/, target: "WebGL", encoding: "high" },
  { platforms: /-uwp$/, target: "WindowsStoreApps", encoding: "high" },
  { platforms: /^switch$/, target: "Switch", encoding: "normal" },
  { platforms: /^switch2$/, target: "Switch2", encoding: "high" },
  { platforms: /^ps4$/, target: "PS4", encoding: "high" },
  { platforms: /^ps5$/, target: "PS5", encoding: "high" },
  { platforms: /-xboxone$/, target: "GameCoreXboxOne", encoding: "high" },
  { platforms: /-xboxseries$/, target: "GameCoreScarlett", encoding: "high" },
];

/** `playerSettings`: the fields of ProjectSettings/ProjectSettings.asset. Without them, the engine's own values. */
export function readPlayer(playerSettings: YamlMap | undefined): PlayerSettings {
  const byTarget = <Value extends string>(list: unknown, field: string, values: readonly Value[]): Record<string, Value> =>
    Object.fromEntries((Array.isArray(list) ? list : []).filter(isMap).flatMap((entry) => {
      const value = values[Number(entry[field])];
      return typeof entry.m_BuildTarget === "string" && value ? [[entry.m_BuildTarget, value]] : [];
    }));
  return {
    colorSpace: COLOR_SPACES[Number(playerSettings?.m_ActiveColorSpace)] ?? UNITY_SETTING_DEFAULTS.colorSpace,
    shaderPrecision: PRECISION_MODELS[Number(playerSettings?.shaderPrecisionModel)] ?? UNITY_SETTING_DEFAULTS.shaderPrecision,
    lightmapEncodings: byTarget(playerSettings?.m_BuildTargetGroupLightmapEncodingQuality, "m_EncodingQuality", LIGHTMAP_ENCODINGS),
    normalMapEncodings: byTarget(playerSettings?.m_BuildTargetNormalMapEncoding, "m_Encoding", NORMAL_MAP_ENCODINGS),
  };
}

/** The Player settings of a platform: the encodings are those of its build target, else as Unity does. */
export function engineSettings(platform: string, { colorSpace, shaderPrecision, lightmapEncodings, normalMapEncodings }: PlayerSettings): Required<UnitySettings> {
  const { target, encoding } = BUILD_TARGETS.find(({ platforms }) => platforms.test(platform)) ?? { target: "Standalone", encoding: "high" as const };
  return {
    colorSpace, shaderPrecision,
    lightmapEncoding: lightmapEncodings[target] ?? encoding,
    // This list has the older name of the iOS target.
    normalMapEncoding: normalMapEncodings[target === "iOS" ? "iPhone" : target] ?? UNITY_SETTING_DEFAULTS.normalMapEncoding,
  };
}
