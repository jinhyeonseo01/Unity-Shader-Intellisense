import { CompletionItemKind, DiagnosticSeverity, type Position } from "vscode-languageserver/node";
import { message } from "@clerin/shader-engine/text/message";
import { messageText } from "../messages";
import { isDeclaration } from "../indexing/shader-links";
import type { ProjectAnalyses } from "../project/project-analyses";
import type { IndexScope } from "../project/project-indexing";
import { SOURCE } from "./diagnostic-codes";
import { captureEditBuffers, versionedProjectEdit, type RenameDocuments } from "./editing";
import { fileUri, lspLocations, lspRange } from "./positions";

type Context = { scope: IndexScope; fileId: string; unityNames: readonly string[] };
type Action = "definition" | "references" | "prepare";

export async function queryShaderName(analyses: ProjectAnalyses, context: Context, position: Position, action: Action,
  signal: AbortSignal, current: () => boolean,
) {
  const { scope, fileId } = context;
  if (!scope.signal || !current()) return null;
  const answer = await analyses.searchIndex(scope, {
    kind: "shaderName", fileId, line: position.line + 1, col: position.character + 1, action,
  }, signal);
  return current() && !scope.signal.aborted && answer?.kind === "shaderName" && answer.site ? answer : null;
}

export function shaderNameLocations(context: Context, found: NonNullable<Awaited<ReturnType<typeof queryShaderName>>>,
  includeDeclaration: boolean,
) {
  return lspLocations(context.scope.files, (found.locations ?? []).filter((at) => includeDeclaration || !isDeclaration(at)));
}

export async function shaderNameDiagnostics(analyses: ProjectAnalyses, context: Context, current: () => boolean) {
  const { scope, fileId, unityNames: unity } = context;
  if (!scope.signal || !current() || scope.files.readOnly(fileId)) return [];
  const answer = await analyses.searchIndex(scope, { kind: "shaderName", fileId, action: "diagnostics", unity }, scope.signal);
  if (!current() || scope.signal.aborted || answer?.kind !== "shaderName") return [];
  return (answer.diagnostics ?? []).map(({ at, code, value }) => ({
    range: lspRange(at), code, severity: DiagnosticSeverity.Information, source: SOURCE,
    message: messageText(message("shaderName.notFound", { name: value })),
  }));
}

export async function completeShaderName(analyses: ProjectAnalyses, context: Context, position: Position, text: string, signal: AbortSignal,
  current: () => boolean,
) {
  const { scope, fileId, unityNames: unity } = context;
  if (!scope.signal || !current()) return [];
  const found = await analyses.searchIndex(scope, {
    kind: "shaderName", fileId, line: position.line + 1, col: position.character + 1, action: "complete", text, unity,
  }, signal);
  if (!current() || scope.signal.aborted || found?.kind !== "shaderName" || !found.site) return [];
  const range = lspRange(found.site);
  return (found.names ?? []).map((name) => ({ label: name, kind: CompletionItemKind.Reference, textEdit: { range, newText: name } }));
}

export async function prepareShaderName(analyses: ProjectAnalyses, context: Context, position: Position, versioned: boolean,
  signal: AbortSignal, current: () => boolean,
) {
  const found = await queryShaderName(analyses, context, position, "prepare", signal, current);
  if (!found?.site) return undefined;
  if (!versioned || !found.renameable || !found.locations?.every(({ fileId }) => {
    const uri = fileUri(context.scope.files, fileId);
    return uri && analyses.hasSingleProjectFile(uri, context.scope.root);
  })) return null;
  return { range: lspRange(found.site), placeholder: found.site.pass ?? found.site.shader };
}

export async function renameShaderName(analyses: ProjectAnalyses, context: Context, position: Position, newName: string,
  documents: RenameDocuments, versioned: boolean, signal: AbortSignal, current: () => boolean,
) {
  if (!versioned || !context.scope.signal || !current()) return undefined;
  const { scope, fileId } = context;
  const buffers = captureEditBuffers(scope.files, documents);
  const open = new Map([...buffers].map(([id, { text }]) => [id, text]));
  const answer = await analyses.searchIndex(scope, { kind: "shaderName", fileId,
    line: position.line + 1, col: position.character + 1, action: "rename", newName, open }, signal);
  if (answer?.kind !== "shaderName" || !answer.site) return undefined;
  if (!answer.edits?.length) return null;
  return versionedProjectEdit(analyses, scope, documents, buffers, answer.edits.map(({ fileId, text, edits }) => ({
    fileId, text, edits: edits.map(({ at, newText }) => ({ range: lspRange(at), newText })),
  })), current);
}
