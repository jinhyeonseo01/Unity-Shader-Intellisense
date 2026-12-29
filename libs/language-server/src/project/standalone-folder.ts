// A workspace folder with shaders and no Unity project, read as a project of
// its own: the packages are those of an installed editor, and the presets of
// URP's templates take the place of the quality levels. Nothing of it is
// indexed, since a folder can be any repository: names come from the open
// files and what they include.
import path from "node:path";
import { DEFAULT_SCENE_ASSUMPTIONS, MOBILE_TEMPLATE_SETTINGS, PC_TEMPLATE_SETTINGS, type RenderingEnvironmentSettings } from "@clerin/shader-engine/profile/rendering-environment";
import type { ProjectRendering, UnityProject } from "../protocol";
import { projectPlatform } from "./editor-platform";
import { isRecord, readJson } from "./files";
import { pathKey } from "./path-key";
import { engineSettings, readPlayer } from "./player-settings";
import { environmentTokens, NO_ASSETS, urpOf, type QualityLevelEnvironment } from "./rendering-settings";
import { installedEditors, type Host } from "./unity-editor";
import { readBuiltInPackages } from "./unity-packages";
import type { ProjectOptions } from "./unity-project";

// By the names URP's templates give their quality levels.
const PRESETS: Record<string, RenderingEnvironmentSettings | null> = { "PC": PC_TEMPLATE_SETTINGS, "Mobile": MOBILE_TEMPLATE_SETTINGS, "Built-in": null };

const holds = (folder: string, other: string) => {
  const relative = path.relative(folder, other);
  return !path.isAbsolute(relative) && relative.split(path.sep)[0] !== "..";
};

/**
 * The workspace folders that belong to no project: one that is in a project
 * or its packages, or has a project in it, is read with that project. Of
 * folders in each other only the outer one is taken.
 */
export function standaloneFolders(workspaceFolders: string[], projects: readonly UnityProject[]): string[] {
  const owned = projects.flatMap(({ root, packages }) => [root, ...(packages ?? []).flatMap((unityPackage) => unityPackage.path ?? [])]);
  const folders = new Map(workspaceFolders.map((folder) => path.resolve(folder))
    .filter((folder) => !owned.some((other) => holds(other, folder)) && !projects.some(({ root }) => holds(folder, root)))
    .map((folder) => [pathKey(folder), folder]));
  return [...folders.values()].filter((folder) => ![...folders.values()].some((other) => other !== folder && holds(other, folder)));
}

export function readStandaloneFolder(root: string, options: ProjectOptions, host: Host): UnityProject {
  const { unityVersion = "auto" } = options;
  const editors = installedEditors(options.editorPath, host);
  const editor = unityVersion === "none" ? undefined : unityVersion === "auto" ? editors[0] : editors.find(({ version }) => version === unityVersion);
  const name = packageName(root);
  // A copy of one of Unity's packages is used instead of the editor's, as in a project.
  const packages = editor ? readBuiltInPackages(editor.path, host.platform).filter((unityPackage) => unityPackage.name !== name) : null;
  return {
    root,
    editorVersion: editor?.version ?? (/^\d/.test(unityVersion) ? unityVersion : null),
    editorPath: editor?.path ?? null,
    packages,
    rendering: presetRendering(options.platform, host.platform, packages),
    standalone: { unityVersion, installed: editors.flatMap(({ version }) => version ?? []), fileRoot: name ? `Packages/${name}` : "Assets",
      ...(options.onlyUnityFiles ? { onlyUnityFiles: true } : {}) },
    ...(options.unifiedRayTracingBackend === "hardware" ? { unifiedRayTracingBackend: "hardware" } : {}),
    indexEnabled: false,
    csharp: false,
    ...(options.formatGenerated === false ? { formatGenerated: false } : {}),
  };
}

/** The name of the Unity package the folder is, whose files include each other by it. */
export function packageName(folder: string): string | null {
  const manifest = readJson(path.join(folder, "package.json"));
  // Other package.json files have names of other forms, most without a dot.
  return isRecord(manifest) && typeof manifest.name === "string" && /^[a-z0-9_-]+(?:\.[a-z0-9_-]+)+$/.test(manifest.name) ? manifest.name : null;
}

export function presetLevel(name: string): QualityLevelEnvironment | null {
  if (!Object.hasOwn(PRESETS, name)) return null;
  const settings = PRESETS[name];
  return { ...NO_ASSETS, environment: settings && { settings, scene: DEFAULT_SCENE_ASSUMPTIONS } };
}

function presetRendering(platformSetting: string, os: NodeJS.Platform, packages: UnityProject["packages"]): ProjectRendering {
  const platform = projectPlatform(platformSetting, os, undefined);
  const qualityLevels = Object.keys(PRESETS);
  const { environment } = presetLevel(qualityLevels[0])!;
  const player = readPlayer(undefined);
  return { qualityLevels, quality: 0, ...NO_ASSETS, source: "preset", notice: null, platform, environment,
    player, keywords: environmentTokens(environment, platform.id, engineSettings(platform.id, player), urpOf(packages)), files: [] };
}
