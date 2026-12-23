import { comparePackageOrder } from "@clerin/shader-engine/index/package-order";
import { fileIdRoot } from "@clerin/shader-engine/preprocess/include-resolver";
import fs from "node:fs";
import { folderTrailOf, hasIdeFileRoute, toIdeFileRoutePath, toIdeFolderRoutePath } from "./ide-file-routes.mjs";
import { resolveViewerPageContext } from "./viewer-page";
import { readIndexV6 } from "./index-v6.mjs";

const PREFERRED_FILE_IDS = [
  "Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader",
  "Packages/com.unity.render-pipelines.universal/Shaders/SimpleLit.shader",
  "Packages/com.unity.render-pipelines.universal/Shaders/Unlit.shader",
  "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl",
  "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl",
  "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Shadows.hlsl",
  "Packages/com.unity.render-pipelines.core/ShaderLibrary/Common.hlsl",
  "Packages/com.unity.render-pipelines.core/ShaderLibrary/Packing.hlsl",
  "Packages/com.unity.render-pipelines.universal/Shaders/PostProcessing/UberPost.shader",
  "Packages/com.unity.render-pipelines.universal/Shaders/Utils/Fullscreen.shader",
];

let sourceIndexCache = null;

function getBaseName(displayPath) {
  const normalized = String(displayPath || "").replace(/\\/g, "/");
  return normalized.split("/").filter(Boolean).at(-1) || normalized;
}

function getScopeLabel(fileId) {
  return fileIdRoot(String(fileId || "")) || "SOURCE";
}

// The first path segment below the package root.
function getCategoryLabel(fileId) {
  const id = String(fileId || "");
  return id.slice(fileIdRoot(id).length + 1).split("/").filter(Boolean)[0] || "Root";
}

let fileEntriesCache = null;

// Shader files with entry pages: every Index v6 file with a route (packages and
// built-in CGIncludes). `sourceFile` is the v6 plain-text source.
export function getShaderFileEntries() {
  if (fileEntriesCache) {
    return fileEntriesCache;
  }
  const v6 = readIndexV6();
  if (!v6) throw new Error("Index v6 not found. Run `pnpm build:index` first.");
  const files = v6.manifest.files ?? [];
  // static include graph rows: [fromFileIndex, line, targetFileId, literal, col, withPragmas]
  const includesCount = new Map();
  for (const [fromIndex] of v6.manifest.includeGraph ?? []) includesCount.set(fromIndex, (includesCount.get(fromIndex) ?? 0) + 1);
  fileEntriesCache = files.flatMap((file, index) => (hasIdeFileRoute(file.fileId)
    ? [{
      fileId: file.fileId,
      displayPath: file.fileId,
      language: file.language === "shaderlab" ? "shaderlab" : "hlsl",
      lineCount: Number(file.lineCount || 0),
      symbolCount: Number(file.symbols || 0),
      includesCount: includesCount.get(index) ?? 0,
      sourceFile: v6.sourcePath(file.key),
    }]
    : []));
  return fileEntriesCache;
}

let packageFoldersCache = null;

// Folder list pages: every package root and folder that holds
// source files, with its direct subfolders and files, sorted by name.
export function getPackageFolders() {
  if (packageFoldersCache) return packageFoldersCache;
  const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
  const byId = new Map();
  const folderOf = (folderId) => {
    let folder = byId.get(folderId);
    if (folder) return folder;
    // A package root (`Packages/<name>`, `<BUILTIN>`) is the top folder.
    const root = fileIdRoot(folderId);
    const slash = folderId.lastIndexOf("/");
    folder = {
      folderId,
      name: folderId === root ? folderId : folderId.slice(slash + 1),
      depth: folderId === root ? 0 : folderId.slice(root.length + 1).split("/").length,
      routePath: toIdeFolderRoutePath(folderId),
      trail: folderTrailOf(`${folderId}/_`).slice(0, -1), // ancestors, outermost first
      folders: [],
      files: [],
      fileCount: 0,
    };
    byId.set(folderId, folder);
    if (folderId !== root) folderOf(folderId.slice(0, slash)).folders.push(folder);
    return folder;
  };
  for (const entry of getShaderFileEntries()) {
    const slash = entry.fileId.lastIndexOf("/");
    folderOf(entry.fileId.slice(0, slash)).files.push({ ...entry, fileName: entry.fileId.slice(slash + 1), routePath: toIdeFileRoutePath(entry.fileId) });
  }
  const count = (folder) => (folder.fileCount = folder.files.length + folder.folders.reduce((n, f) => n + count(f), 0));
  const folders = [...byId.values()];
  for (const folder of folders) {
    folder.folders.sort((a, b) => collator.compare(a.name, b.name));
    folder.files.sort((a, b) => collator.compare(a.fileName, b.fileName));
  }
  for (const folder of folders.filter((f) => f.depth === 0)) count(folder);
  packageFoldersCache = folders.sort((a, b) => comparePackageOrder(a.folderId, b.folderId) || collator.compare(a.folderId, b.folderId));
  return packageFoldersCache;
}

// Static paths of one package's pages (`src/pages/<segment>/[...path].astro`):
// a source file page per file and a list page per folder.
export function getPackageRouteStaticPaths(scope) {
  const inScope = (id) => id === scope || id.startsWith(`${scope}/`);
  const pathParam = (id) => id.slice(scope.length + 1) || undefined;
  const folders = getPackageFolders().filter((folder) => inScope(folder.folderId)).map((folder) => ({
    params: { path: pathParam(folder.folderId) },
    props: { kind: "folder", folder },
  }));
  const files = getShaderFileEntries().filter((entry) => inScope(entry.fileId)).map(({ sourceFile, ...entry }) => ({
    params: { path: pathParam(entry.fileId) },
    props: { kind: "file", file: { ...entry, routePath: toIdeFileRoutePath(entry.fileId), source: fs.readFileSync(sourceFile, "utf8") } },
  }));
  return [...folders, ...files];
}

export function getShaderSourceIndex() {
  if (sourceIndexCache) {
    return sourceIndexCache;
  }

  const context = resolveViewerPageContext();
  const files = getShaderFileEntries();
  const collator = new Intl.Collator("en", {
    numeric: true,
    sensitivity: "base",
  });

  const entries = files
    .filter((entry) => typeof entry.fileId === "string" && entry.fileId.trim())
    .map((entry) => ({
      fileId: entry.fileId,
      fileName: getBaseName(entry.displayPath || entry.fileId),
      displayPath: entry.displayPath || entry.fileId,
      routePath: toIdeFileRoutePath(entry.fileId),
      scopeLabel: getScopeLabel(entry.fileId),
      categoryLabel: getCategoryLabel(entry.displayPath || entry.fileId),
      language: entry.language === "shaderlab" ? "ShaderLab / HLSL" : "HLSL",
      lineCount: Number(entry.lineCount || 0),
      symbolCount: Number(entry.symbolCount || 0),
      includesCount: Number(entry.includesCount || 0),
    }))
    .sort((a, b) =>
      comparePackageOrder(a.fileId, b.fileId)
      || collator.compare(a.scopeLabel, b.scopeLabel)
      || collator.compare(a.displayPath, b.displayPath)
      || collator.compare(a.fileId, b.fileId),
    );

  sourceIndexCache = {
    packageVersion: context.packageVersion,
    files: entries,
    totalLineCount: entries.reduce((sum, entry) => sum + entry.lineCount, 0),
    totalSymbolCount: entries.reduce((sum, entry) => sum + entry.symbolCount, 0),
  };
  return sourceIndexCache;
}

// Versions the sources come from (e.g. "17.6.0", "6000.6.8f1"); which one a
// file uses is `sourceVersionOf` in source-page-seo.ts.
export function sourceVersions() {
  const v6 = readIndexV6();
  return { package: v6?.manifest.packages?.[0]?.version ?? "", editor: v6?.manifest.editorVersion ?? "" };
}

export function getRepresentativeShaderSourceLinks(limit = 10) {
  const index = getShaderSourceIndex();
  const byFileId = new Map(index.files.map((entry) => [entry.fileId, entry]));
  const selected = [];
  const seen = new Set();

  for (const fileId of PREFERRED_FILE_IDS) {
    const entry = byFileId.get(fileId);
    if (!entry || seen.has(entry.fileId)) continue;
    selected.push(entry);
    seen.add(entry.fileId);
    if (selected.length >= limit) return selected;
  }

  for (const entry of index.files) {
    if (seen.has(entry.fileId)) continue;
    selected.push(entry);
    seen.add(entry.fileId);
    if (selected.length >= limit) return selected;
  }

  return selected;
}
