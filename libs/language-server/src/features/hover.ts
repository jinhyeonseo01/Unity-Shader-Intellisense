// The hover of a name: its declaration as code, the comment above it, where
// it is, and the function's other overloads.
import { MarkupKind, type Hover, type Position } from "vscode-languageserver/node";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { DocumentContext } from "../project/project-analyses";
import { codeBlock, commentMarkdown, declaredAt } from "./markdown";
import { enginePosition } from "./positions";

/** `skippedShown`: the client itself says what turns on a skipped line. */
export async function hover(context: DocumentContext, position: Position, skippedShown = false, current?: () => boolean): Promise<Hover | null> {
  const answer = await context.service.hover(context.fileId, enginePosition(position), context.profile, current);
  if (!answer || (skippedShown && answer.kind === "condition")) return null;
  const shaderLab = (text: string) => "```shaderlab\n" + text + "\n```";
  const parts = [answer.kind === "shaderlab" || answer.kind === "property" ? shaderLab(answer.title) : codeBlock([answer.title])];
  if (answer.linked) parts.push(answer.kind === "property" ? codeBlock([answer.linked]) : shaderLab(answer.linked));
  if (answer.activationKeywords?.length && !skippedShown) parts.unshift("Cursor profile: " + answer.activationKeywords.map((keyword) => `\`+${keyword}\``).join(" "));
  if (answer.doc) parts.push(commentMarkdown(answer.doc));
  if (answer.manualPage) {
    const { editorPath, editorVersion } = context.project;
    const stem = editorVersion?.match(/^\d+\.\d+/)?.[0] ?? "6000.7";
    const book = answer.manualPage + ".html";
    const local = editorPath && path.join(path.dirname(editorPath),
      process.platform === "darwin" ? "../Documentation/en/Manual" : "Data/Documentation/en/Manual", book);
    const url = local && fs.existsSync(local) ? pathToFileURL(local).href : "https://docs.unity3d.com/" + stem + "/Documentation/Manual/" + book;
    parts.push("[Unity Manual](<" + url + ">)");
  }
  if (answer.location) parts.push(`${answer.kind} · ${declaredAt(context, answer.location.fileId, answer.location.line)}`);
  // VS Code has no API to expand a hover, so the other overloads are listed below the one the call uses.
  const others = (answer.overloads ?? []).filter((_, index) => index !== answer.overloadIndex);
  if (others.length > 0) parts.push(codeBlock(others.map((overload) => overload.title)));
  return { contents: { kind: MarkupKind.Markdown, value: parts.join("\n\n") } };
}
