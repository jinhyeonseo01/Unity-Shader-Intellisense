// Shader files that no folder of the workspace leads to, such as one opened by
// itself: each is analyzed with the Unity project it is in, or else as in a
// folder outside of projects. Nothing of them is indexed, since only the open
// file is known to matter. Also tells whether a file is Unity's at all, for
// editors where another extension has the other HLSL files.
import path from "node:path";
import type { UnityProject } from "../protocol";
import { isFile, isRecord, readJson } from "./files";
import { packageName, readStandaloneFolder } from "./standalone-folder";
import type { Host } from "./unity-editor";
import { enclosingProject, readUnityProject, type ProjectOptions } from "./unity-project";

/** `options`: the settings outside of every folder of the workspace. */
export type UnopenedFiles = { options: ProjectOptions; host: Host };

/** The folders a file is in, the inner ones first. */
function foldersOf(filePath: string): string[] {
  const folders = [path.dirname(filePath)];
  for (let parent = path.dirname(folders[0]); parent !== folders.at(-1); parent = path.dirname(parent)) folders.push(parent);
  return folders;
}

export const projectOf = (filePath: string): string | null => enclosingProject(path.dirname(filePath));

/**
 * The folder that takes the place of the project for a file in none: the Unity
 * package it is in, whose files include each other by its name, or else the
 * whole drive, so that includes of the folders above the file are found.
 */
export function looseFolderOf(filePath: string): string {
  const folders = foldersOf(filePath);
  return folders.find((folder) => packageName(folder) !== null) ?? folders.at(-1)!;
}

export const readUnopenedProject = (root: string, { options, host }: UnopenedFiles): UnityProject =>
  ({ ...readUnityProject(root, { ...options, indexEnabled: false, csharp: false }, host), unopened: true });

export const readLooseFolder = (root: string, { options, host }: UnopenedFiles): UnityProject =>
  ({ ...readStandaloneFolder(root, options, host), unopened: true });

// The other extensions of shader sources are Unity's alone.
const SHARED_EXTENSION = /\.hlsli?$/i;
const UNITY_INCLUDE = /^[ \t]*#[ \t]*include(?:_with_pragmas)?[ \t]*["<](?:Packages\/|[^"<>\r\n]*\.cginc[">])/m;

/**
 * Whether a file in no Unity project was written for Unity: by its extension,
 * the .meta file Unity puts beside each asset, the Unity package it is in, or
 * an include of Unity's files.
 */
export function isUnityFile(filePath: string, text: string): boolean {
  return !SHARED_EXTENSION.test(filePath) || UNITY_INCLUDE.test(text) || isFile(`${filePath}.meta`) ||
    foldersOf(filePath).some((folder) => {
      const manifest = readJson(path.join(folder, "package.json"));
      return isRecord(manifest) && typeof manifest.unity === "string";
    });
}
