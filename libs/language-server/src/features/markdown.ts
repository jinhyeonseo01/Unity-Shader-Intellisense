// Markdown pieces that hover and signature help share. They hold code, file
// names and the comments written in the sources, and no sentences of their
// own: words would need the editor's language, which the server does not
// translate yet.
import { fileIdRoot } from "@clerin/shader-engine/preprocess/include-resolver";
import type { DocumentContext } from "../project/project-analyses";
import { fileUri } from "./positions";

const VERSIONED_SOURCES = new Set(["registry", "builtin"]);

/** Lines of HLSL as a fenced block, colored by the editor's HLSL grammar. */
export const codeBlock = (lines: string[]): string => ["```hlsl", ...lines, "```"].join("\n");

/** A comment above a declaration as plain text: markdown characters escaped, its line breaks kept. */
export const commentMarkdown = (text: string): string => text.replace(/[\\`*_{}[\]()#+\-.!|<>~]/g, "\\$&").replace(/\n/g, "  \n");

/**
 * Where a declaration is: the file name and line, linked to that line, and
 * what holds the file when it is not the project's Assets: a package, with
 * its version when it has one (a git or local package has a URL or a path
 * there), or the editor for its built-in includes.
 */
export function declaredAt(context: DocumentContext, fileId: string, line: number): string {
  const name = `${fileId.slice(fileId.lastIndexOf("/") + 1)}:${line}`;
  const uri = fileUri(context.files, fileId);
  const parts = [uri ? `[${name}](<${uri}#L${line}>)` : `\`${name}\``];
  const root = fileIdRoot(fileId);
  const unityPackage = context.project.packages?.find((candidate) => `Packages/${candidate.name}` === root);
  if (unityPackage) parts.push(VERSIONED_SOURCES.has(unityPackage.source) ? `${unityPackage.name} ${unityPackage.version}` : unityPackage.name);
  else if (root !== "Assets" && context.project.editorVersion) parts.push(`Unity ${context.project.editorVersion}`);
  return parts.join(" · ");
}
