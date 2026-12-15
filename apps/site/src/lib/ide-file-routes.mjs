// Package source pages live at clean paths:
//   Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl -> /urp/ShaderLibrary/Lighting.hlsl/
//   Packages/com.unity.render-pipelines.universal/ShaderLibrary              -> /urp/ShaderLibrary/ (folder list)
// Old /ide/files/<scope>/... pages are dropped (no 301: they were never in search results).
// /ide/files/ itself stays the list of every file page.

import { fileIdRoot } from "@clerin/shader-engine/preprocess/include-resolver";

export const IDE_FILE_INDEX_ROUTE_PATH = "/ide/files/";

// File id root (fileIdRoot) -> first path segment (the editor's built-in CGIncludes too).
export const PACKAGE_ROUTE_SEGMENTS = {
  "Packages/com.unity.render-pipelines.universal": "urp",
  "Packages/com.unity.render-pipelines.core": "core",
  "Packages/com.unity.render-pipelines.universal-config": "urp-config",
  "<BUILTIN>": "builtin",
};
const SCOPE_OF_SEGMENT = new Map(Object.entries(PACKAGE_ROUTE_SEGMENTS).map(([scope, segment]) => [segment, scope]));
// Source files end with a shader extension; folder names never contain a dot.
const SOURCE_FILE_NAME_RE = /\.(?:shader|hlsl|compute|cginc)$/i;

// `{ scope, segments }` of an id inside a package root (the root itself has no segments), else null.
function splitId(id) {
  const normalized = String(id || "").trim().replace(/\\/g, "/");
  const scope = fileIdRoot(normalized);
  if (!PACKAGE_ROUTE_SEGMENTS[scope]) return null;
  return { scope, segments: normalized.slice(scope.length + 1).split("/").filter(Boolean) };
}

function splitFileId(fileId) {
  const parts = splitId(fileId);
  return parts && parts.segments.length > 0 ? parts : null;
}

const encodeRouteSegment = (segment) => encodeURIComponent(segment);

function packagePath(scope, segments) {
  return `/${[PACKAGE_ROUTE_SEGMENTS[scope], ...segments.map(encodeRouteSegment)].join("/")}/`;
}

export function hasIdeFileRoute(fileId) {
  return splitFileId(fileId) !== null;
}

export function toIdeFileRoutePath(fileId) {
  const parts = splitFileId(fileId);
  return parts ? packagePath(parts.scope, parts.segments) : IDE_FILE_INDEX_ROUTE_PATH;
}

/** Folder list path of `<package root>/a/b` (a folder id, without a file name). */
export function toIdeFolderRoutePath(folderId) {
  const parts = splitId(folderId);
  return parts ? packagePath(parts.scope, parts.segments) : IDE_FILE_INDEX_ROUTE_PATH;
}

/** Package root and folders that contain `fileId`, outermost first: [{ folderId, name, routePath }]. */
export function folderTrailOf(fileId) {
  const parts = splitFileId(fileId);
  if (!parts) return [];
  const trail = [{ folderId: parts.scope, name: parts.scope, routePath: packagePath(parts.scope, []) }];
  for (let i = 1; i < parts.segments.length; i += 1) {
    const segments = parts.segments.slice(0, i);
    trail.push({ folderId: `${parts.scope}/${segments.join("/")}`, name: segments[i - 1], routePath: packagePath(parts.scope, segments) });
  }
  return trail;
}

/** `{ scope, segments, isFile }` for a package source path, else null. */
export function parsePackageRoutePath(pathname) {
  const normalized = String(pathname || "").trim().replace(/\\/g, "/");
  const segments = normalized.split("/").filter(Boolean);
  const scope = SCOPE_OF_SEGMENT.get(segments[0]);
  if (!scope) return null;
  let decoded;
  try {
    decoded = segments.slice(1).map((s) => decodeURIComponent(s));
  } catch {
    return null;
  }
  return { scope, segments: decoded, isFile: decoded.length > 0 && SOURCE_FILE_NAME_RE.test(decoded.at(-1)) };
}

export function isIdeFileRoutePath(pathname) {
  return parsePackageRoutePath(pathname)?.isFile === true;
}

export function isIdeFolderRoutePath(pathname) {
  return parsePackageRoutePath(pathname)?.isFile === false;
}

// Symbol entry pages: one page per symbol name.
export const IDE_SYMBOL_ROUTE_PREFIX = "/symbol/";
export const IDE_SYMBOL_INDEX_ROUTE_PATH = "/symbols/";

export function toIdeSymbolRoutePath(name) {
  return `${IDE_SYMBOL_ROUTE_PREFIX}${encodeURIComponent(String(name || "").trim())}/`;
}

export function isIdeSymbolRoutePath(pathname) {
  const normalized = String(pathname || "").trim().replace(/\\/g, "/");
  return normalized.startsWith(IDE_SYMBOL_ROUTE_PREFIX) && normalized.length > IDE_SYMBOL_ROUTE_PREFIX.length;
}
