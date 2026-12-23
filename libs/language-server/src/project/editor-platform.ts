// The platform a project's shaders are analyzed for: the graphics API the
// Unity editor draws with, because the Scene and Game views compile shaders
// for it. The editor takes the first API of its own OS's list in Player
// settings (`m_BuildTargetGraphicsAPIs` of ProjectSettings.asset); with Auto
// Graphics API on, or no list, it picks one for its OS. The active build
// target does not change it: only the settings of the editor's OS do.
import { UNITY_PLATFORM_IDS } from "@clerin/shader-engine/unit/unity-pass-unit";
import type { LightmapEncoding, ProjectPlatform } from "../protocol";
import { isMap, type YamlMap } from "./unity-yaml";

// The Player settings list of each OS, and the APIs its editor can draw with
// (UnityEngine.Rendering.GraphicsDeviceType) as the engine's platforms.
const EDITOR_APIS: Partial<Record<NodeJS.Platform, { list: string; platforms: Readonly<Record<number, string>> }>> = {
  win32: { list: "WindowsStandaloneSupport", platforms: { 2: "d3d11", 11: "gles3-windows", 17: "glcore-windows", 18: "d3d12", 21: "vulkan-windows" } },
  darwin: { list: "MacStandaloneSupport", platforms: { 16: "metal-macos" } },
  linux: { list: "LinuxStandaloneSupport", platforms: { 17: "glcore-linux", 21: "vulkan-linux" } },
};

/**
 * The platform shaders are analyzed for. `setting`: `unityShader.platform`,
 * a platform id or `auto`. `playerSettings`: the fields of
 * ProjectSettings/ProjectSettings.asset, which only `auto` looks at.
 * `graphicsApi`: the API the editor draws with now, by its number.
 */
export function projectPlatform(
  setting: string,
  os: NodeJS.Platform,
  playerSettings: YamlMap | undefined,
  graphicsApi?: number,
): ProjectPlatform {
  if (UNITY_PLATFORM_IDS.includes(setting)) return { id: setting, source: "setting" };
  const drawnWith = graphicsApi === undefined ? undefined : EDITOR_APIS[os]?.platforms[graphicsApi];
  if (drawnWith) return { id: drawnWith, source: "unity" };
  const listed = playerSettingsPlatform(playerSettings, os);
  return listed ? { id: listed, source: "player-settings" } : { id: editorDefault(os), source: "editor-default" };
}

// The first API of the OS's list the engine has a platform for; null with
// Auto Graphics API on, with no list, or with none of its APIs known.
function playerSettingsPlatform(playerSettings: YamlMap | undefined, os: NodeJS.Platform): string | null {
  const editor = EDITOR_APIS[os];
  const lists = playerSettings?.m_BuildTargetGraphicsAPIs;
  const entry = editor && Array.isArray(lists) ? lists.filter(isMap).find((item) => item.m_BuildTarget === editor.list) : undefined;
  if (!editor || !entry || entry.m_Automatic !== "0" || typeof entry.m_APIs !== "string") return null;
  // 32-bit little-endian integers in hex; newer editors end the list with a type letter.
  const words = /^(?:[0-9a-f]{8})*/i.exec(entry.m_APIs)?.[0].match(/.{8}/g) ?? [];
  const apis = words.map((word) => Number.parseInt(word.match(/../g)!.reverse().join(""), 16));
  return apis.map((api) => editor.platforms[api]).find((platform) => platform !== undefined) ?? null;
}

// LightmapEncodingQuality of the Unity editor, by its number.
const LIGHTMAP_ENCODINGS: readonly LightmapEncoding[] = ["low", "normal", "high"];

// The build target of the engine's platforms in Player settings, and how Unity
// 6000.7 encodes its lightmaps with no entry there. The others are Standalone.
const LIGHTMAP_TARGETS: readonly { platforms: RegExp; target: string; encoding: LightmapEncoding }[] = [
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

/** The lightmap encodings Player settings list, by build target. */
export function lightmapEncodings(playerSettings: YamlMap | undefined): Record<string, LightmapEncoding> {
  const list = playerSettings?.m_BuildTargetGroupLightmapEncodingQuality;
  return Object.fromEntries((Array.isArray(list) ? list : []).filter(isMap).flatMap(({ m_BuildTarget: target, m_EncodingQuality: quality }) => {
    const encoding = LIGHTMAP_ENCODINGS[Number(quality)];
    return typeof target === "string" && encoding ? [[target, encoding]] : [];
  }));
}

/** How lightmaps are encoded for a platform: as `listed` for its build target, else as Unity does. */
export function lightmapEncoding(platform: string, listed: Readonly<Record<string, LightmapEncoding>>): LightmapEncoding {
  const { target, encoding } = LIGHTMAP_TARGETS.find(({ platforms }) => platforms.test(platform)) ?? { target: "Standalone", encoding: "high" as const };
  return listed[target] ?? encoding;
}

// Unity's own pick: Direct3D 12 on Windows (from Unity 6.1; the extension
// supports Unity 6000.7 and later), Metal on macOS, OpenGL Core on Linux
// (Vulkan is the default only on Android).
function editorDefault(os: NodeJS.Platform): string {
  if (os === "darwin") return "metal-macos";
  if (os === "linux") return "glcore-linux";
  return "d3d12";
}
