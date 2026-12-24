// The hover of a name: its declaration as code, what says what it is, where
// it is, the function's other overloads and what a macro becomes.
import { MarkupKind, type Hover, type Position } from "vscode-languageserver/node";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { reviewedDescription } from "../indexing/symbol-description";
import type { DocumentContext } from "../project/project-analyses";
import { codeBlock, commentMarkdown, declaredAt } from "./markdown";
import { enginePosition, fileUri } from "./positions";

/** More would push what else the hover says out of sight. */
const MAX_EXPANSION_LINES = 10;

/** `skippedShown`: the client itself says what turns on a skipped line. `preprocessedLink`, `symbolLink`: the titles of links to the preprocessed output and to all the definitions of a name. */
export async function hover(context: DocumentContext, position: Position, { skippedShown = false, preprocessedLink, symbolLink }: { skippedShown?: boolean; preprocessedLink?: string; symbolLink?: string } = {},
  current?: () => boolean): Promise<Hover | null> {
  const answer = await context.service.hover(context.fileId, enginePosition(position), context.profile, current);
  if (!answer || (skippedShown && answer.kind === "condition")) return null;
  const shaderLab = (text: string) => "```shaderlab\n" + text + "\n```";
  const parts = [answer.kind === "shaderlab" || answer.kind === "property" ? shaderLab(answer.title) : codeBlock([answer.title])];
  if (answer.linked) parts.push(answer.kind === "property" ? codeBlock([answer.linked]) : shaderLab(answer.linked));
  if (answer.activationKeywords?.length && !skippedShown) parts.unshift("`#if` " + answer.activationKeywords.map((keyword) => `\`+${keyword}\``).join(" "));
  // A local variable may share the name of a global one that the descriptions are about.
  const described = answer.kind === "variable" && !answer.global ? undefined : answer.name;
  const text = answer.doc ?? (described ? reviewedDescription(answer.kind, described, answer.location?.fileId ?? null)?.text : null);
  if (text) parts.push(commentMarkdown(text));
  if (answer.page) parts.push(`[Microsoft HLSL](<${answer.page}>)`);
  if (answer.manualPage) {
    const { editorPath, editorVersion } = context.project;
    const stem = editorVersion?.match(/^\d+\.\d+/)?.[0] ?? "6000.7";
    const book = answer.manualPage + ".html";
    const local = editorPath && path.join(path.dirname(editorPath),
      process.platform === "darwin" ? "../Documentation/en/Manual" : "Data/Documentation/en/Manual", book);
    const url = local && fs.existsSync(local) ? pathToFileURL(local).href : "https://docs.unity3d.com/" + stem + "/Documentation/Manual/" + book;
    parts.push("[Unity Manual](<" + url + ">)");
  }
  if (answer.location) {
    const kind = answer.title.startsWith("#pragma") ? "keyword" : answer.kind;
    const target = answer.global && context.project.indexEnabled !== false && { projectRoot: context.project.root, name: answer.name, kind };
    const details = symbolLink && target ? ` · [${symbolLink}](command:unityShader.showSymbol?${encodeURIComponent(JSON.stringify([target]))})` : "";
    parts.push(`${answer.kind} · ${declaredAt(context, answer.location.fileId, answer.location.line)}${details}`);
  }
  // VS Code has no API to expand a hover, so the other overloads are listed below the one the call uses.
  const others = (answer.overloads ?? []).filter((_, index) => index !== answer.overloadIndex);
  if (others.length > 0) parts.push(codeBlock(others.map((overload) => overload.title)));
  if (answer.expansion) {
    const lines = answer.expansion.split("\n");
    const cut = lines.length > MAX_EXPANSION_LINES;
    parts.push("---", codeBlock(cut ? [...lines.slice(0, MAX_EXPANSION_LINES), "…"] : lines));
    const uri = fileUri(context.files, context.fileId);
    if (cut && preprocessedLink && uri) parts.push(`[${preprocessedLink}](command:unityShader.openPreprocessed?${encodeURIComponent(JSON.stringify([uri, position.line]))})`);
  }
  return { contents: { kind: MarkupKind.Markdown, value: parts.join("\n\n") } };
}
