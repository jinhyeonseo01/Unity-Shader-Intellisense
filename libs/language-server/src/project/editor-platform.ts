// The platform a project's shaders are analyzed for: the graphics API the
// Unity editor draws with, because the Scene and Game views compile shaders
// for it. The editor takes the first API of its own OS's list in Player
// settings (`m_BuildTargetGraphicsAPIs` of ProjectSettings.asset); with Auto
// Graphics API on, or no list, it picks one by its version and OS. The active
// build target does not change it: only the settings of the editor's OS do.
import { UNITY_PLATFORM_IDS } from "@clerin/shader-engine/unit/unity-pass-unit";
import type { ProjectPlatform } from "../protocol";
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
 * ProjectSettings/ProjectSettings.asset, read only for `auto`.
 */
export function projectPlatform(
  setting: string,
  editorVersion: string | null,
  os: NodeJS.Platform,
  playerSettings: () => YamlMap | undefined,
): ProjectPlatform {
  if (UNITY_PLATFORM_IDS.includes(setting)) return { id: setting, source: "setting" };
  const listed = playerSettingsPlatform(playerSettings(), os);
  return listed ? { id: listed, source: "player-settings" } : { id: editorDefault(editorVersion, os), source: "editor-default" };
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

// Unity's own pick: Direct3D 12 on Windows from Unity 6.1 and Direct3D 11
// before, Metal on macOS, OpenGL Core on Linux (Vulkan is the default only on
// Android). An editor version that cannot be read is taken as a new one.
function editorDefault(editorVersion: string | null, os: NodeJS.Platform): string {
  if (os === "darwin") return "metal-macos";
  if (os === "linux") return "glcore-linux";
  const [major, minor] = (/^(\d+)\.(\d+)/.exec(editorVersion ?? "")?.slice(1) ?? []).map(Number);
  return major !== undefined && (major < 6000 || (major === 6000 && minor < 1)) ? "d3d11" : "d3d12";
}
