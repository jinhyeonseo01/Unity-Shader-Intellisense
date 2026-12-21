import { collectStaticIncludes } from "@clerin/shader-engine/index/static-includes";
import { createIncludeResolver, PROJECT_ASSETS_PREFIX } from "@clerin/shader-engine/preprocess/include-resolver";
import { SourceFile } from "@clerin/shader-engine/text/source-file";
import type { ViewerManifest } from "../types";
import type { VirtualWorkspaceFile } from "./virtual-workspace-state";

export type WorkspaceIncludeEdge = ViewerManifest["includeGraph"][number];
export type WorkspaceIncludeResolver = (literal: string, fromFileId: string) => string | null;

/**
 * Include resolution of the analysis worker (`worker/analysis-v6-worker.ts`): workspace ids
 * (`Assets/...`) must be workspace files, every other id a package file. Relative
 * includes resolve against the including file's folder, `Packages/<package>/...` against the
 * package, `Assets/...` against the workspace root — no matching by file name.
 */
export function createWorkspaceIncludeResolver(params: {
  isPackageFile: (fileId: string) => boolean;
  isWorkspaceFile: (fileId: string) => boolean;
}): WorkspaceIncludeResolver {
  return createIncludeResolver({
    exists: (fileId) => (fileId.startsWith(PROJECT_ASSETS_PREFIX) ? params.isWorkspaceFile(fileId) : params.isPackageFile(fileId)),
  });
}

/** The resolved `#include` lines of one workspace file, shaped like the index's include graph. */
export function collectWorkspaceIncludeEdges(
  file: Pick<VirtualWorkspaceFile, "fileId" | "language" | "source">,
  resolveInclude: WorkspaceIncludeResolver,
): WorkspaceIncludeEdge[] {
  const edges: WorkspaceIncludeEdge[] = [];
  const source = new SourceFile(file.fileId, String(file.source || ""));
  for (const { line, col, literal, targetFileId: target, withPragmas } of collectStaticIncludes(source, resolveInclude)) {
    if (!target || target === file.fileId) continue;
    edges.push({
      sourceFileId: file.fileId,
      literal,
      target,
      kind: withPragmas ? "include_with_pragmas" : "include",
      languageContext: file.language === "shaderlab" ? "embedded-hlsl" : "hlsl",
      range: { start: { line, col }, end: { line, col: col + literal.length } },
    });
  }
  return edges;
}
