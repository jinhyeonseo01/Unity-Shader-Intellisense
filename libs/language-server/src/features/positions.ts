// LSP positions are 0-based and the engine's 1-based, both in UTF-16 code
// units; file ids become the file:// URIs of the disk paths they stand for.
import { pathToFileURL } from "node:url";
import type { Location, Position, Range } from "vscode-languageserver/node";
import type { FileLocation } from "@clerin/shader-engine/language-service/locations";
import type { Position as EnginePosition } from "@clerin/shader-engine/text/source-file";
import { graphOfShader, graphUri } from "../project/graph-shaders";
import type { ProjectFiles } from "../project/project-files";

export const enginePosition = (position: Position): EnginePosition => ({ line: position.line + 1, col: position.character + 1 });

/** A range on one line, from where the engine puts it (`length` UTF-16 code units). */
export function lspRange(at: { line: number; col: number; length: number }): Range {
  return { start: { line: at.line - 1, character: at.col - 1 }, end: { line: at.line - 1, character: at.col - 1 + at.length } };
}

/** A range from the engine's start and end, the end column exclusive. */
export function lspSpan(at: { line: number; col: number; endLine: number; endCol: number }): Range {
  return { start: { line: at.line - 1, character: at.col - 1 }, end: { line: at.endLine - 1, character: at.endCol - 1 } };
}

/** The URI of a file id, file:// unless Unity made it of a graph; null for a file with no place on disk (what Unity adds to every pass). */
export function fileUri(files: ProjectFiles, fileId: string): string | null {
  const filePath = files.pathOf(fileId);
  return !filePath ? null : graphOfShader(fileId) ? graphUri(filePath) : pathToFileURL(filePath).href;
}

export function lspLocations(files: ProjectFiles, found: FileLocation[]): Location[] {
  return found.flatMap((at) => {
    const uri = fileUri(files, at.fileId);
    return uri ? [{ uri, range: lspRange(at) }] : [];
  });
}
