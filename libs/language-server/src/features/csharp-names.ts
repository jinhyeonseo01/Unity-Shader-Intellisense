import { CompletionItemKind, DiagnosticSeverity, type CompletionList, type Diagnostic, type Position } from "vscode-languageserver/node";
import { message } from "@clerin/shader-engine/text/message";
import { messageText } from "../messages";
import type { ProjectAnalyses } from "../project/project-analyses";
import type { IndexScope } from "../project/project-indexing";
import { SOURCE } from "./diagnostic-codes";
import { lspRange } from "./positions";

type Context = { scope: IndexScope; fileId: string };

/** The property and keyword names a string of a Unity call can be, those the call is for first. */
export async function completeCSharpNames(analyses: ProjectAnalyses, { scope, fileId }: Context, position: Position, text: string,
  signal: AbortSignal, current: () => boolean,
): Promise<CompletionList> {
  const none = { items: [], isIncomplete: false };
  if (!scope.signal || !current()) return none;
  const found = await analyses.searchIndex(scope, {
    kind: "csharpNames", action: "complete", fileId, line: position.line + 1, col: position.character + 1, text,
  }, signal);
  if (!current() || scope.signal.aborted || found?.kind !== "csharpNames" || !found.site) return none;
  const range = lspRange(found.site);
  return {
    isIncomplete: found.incomplete === true,
    items: (found.candidates ?? []).map(({ name, kind, type, title, shader }, i) => ({
      label: name, kind: kind === "property" ? CompletionItemKind.Property : CompletionItemKind.Constant,
      labelDetails: { description: shader }, detail: type === null ? shader : `${type}, "${title}"`,
      sortText: String(i).padStart(3, "0"), textEdit: { range, newText: name },
    })),
  };
}

export async function csharpNameDiagnostics(analyses: ProjectAnalyses, { scope, fileId }: Context, current: () => boolean): Promise<Diagnostic[]> {
  if (!scope.signal || !current() || scope.files.readOnly(fileId)) return [];
  const answer = await analyses.searchIndex(scope, { kind: "csharpNames", action: "diagnostics", fileId }, scope.signal);
  if (!current() || scope.signal.aborted || answer?.kind !== "csharpNames") return [];
  return (answer.missing ?? []).map(({ at, kind, name, shader }) => ({
    range: lspRange(at), severity: DiagnosticSeverity.Warning, source: SOURCE,
    code: kind === "property" ? "CS_PROPERTY_NOT_FOUND" : "CS_KEYWORD_NOT_FOUND",
    message: messageText(kind === "property" ? message("csharp.noProperty", { shader, name }) : message("csharp.noKeyword", { shader, name })),
  }));
}
