// The hover of a name: its declaration as code, the comment above it, where
// it is, and the function's other overloads.
import { MarkupKind, type Hover, type Position } from "vscode-languageserver/node";
import type { DocumentContext } from "../project/project-analyses";
import { codeBlock, commentMarkdown, declaredAt } from "./markdown";
import { enginePosition } from "./positions";

export async function hover(context: DocumentContext, position: Position, current?: () => boolean): Promise<Hover | null> {
  const answer = await context.service.hover(context.fileId, enginePosition(position), context.profile, current);
  if (!answer) return null;
  const parts = [codeBlock([answer.title])];
  if (answer.activationKeywords?.length) parts.unshift("Cursor profile: " + answer.activationKeywords.map((keyword) => `\`+${keyword}\``).join(" "));
  if (answer.doc) parts.push(commentMarkdown(answer.doc));
  if (answer.location) parts.push(`${answer.kind} · ${declaredAt(context, answer.location.fileId, answer.location.line)}`);
  // VS Code has no API to expand a hover, so the other overloads are listed below the one the call uses.
  const others = (answer.overloads ?? []).filter((_, index) => index !== answer.overloadIndex);
  if (others.length > 0) parts.push(codeBlock(others.map((overload) => overload.title)));
  return { contents: { kind: MarkupKind.Markdown, value: parts.join("\n\n") } };
}
