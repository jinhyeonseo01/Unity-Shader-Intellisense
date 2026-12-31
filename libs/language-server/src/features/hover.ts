// The hover of a name: its declaration as code, what says what it is, where
// it is, the function's other overloads and what a macro becomes.
import { MarkupKind, type Hover, type Position } from "vscode-languageserver/node";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { HoverAnswer } from "@clerin/shader-engine/language-service/language-service";
import type { NameFacts } from "@clerin/shader-engine/services/described-symbols";
import { reviewedDescription, translatedBuiltin } from "../indexing/symbol-description";
import type { DocumentContext } from "../project/project-analyses";
import { aboutMarkdown, codeBlock, declaredAt, shaderLabBlock, symbolDetails } from "./markdown";
import { enginePosition, fileUri } from "./positions";

/** More would push what else the hover says out of sight. */
const MAX_EXPANSION_LINES = 10;

const SHADERLAB_KINDS = new Set(["shaderlab", "property", "drawer", "tag"]);

/** `skippedShown`: the client itself says what turns on a skipped line. `preprocessedLink`, `symbolLink`: the titles of links to the preprocessed output and to all the definitions of a name. */
export async function hover(context: DocumentContext, position: Position, { skippedShown = false, preprocessedLink, symbolLink }: { skippedShown?: boolean; preprocessedLink?: string; symbolLink?: string } = {},
  current?: () => boolean): Promise<Hover | null> {
  const answer = await context.service.hover(context.fileId, enginePosition(position), context.profile, current);
  if (!answer || (skippedShown && answer.kind === "condition")) return null;
  const parts = [SHADERLAB_KINDS.has(answer.kind) ? shaderLabBlock(answer.title) : codeBlock([answer.title]), ...described(context, answer, symbolLink)];
  if (answer.activation && !skippedShown) parts.unshift("`#if` " + answer.activation.map((each) => `\`${each}\``).join(" "));
  if (answer.expansion) {
    const lines = answer.expansion.split("\n");
    const cut = lines.length > MAX_EXPANSION_LINES;
    parts.push("---", codeBlock(cut ? [...lines.slice(0, MAX_EXPANSION_LINES), "…"] : lines));
    const uri = fileUri(context.files, context.fileId);
    if (cut && preprocessedLink && uri) parts.push(`[${preprocessedLink}](command:unityShader.openPreprocessed?${encodeURIComponent(JSON.stringify([uri, position.line]))})`);
  }
  return { contents: { kind: MarkupKind.Markdown, value: parts.join("\n\n") } };
}

/** What a name is, wherever it is shown: its description and the comment above its declaration. `fileId`: where it is declared, since a name of the project can be one that Unity has too. */
export function aboutName({ kind, name, doc, describedAs, global }: NameFacts, fileId: string | null): string[] {
  if (describedAs) return aboutMarkdown(translatedBuiltin(describedAs) ?? doc, null);
  return aboutMarkdown(name && reviewedDescription(kind, name, fileId, global === true)?.text, doc);
}

/** What follows the title of a name, in a hover and beside a completion list: what it is, where it is and its other overloads. */
export function described(context: DocumentContext, answer: HoverAnswer, symbolLink?: string): string[] {
  const parts: string[] = [];
  if (answer.linked) parts.push(answer.kind === "property" ? codeBlock([answer.linked]) : shaderLabBlock(answer.linked));
  parts.push(...aboutName(answer, answer.location?.fileId ?? null));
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
    const details = answer.global && answer.name && context.project.indexEnabled !== false ? symbolDetails(symbolLink, context.project.root, answer.name, kind) : [];
    parts.push([answer.kind, declaredAt(context, answer.location.fileId, answer.location.line), ...details].join(" · "));
  }
  // VS Code has no API to expand either, so the other overloads are listed below the one the call uses.
  const others = (answer.overloads ?? []).filter((_, index) => index !== answer.overloadIndex);
  if (others.length > 0) parts.push(codeBlock(others.map((overload) => overload.title)));
  return parts;
}
