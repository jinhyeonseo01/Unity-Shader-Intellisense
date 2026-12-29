// Finds the Unity projects of the workspace folders and reads what the server
// needs of each: the editor version, the editor, where its packages are, and
// the rendering environment its settings give.
import fs from "node:fs";
import path from "node:path";
import type { UnityProject } from "../protocol";
import { isFile, isFolder, readText } from "./files";
import { readProjectRendering } from "./rendering-settings";
import { findUnityEditor, type Host } from "./unity-editor";
import { readPackages } from "./unity-packages";
import { pathKey } from "./path-key";

/**
 * A Unity project folder holds these three. Solution and project files are no
 * sign: Unity's IDE packages write them, so they may be missing or stale.
 */
export function isUnityProject(folder: string): boolean {
  return (
    isFile(path.join(folder, "ProjectSettings", "ProjectVersion.txt")) &&
    isFile(path.join(folder, "Packages", "manifest.json")) &&
    isFolder(path.join(folder, "Assets"))
  );
}

// The search below a folder skips what cannot hold a project and is large:
// Unity's generated folders, installed Node packages and hidden folders (.git).
const SKIPPED_FOLDERS = new Set(["Library", "Temp", "Logs", "obj", "UserSettings", "node_modules"]);
// How many folder levels below a workspace folder the search goes, so that it
// ends soon in a large repository.
const SEARCH_DEPTH = 4;

/**
 * The project of each workspace folder: the folder itself or the project it
 * is in (a folder in Assets/), else the projects below it (a repository with
 * projects in subfolders). A project two folders lead to is listed once.
 */
export function findUnityProjects(workspaceFolders: string[]): string[] {
  const projects = new Map<string, string>();
  for (const folder of workspaceFolders) {
    const enclosing = enclosingProject(path.resolve(folder));
    for (const root of enclosing ? [enclosing] : projectsBelow(path.resolve(folder), SEARCH_DEPTH)) {
      projects.set(pathKey(root), root);
    }
  }
  return [...projects.values()];
}

/** The project that the folder is, or is in. */
export function enclosingProject(folder: string): string | null {
  for (let current = folder; ; ) {
    if (isUnityProject(current)) return current;
    const parent = path.dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

function projectsBelow(folder: string, depth: number): string[] {
  if (depth === 0) return [];
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(folder, { withFileTypes: true });
  } catch {
    return [];
  }
  const projects: string[] = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory() || entry.name.startsWith(".") || SKIPPED_FOLDERS.has(entry.name)) continue;
    const child = path.join(folder, entry.name);
    if (isUnityProject(child)) projects.push(child);
    else projects.push(...projectsBelow(child, depth - 1));
  }
  return projects;
}

/** `m_EditorVersion` in ProjectSettings/ProjectVersion.txt, such as 6000.7.0f1. */
export function readEditorVersion(projectRoot: string): string | null {
  const text = readText(path.join(projectRoot, "ProjectSettings", "ProjectVersion.txt"));
  return text === null ? null : (/^m_EditorVersion:\s*(\S+)/m.exec(text)?.[1] ?? null);
}

/**
 * The user's settings for reading a project: `unityShader.editorPath` (null:
 * find the editor of the project's version) and `unityShader.platform` (a
 * platform id, or `auto` for the editor's).
 */
export type ProjectOptions = {
  editorPath: string | null;
  platform: string;
  unifiedRayTracingBackend?: UnityProject["unifiedRayTracingBackend"];
  indexEnabled?: boolean;
  autoInclude?: boolean;
  csharp?: boolean;
  formatGenerated?: boolean;
  /** `unityShader.standalone.unityVersion`: whose packages a folder outside a project uses. */
  unityVersion?: string;
  /** `unityShader.onlyUnityFiles`: whether the .hlsl files that are not Unity's are left to other extensions. */
  onlyUnityFiles?: boolean;
};

export function readUnityProject(root: string, options: ProjectOptions, host: Host): UnityProject {
  const editorVersion = readEditorVersion(root);
  const editorPath = findUnityEditor(editorVersion, options.editorPath, host);
  const packages = readPackages(root, editorPath, host.platform);
  const rendering = readProjectRendering(root, packages, { setting: options.platform, os: host.platform });
  return { root, editorVersion, editorPath, packages, rendering,
    ...(options.unifiedRayTracingBackend === "hardware" ? { unifiedRayTracingBackend: "hardware" } : {}),
    ...(options.indexEnabled === false ? { indexEnabled: false } : {}),
    ...(options.autoInclude === false ? { autoInclude: false } : {}),
    ...(options.csharp === false ? { csharp: false } : {}),
    ...(options.formatGenerated === false ? { formatGenerated: false } : {}) };
}
