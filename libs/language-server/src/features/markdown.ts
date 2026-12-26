// Markdown pieces that hover and signature help share. They hold code, file
// names and the comments written in the sources, and no sentences of their
// own: words would need the editor's language, which the server does not
// translate yet.
import { fileIdRoot } from "@clerin/shader-engine/preprocess/include-resolver";
import type { DocumentContext } from "../project/project-analyses";
import { fileUri } from "./positions";

/** Lines of HLSL as a fenced block, colored by the editor's HLSL grammar. */
export const codeBlock = (lines: string[]): string => ["```hlsl", ...lines, "```"].join("\n");
export const shaderLabBlock = (text: string): string => ["```shaderlab", text, "```"].join("\n");

/** A comment above a declaration as plain text: markdown characters escaped, its line breaks kept. */
export const commentMarkdown = (text: string): string => text.replace(/[\\`*_{}[\]()#+\-.!|<>~]/g, "\\$&").replace(/\n/g, "  \n");

/**
 * What is said about a name: its reviewed description, then the comment above
 * its declaration as a quote, so that the two are told apart. The description
 * is a sentence or two on what the name is; a comment can be long or only a side note.
 */
export function aboutMarkdown(description: string | null | undefined, comment: string | null | undefined): string[] {
  if (!description) return comment ? [commentMarkdown(comment)] : [];
  return [commentMarkdown(description), ...(comment ? ["> " + commentMarkdown(comment).replace(/\n/g, "\n> ")] : [])];
}

/** The link to all the definitions of a name in the client's explorer of symbols; none for a client without one. */
export const symbolDetails = (title: string | undefined, projectRoot: string, name: string, kind: string): string[] =>
  title ? [`[${title}](command:unityShader.showSymbol?${encodeURIComponent(JSON.stringify([{ projectRoot, name, kind }]))})`] : [];

/**
 * Where a declaration is: the file name and line, linked to that line, and
 * what holds the file when it is not the project's Assets: a package, with
 * its version when it is known, or the editor for its built-in includes.
 */
export function declaredAt(context: Pick<DocumentContext, "files" | "project">, fileId: string, line: number): string {
  const name = `${fileId.slice(fileId.lastIndexOf("/") + 1)}:${line}`;
  const uri = fileUri(context.files, fileId);
  const parts = [uri ? `[${name}](<${uri}#L${line}>)` : `\`${name}\``];
  const root = fileIdRoot(fileId);
  const unityPackage = context.project.packages?.find((candidate) => `Packages/${candidate.name}` === root);
  if (unityPackage) parts.push(unityPackage.version ? `${unityPackage.name} ${unityPackage.version}` : unityPackage.name);
  else if (root !== "Assets" && context.project.editorVersion) parts.push(`Unity ${context.project.editorVersion}`);
  return parts.join(" · ");
}
