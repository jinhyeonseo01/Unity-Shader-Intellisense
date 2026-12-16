// Where the Unity editor of a project's version is installed. The server needs
// it for what only the editor holds, such as its copies of the built-in
// packages, used before Unity has filled a project's Library/PackageCache.
import path from "node:path";
import { isFolder, readJson } from "./files";

/** What the editor search depends on besides the files, so tests can stand in for another machine. */
export type Host = { platform: NodeJS.Platform; env: NodeJS.ProcessEnv; home: string };

/** The editor's Resources folder inside an install folder. The macOS layout is the app bundle's. */
function editorResourcesFolder(editor: string, platform: NodeJS.Platform): string {
  return platform === "darwin"
    ? path.join(editor, "Unity.app", "Contents", "Resources")
    : path.join(editor, "Editor", "Data", "Resources");
}

/** The editor's built-in CGIncludes (UnityCG.cginc ...), which Unity searches for includes it finds nowhere else. */
export function builtInIncludesFolder(editor: string, platform: NodeJS.Platform): string {
  return path.join(editorResourcesFolder(editor, platform), "CGIncludes");
}

/** The editor's copies of its built-in packages, one folder per package name. */
export function builtInPackagesFolder(editor: string, platform: NodeJS.Platform): string {
  return path.join(editorResourcesFolder(editor, platform), "PackageManager", "BuiltInPackages");
}

// Unity Hub is an Electron app: its settings are in Electron's per-user folder.
function hubSettingsFolder({ platform, env, home }: Host): string {
  if (platform === "win32") return path.join(env.APPDATA ?? path.join(home, "AppData", "Roaming"), "UnityHub");
  if (platform === "darwin") return path.join(home, "Library", "Application Support", "UnityHub");
  return path.join(env.XDG_CONFIG_HOME ?? path.join(home, ".config"), "UnityHub");
}

/**
 * The folders Unity Hub installs editors into, each holding one folder per
 * version: Hub's default, then the one chosen in Hub's settings, which Hub
 * keeps as a JSON string in secondaryInstallPath.json.
 */
export function hubInstallFolders(host: Host): string[] {
  const folders = [
    host.platform === "win32"
      ? path.join(host.env.ProgramFiles ?? "C:\\Program Files", "Unity", "Hub", "Editor")
      : host.platform === "darwin"
        ? "/Applications/Unity/Hub/Editor"
        : path.join(host.home, "Unity", "Hub", "Editor"),
  ];
  const chosen = readJson(path.join(hubSettingsFolder(host), "secondaryInstallPath.json"));
  if (typeof chosen === "string" && chosen !== "") folders.push(chosen);
  return folders;
}

/**
 * The install folder of the editor a project uses: the folder the user set
 * (unityShader.editorPath), else the project's version in a Hub install folder.
 * A folder counts only if it holds an editor's Resources folder.
 */
export function findUnityEditor(version: string | null, editorPathSetting: string | null, host: Host): string | null {
  const candidates = [
    ...(editorPathSetting ? [editorPathSetting] : []),
    ...(version ? hubInstallFolders(host).map((folder) => path.join(folder, version)) : []),
  ];
  return candidates.find((editor) => isFolder(editorResourcesFolder(editor, host.platform))) ?? null;
}
