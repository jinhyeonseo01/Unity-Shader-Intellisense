// Completion and signature help from the document's unit: the names visible
// where the cursor is, members of the expression's type, and the overloads
// of the call around it.
import {
  CompletionItemKind,
  InsertTextFormat,
  MarkupKind,
  type CompletionItem,
  type Position,
  type SignatureHelp,
} from "vscode-languageserver/node";
import type { DocumentContext } from "../project/project-analyses";
import { commentMarkdown, declaredAt } from "./markdown";
import { enginePosition } from "./positions";

const KINDS: Record<string, CompletionItemKind> = {
  function: CompletionItemKind.Function,
  method: CompletionItemKind.Method,
  field: CompletionItemKind.Field,
  variable: CompletionItemKind.Variable,
  parameter: CompletionItemKind.Variable,
  struct: CompletionItemKind.Struct,
  typedef: CompletionItemKind.TypeParameter,
  cbuffer: CompletionItemKind.Module,
  macro: CompletionItemKind.Constant,
  type: CompletionItemKind.Class,
  keyword: CompletionItemKind.Keyword,
  value: CompletionItemKind.Value,
  file: CompletionItemKind.File,
  folder: CompletionItemKind.Folder,
  snippet: CompletionItemKind.Snippet,
};

export const COMPLETION_TRIGGERS = [".", "#", ":", "[", '"', "<", "/"];

// The engine leaves out only names whose letters do not appear in order, so
// the editor's own matching of further typing finds everything it would.
export async function completion(context: DocumentContext, position: Position, current?: () => boolean,
  trigger?: string, snippets = false): Promise<CompletionItem[]> {
  const items = await context.service.completion(context.fileId, enginePosition(position), context.profile, current, trigger);
  return items.filter((item) => snippets || !item.snippet).map((item) => ({
    label: item.label,
    kind: KINDS[item.kind] ?? CompletionItemKind.Text,
    ...(item.detail ? { detail: item.detail } : {}),
    sortText: item.sortText,
    ...(item.snippet ? { insertTextFormat: InsertTextFormat.Snippet } : {}),
    ...(item.edit ? { textEdit: {
      range: {
        start: { line: position.line, character: item.edit.startCol - 1 },
        end: { line: position.line, character: item.edit.endCol - 1 },
      },
      newText: item.edit.text,
    } } : {}),
  }));
}

export const SIGNATURE_TRIGGERS = ["(", ","];

export async function signatureHelp(context: DocumentContext, position: Position, current?: () => boolean): Promise<SignatureHelp | null> {
  const help = await context.service.signatureHelp(context.fileId, enginePosition(position), context.profile, current);
  if (!help || help.signatures.length === 0) return null;
  return {
    activeSignature: help.activeSignature,
    activeParameter: help.activeParameter,
    signatures: help.signatures.map((signature) => {
      const notes = [
        ...(signature.doc ? [commentMarkdown(signature.doc)] : []),
        ...(signature.source ? [declaredAt(context, signature.source.fileId, signature.source.line)] : []),
      ];
      return {
        label: signature.label,
        parameters: signature.parameters.map((label) => ({ label })),
        ...(notes.length > 0 ? { documentation: { kind: MarkupKind.Markdown, value: notes.join("\n\n") } } : {}),
      };
    }),
  };
}
