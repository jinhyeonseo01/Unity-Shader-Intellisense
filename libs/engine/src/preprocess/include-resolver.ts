// Deterministic include resolution (no scoring heuristics). File ids are
// Unity's logical paths, the strings `#include` takes, so a `Packages/...` or
// `Assets/...` literal is its own file id:
//   Packages/<package name>/<path>  a package file
//   Assets/<path>                   a project file (the IDE workspace)
//   <BUILTIN>/<path>                the editor's built-in CGIncludes
// Relative paths resolve against the including file's folder, inside its
// root (fileIdRoot).

import type { ProjectHost } from "../project/project-host";

export const PACKAGES_PREFIX = "Packages/";

// Unity resolves `Assets/...` from the project folder, like `Packages/...`. The project's
// own files are the IDE workspace.
export const PROJECT_ASSETS_PREFIX = "Assets/";

// The editor's built-in CGIncludes (UnityCG.cginc, SpeedTreeWind.cginc, ...).
// Unity searches them for includes not found elsewhere, by name alone, so they
// have no logical path; the engine gives them this root. The preprocessor
// expands them like package files: units that include them need their macros
// and types. The index analyzes them like package
// files, mostly inside the analysis hosts of unit/builtin-hosts.ts (a .cginc
// alone gets the CGPROGRAM prologue), and they have entry pages under
// /builtin/.
export const BUILTIN_INCLUDE_ROOT = "<BUILTIN>";

// Repo folder of each package file id root, as synced by tools/sync-unity-packages.mjs.
export const PACKAGE_SOURCE_DIRS: Record<string, string> = {
  "Packages/com.unity.render-pipelines.universal-config": "Packages/com.unity.render-pipelines.universal-config",
  "Packages/com.unity.render-pipelines.universal": "Packages/com.unity.render-pipelines.universal",
  "Packages/com.unity.render-pipelines.core": "Packages/com.unity.render-pipelines.core",
  [BUILTIN_INCLUDE_ROOT]: "Packages/unity-builtin-cgincludes",
};

/** Whether a file id is a package or built-in file, not a project file. */
export const isPackageFileId = (fileId: string): boolean =>
  fileId.startsWith(PACKAGES_PREFIX) || fileId.startsWith(`${BUILTIN_INCLUDE_ROOT}/`);

/** Root of a file or folder id, which its relative includes stay inside: `Packages/<name>`, else the first segment (`Assets`, `<BUILTIN>`). */
export function fileIdRoot(id: string): string {
  const [first = "", second] = id.split("/");
  return first === "Packages" && second ? `Packages/${second}` : first;
}

/** One of Unity's files of what is only kept for old shaders (`RealtimeLights.deprecated.hlsl`). */
export const isDeprecatedFile = (id: string): boolean => id.includes(".deprecated.");

export function normalizePath(value: string): string {
  const parts: string[] = [];
  for (const part of value.replace(/\\/g, "/").split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (parts.length > 0 && parts[parts.length - 1] !== "..") parts.pop();
      else parts.push("..");
      continue;
    }
    parts.push(part);
  }
  return parts.join("/");
}

export function dirnameOf(fileId: string): string {
  const index = fileId.lastIndexOf("/");
  return index >= 0 ? fileId.slice(0, index) : "";
}

// Console graphics API headers ship in licensed platform packages
// (`UnityPlatforms/<platform>/...`), not in the public sources. Core's
// Common.hlsl includes one per console; without it TEXTURE2D, CBUFFER_START
// and the rest are undefined. The analyzer reads Core's D3D11.hlsl in its
// place: Core's own console header API/Switch.hlsl says it began as "a
// straight copy from D3D11.hlsl", and GameCore also defines SHADER_API_D3D11
// (docs/reviews/unity-injected-defines-2026-12-01.md).
export const PLATFORM_API_HEADER_STAND_INS: Readonly<Record<string, string>> = {
  "UnityPlatforms/GameCore/ShaderLibrary/API/GameCore.hlsl": "Packages/com.unity.render-pipelines.core/ShaderLibrary/API/D3D11.hlsl",
  "UnityPlatforms/PS4/ShaderLibrary/API/PSSL.hlsl": "Packages/com.unity.render-pipelines.core/ShaderLibrary/API/D3D11.hlsl",
  "UnityPlatforms/PS5/ShaderLibrary/API/PSSL.hlsl": "Packages/com.unity.render-pipelines.core/ShaderLibrary/API/D3D11.hlsl",
};

/**
 * An `#include` or `#include_with_pragmas` line, read without preprocessing
 * (the static include graph of the index and of workspace files):
 * [1] directive, [2] quote or `<`, [3] literal.
 */
export const INCLUDE_LINE_RE = /^\s*#\s*(include_with_pragmas|include)\s*([<"])([^">]+)[">]/;

export function createIncludeResolver(params: {
  exists: ProjectHost["exists"];
  extraRoots?: string[]; // searched for includes not found elsewhere (default: the built-in CGIncludes)
  standIns?: Readonly<Record<string, string>>; // default: PLATFORM_API_HEADER_STAND_INS
}) {
  const extraRoots = params.extraRoots ?? [BUILTIN_INCLUDE_ROOT];
  const standIns = params.standIns ?? PLATFORM_API_HEADER_STAND_INS;
  return function resolveInclude(literal: string, fromFileId: string): string | null {
    const lit = normalizePath(literal.trim());
    if (lit.startsWith(PACKAGES_PREFIX)) return params.exists(lit) ? lit : null;
    if (lit.startsWith(PROJECT_ASSETS_PREFIX) && params.exists(lit)) return lit;
    const fromDir = dirnameOf(fromFileId);
    if (fromDir) {
      const candidate = normalizePath(`${fromDir}/${lit}`);
      if (candidate.startsWith(`${fileIdRoot(fromFileId)}/`) && params.exists(candidate)) return candidate;
    }
    for (const root of extraRoots) {
      const candidate = `${root}/${lit}`;
      if (params.exists(candidate)) return candidate;
    }
    const standIn = standIns[lit];
    return standIn && params.exists(standIn) ? standIn : null;
  };
}
