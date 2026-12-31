import { CodeActionKind, type CodeAction, type Diagnostic } from "vscode-languageserver/node";
import { message } from "@clerin/shader-engine/text/message";
import { messageText } from "../messages";
import type { DocumentContext, ProjectAnalyses } from "../project/project-analyses";
import { SOLVED_BY_INCLUDE, SOURCE } from "./diagnostic-codes";
import { enginePosition } from "./positions";

export async function includeActions(analyses: ProjectAnalyses, context: DocumentContext, uri: string, version: number,
  diagnostics: readonly Diagnostic[], signal: AbortSignal, current: () => boolean,
): Promise<CodeAction[]> {
  const missing = diagnostics.filter(({ code, source }) => SOLVED_BY_INCLUDE.has(code) && source === SOURCE).slice(0, 6);
  if (!missing.length) return [];
  const suggestions = await analyses.suggestIncludes(context, {
    positions: missing.map((item) => enginePosition(item.range.start)), completion: false,
  }, current, signal);
  return suggestions.map(({ insert, text, headers, line, startCol }) => {
    const at = { line: insert.line - 1, character: insert.col - 1 };
    return {
      title: messageText(message("fix.addInclude", { includes: headers.map((header) => `#include "${header}"`).join(", ") })),
      kind: CodeActionKind.QuickFix,
      diagnostics: missing.filter(({ range }) => range.start.line === line - 1 && range.start.character === startCol - 1),
      edit: { documentChanges: [{ textDocument: { uri, version }, edits: [{ range: { start: at, end: at }, newText: text }] }] },
    };
  });
}
