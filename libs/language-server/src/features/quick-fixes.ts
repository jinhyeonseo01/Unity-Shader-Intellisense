import { CodeActionKind, type CodeAction, type Diagnostic } from "vscode-languageserver/node";
import { formatMessage } from "@clerin/shader-engine/text/message";
import type { DocumentContext } from "../project/project-analyses";
import { SOURCE } from "./file-view";
import { lspSpan } from "./positions";

/** The edits the engine offers for the diagnostics shown, taken from the document as it is now. */
export async function quickFixes(context: DocumentContext, uri: string, version: number, shown: readonly Diagnostic[], current: () => boolean): Promise<CodeAction[]> {
  const ours = shown.filter(({ source }) => source === SOURCE);
  if (!ours.length || context.files.readOnly(context.fileId)) return [];
  const view = await context.service.fileView(context.fileId, context.profile, current);
  if (!view?.diagnostics || !current()) return [];
  return view.diagnostics.flatMap(({ fixes = [], ...found }) => {
    const { start } = lspSpan(found);
    const diagnostics = fixes.length ? ours.filter(({ code, range, message }) => code === found.code && message === formatMessage(found.message)
      && range.start.line === start.line && range.start.character === start.character) : [];
    return diagnostics.length ? fixes.map(({ title, edits }, i) => ({
      title: formatMessage(title), kind: CodeActionKind.QuickFix, diagnostics, isPreferred: i === 0,
      edit: { documentChanges: [{ textDocument: { uri, version }, edits: edits.map((edit) => ({ range: lspSpan(edit), newText: edit.text })) }] },
    })) : [];
  });
}
