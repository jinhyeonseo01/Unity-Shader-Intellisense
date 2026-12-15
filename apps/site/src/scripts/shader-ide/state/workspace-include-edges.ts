import { createIncludeResolver, INCLUDE_LINE_RE, PROJECT_ASSETS_PREFIX } from "../../../analysis-core/preprocess/include-resolver";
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
  const lines = String(file.source || "").replace(/\r\n?/g, "\n").split("\n");
  for (let index = 0; index < lines.length; index += 1) {
    const text = lines[index];
    const match = INCLUDE_LINE_RE.exec(text);
    if (!match) continue;
    const literal = match[3];
    const target = resolveInclude(literal, file.fileId);
    if (!target || target === file.fileId) continue;
    const col = text.indexOf(literal) + 1;
    edges.push({
      sourceFileId: file.fileId,
      literal,
      target,
      kind: match[1] === "include_with_pragmas" ? "include_with_pragmas" : "include",
      languageContext: file.language === "shaderlab" ? "embedded-hlsl" : "hlsl",
      range: { start: { line: index + 1, col }, end: { line: index + 1, col: col + literal.length } },
    });
  }
  return edges;
}
