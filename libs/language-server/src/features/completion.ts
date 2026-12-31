// Completion and signature help from the document's unit: the names visible
// where the cursor is, members of the expression's type, and the overloads
// of the call around it.
import {
  CompletionItemKind,
  InsertTextFormat,
  MarkupKind,
  type CompletionClientCapabilities,
  type CompletionItem,
  type CompletionList,
  type Position,
  type SignatureHelp,
} from "vscode-languageserver/node";
import { message } from "@clerin/shader-engine/text/message";
import type { IncludeSuggestion } from "../indexing/auto-include";
import { messageText } from "../messages";
import type { DocumentContext, ProjectAnalyses } from "../project/project-analyses";
import { aboutName, described } from "./hover";
import { declaredAt } from "./markdown";
import { enginePosition, fileUri } from "./positions";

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

/** What the client can show of an item, and take once for a whole list. */
export type CompletionSupport = Pick<NonNullable<CompletionClientCapabilities["completionItem"]>, "snippetSupport" | "labelDetailsSupport" | "resolveSupport">
  & { itemDefaults?: string[] };

/**
 * What the engine tells of a name, where every row of the list shows it: its
 * type at the right, and a function's parameters after its name. Editors show
 * `detail` for the selected row alone, or in a box of its own, so only what a
 * row may cut off or has no place for is left there, as a hover titles it.
 */
function besideName(label: string, detail: string): Pick<CompletionItem, "detail" | "labelDetails"> {
  if (!detail) return {};
  // The definition of a macro, which has no type.
  if (detail.startsWith("#")) return { detail };
  const parameters = detail.indexOf("(");
  if (parameters < 0) return { labelDetails: { description: detail } };
  const [type, list] = [detail.slice(0, parameters), detail.slice(parameters)];
  return { detail: `${type} ${label}${list}`, labelDetails: { detail: list, description: type } };
}

// The engine leaves out only names whose letters do not appear in order, so
// the editor's own matching of further typing finds everything it would.
export async function completion(context: DocumentContext, position: Position, current?: () => boolean,
  trigger?: string, supports: CompletionSupport = {}): Promise<Pick<CompletionList, "items" | "itemDefaults">> {
  const uri = fileUri(context.files, context.fileId);
  const found = await context.service.completion(context.fileId, enginePosition(position), context.profile, current, trigger);
  const items = found.filter((item) => supports.snippetSupport || !item.snippet).map((item): CompletionItem => ({
    label: item.label,
    kind: KINDS[item.kind] ?? CompletionItemKind.Text,
    ...(supports.labelDetailsSupport ? besideName(item.label, item.detail) : item.detail ? { detail: item.detail } : {}),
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
  // A list has thousands of names, so where they are to be looked up again is said once for all.
  return { items, ...(uri && supports.itemDefaults?.includes("data") && found.some((item) => item.described) ? { itemDefaults: { data: { uri, position } satisfies LookedUp } } : {}) };
}

export const SIGNATURE_TRIGGERS = ["(", ","];

export async function projectCompletion(analyses: ProjectAnalyses, context: DocumentContext, position: Position, linePrefix: string,
  current: () => boolean, signal: AbortSignal, trigger?: string, supports: CompletionSupport = {},
): Promise<CompletionList> {
  const enabled = !trigger && context.project.indexEnabled !== false && context.project.autoInclude !== false &&
    !context.files.readOnly(context.fileId) && !/^\s*#/.test(linePrefix);
  const word = /[A-Za-z_][A-Za-z0-9_]*$/.exec(linePrefix);
  const member = !!word && /(?:\.|::)\s*$/.test(linePrefix.slice(0, word.index));
  const uri = fileUri(context.files, context.fileId);
  // An editor that takes no edit with the item it asks for again gets only names whose include was tried.
  const untried = uri !== null && !!supports.resolveSupport?.properties.includes("additionalTextEdits");
  // The index worker looks for includes on its own thread while this one reads the names in scope.
  const [{ items, itemDefaults }, suggestions] = await Promise.all([
    completion(context, position, current, trigger, supports),
    enabled && !member && word && word[0].length >= 2
      ? analyses.suggestIncludes(context, { positions: [enginePosition(position)], completion: true, untried }, current, signal) : [],
  ]);
  const names = !trigger && !member && word && word[0].length >= 2 && !/^\s*#/.test(linePrefix);
  if (names && current()) items.push(...await skippedItems(context, position, word[0], items, current));
  if (!enabled || member || !current()) return { items, itemDefaults, isIncomplete: false };
  const inScope = new Set(items.map(({ label }) => label));
  for (const [place, suggestion] of suggestions.entries()) {
    if (inScope.has(suggestion.name)) continue;
    const { name, kind, line, startCol, endCol, headers, tried } = suggestion;
    items.push({
      label: name,
      kind: KINDS[kind] ?? CompletionItemKind.Text,
      labelDetails: { description: `+ include ${headers.map((header) => header.split("/").at(-1)).join(", ")}` },
      // The search has the likeliest names first.
      sortText: `9${String(place).padStart(3, "0")}`,
      textEdit: { range: { start: { line: line - 1, character: startCol - 1 }, end: { line: line - 1, character: endCol - 1 } }, newText: name },
      ...(tried ? includeEdit(suggestion) : { data: { uri: uri!, position, include: true } satisfies LookedUp }),
    });
  }
  return { items, itemDefaults, isIncomplete: true };
}

function includeEdit({ insert, text }: IncludeSuggestion): Pick<CompletionItem, "additionalTextEdits"> {
  const point = { line: insert.line - 1, character: insert.col - 1 };
  return { additionalTextEdits: [{ range: { start: point, end: point }, newText: text }] };
}

/**
 * What `resolveCompletion` looks up again: the completion's place and, for a
 * name that a condition skips, its declaration. `include`: a name of a header
 * whose include is still to be tried.
 */
type LookedUp = { uri: string; position: Position; declared?: { fileId: string; line: number }; include?: true };

/** Names the program reads but its conditions skip, each with the condition. */
async function skippedItems(context: DocumentContext, position: Position, prefix: string, inScope: readonly CompletionItem[], current: () => boolean): Promise<CompletionItem[]> {
  const uri = fileUri(context.files, context.fileId);
  const found = await context.service.skippedNames(context.fileId, enginePosition(position), prefix, new Set(inScope.map(({ label }) => label)), context.profile, current);
  return found.map(({ name, kind, condition, fileId, line }) => ({
    label: name, kind: KINDS[kind], labelDetails: { description: condition.replace(/\s+/g, " ") }, sortText: `8${name}`,
    ...(uri ? { data: { uri, position, declared: { fileId, line } } satisfies LookedUp } : {}),
  }));
}

/** The document an item that needs more is for; null for one that is complete. */
export const completionUri = ({ data }: CompletionItem): string | null => (data as LookedUp | undefined)?.uri ?? null;

/**
 * Adds what a hover says of the name. For one that is off: where it is and the
 * keywords that turn it on. For one that needs an include: the edit that adds
 * it. The last two take trials.
 */
export async function resolveCompletion(analyses: ProjectAnalyses, context: DocumentContext, item: CompletionItem, current: () => boolean, signal: AbortSignal): Promise<CompletionItem> {
  const { position, declared, include } = item.data as LookedUp;
  const documented = (parts: string[]) => ({ documentation: { kind: MarkupKind.Markdown, value: parts.join("\n\n") } });
  if (include) {
    const [found] = await analyses.suggestIncludes(context, { positions: [enginePosition(position)], completion: true, picked: item.label }, current, signal);
    if (found) return { ...item, detail: found.text.trim(), ...includeEdit(found) };
    return current() ? { ...item, ...documented([messageText(message("completion.noInclude", { name: item.label }))]) } : item;
  }
  if (!declared) {
    const answer = await context.service.describeCompletion(context.fileId, enginePosition(position), item.label, context.profile, current);
    return answer ? { ...item, detail: answer.title, ...documented(described(context, answer)) } : item;
  }
  const keywords = await context.service.keywordsOfSkipped(context.fileId, enginePosition(position), declared, context.profile, current);
  const lines = [...(keywords?.length ? [keywords.map((keyword) => `\`+${keyword}\``).join(" ")] : []), declaredAt(context, declared.fileId, declared.line)];
  return { ...item, ...documented(lines) };
}

export async function signatureHelp(context: DocumentContext, position: Position, current?: () => boolean): Promise<SignatureHelp | null> {
  const help = await context.service.signatureHelp(context.fileId, enginePosition(position), context.profile, current);
  if (!help || help.signatures.length === 0) return null;
  return {
    activeSignature: help.activeSignature,
    activeParameter: help.activeParameter,
    signatures: help.signatures.map((signature) => {
      const notes = [
        ...aboutName(signature, signature.fileId),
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
