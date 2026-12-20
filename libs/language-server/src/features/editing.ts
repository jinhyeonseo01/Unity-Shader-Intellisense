import { fileURLToPath } from "node:url";
import { SymbolKind, type CallHierarchyItem, type Position, type WorkspaceEdit } from "vscode-languageserver/node";
import type { FileSpan } from "@clerin/shader-engine/language-service/language-service";
import type { DocumentContext, ProjectAnalyses } from "../project/project-analyses";
import { diskProjectHost, normalizedSource } from "../project/project-files";
import { enginePosition, fileUri, lspSpan } from "./positions";

export async function prepareRename(analyses: ProjectAnalyses, context: DocumentContext, position: Position, versioned: boolean,
  current: () => boolean,
) {
  const global = await context.service.projectRenameTarget(context.fileId, enginePosition(position), context.profile, current);
  if (global) {
    const scope = analyses.indexScopes().find(({ root }) => root === context.project.root);
    const declaration = fileUri(context.files, global.target.declaration.fileId);
    if (!versioned || !scope?.signal || !declaration || !analyses.hasSingleProjectFile(declaration, context.project.root) ||
      !await context.files.writableSource(global.target.declaration.fileId) || !current() || scope.signal.aborted) return null;
    return { range: lspSpan(global.selection), placeholder: global.target.name };
  }
  if (context.files.readOnly(context.fileId)) return null;
  const result = await context.service.rename(context.fileId, enginePosition(position), context.profile, undefined, current);
  return result ? { range: lspSpan(result.selection), placeholder: result.name } : null;
}

export async function rename(context: DocumentContext, uri: string, version: number, position: Position, newName: string,
  versioned: boolean, current: () => boolean): Promise<WorkspaceEdit | null> {
  if (context.files.readOnly(context.fileId)) return null;
  const result = await context.service.rename(context.fileId, enginePosition(position), context.profile, newName, current);
  if (!result) return null;
  const edits = result.locations.map((span) => ({ range: lspSpan(span), newText: newName }));
  return versioned ? { documentChanges: [{ textDocument: { uri, version }, edits }] } : { changes: { [uri]: edits } };
}

type RenameDocument = { uri: string; version: number; getText(): string };
type RenameDocuments = { all(): RenameDocument[]; get(uri: string): RenameDocument | undefined };

export async function renameAcrossFiles(analyses: ProjectAnalyses, context: DocumentContext, uri: string, position: Position,
  newName: string, documents: RenameDocuments, versioned: boolean, signal: AbortSignal, current: () => boolean,
): Promise<WorkspaceEdit | null> {
  const origin = documents.get(uri);
  if (!origin || !current()) return null;
  const global = await context.service.projectRenameTarget(context.fileId, enginePosition(position), context.profile, current);
  if (!global) return current() ? rename(context, uri, origin.version, position, newName, versioned, current) : null;
  const scope = analyses.indexScopes().find(({ root }) => root === context.project.root);
  if (!versioned || !scope?.signal || !current()) return null;
  const open = new Map<string, { uri: string; version: number; text: string | null }>();
  for (const document of documents.all()) {
    if (!document.uri.startsWith("file:")) continue;
    const id = context.files.fileIdOf(fileURLToPath(document.uri));
    if (!id) continue;
    open.set(id, { uri: document.uri, version: document.version, text: normalizedSource(document.getText()) });
  }
  const result = await analyses.searchIndex(scope, {
    kind: "rename", target: global.target, newName, openDocuments: context.service.snapshotOpenDocuments(),
  }, signal);
  if (result?.kind !== "rename" || !result.files?.length) return null;
  const host = diskProjectHost(context.files);
  const documentChanges: NonNullable<WorkspaceEdit["documentChanges"]> = [];
  for (const { fileId, text, locations } of result.files) {
    if (!current() || scope.signal.aborted || !await context.files.writableSource(fileId)) return null;
    const buffer = open.get(fileId);
    const address = buffer?.uri ?? fileUri(context.files, fileId);
    if (!address || !analyses.hasSingleProjectFile(address, context.project.root)) return null;
    const live = documents.get(address);
    if (buffer) {
      if (live?.version !== buffer.version || normalizedSource(live.getText()) !== text || buffer.text !== text) return null;
    } else if (live || normalizedSource(await host.fetchSource(fileId)) !== text) {
      return null;
    }
    documentChanges.push({ textDocument: { uri: address, version: buffer?.version ?? null },
      edits: locations.map((span) => ({ range: lspSpan(span), newText: newName })) });
  }
  return current() && !scope.signal.aborted ? { documentChanges } : null;
}

type CallOrigin = { uri: string; position: Position; version: number };
type Node = { name: string; selection: FileSpan; body: FileSpan };

export function callOrigin(item: CallHierarchyItem): CallOrigin | null {
  const data = item.data as Partial<CallOrigin> | undefined;
  return typeof data?.uri === "string" && typeof data.version === "number" && Number.isInteger(data.position?.line)
    && Number.isInteger(data.position?.character) ? data as CallOrigin : null;
}

function lspNode(context: DocumentContext, node: Node, origin: CallOrigin): CallHierarchyItem | null {
  const uri = fileUri(context.files, node.selection.fileId);
  return uri ? { name: node.name, kind: SymbolKind.Function, uri, range: lspSpan(node.body),
    selectionRange: lspSpan(node.selection), data: origin } : null;
}

export async function prepareCalls(context: DocumentContext, origin: CallOrigin, current: () => boolean) {
  const graph = await context.service.callHierarchy(context.fileId, enginePosition(origin.position), context.profile, "prepare", undefined, current);
  const node = graph && lspNode(context, graph.node, origin);
  return node ? [node] : [];
}

export async function callEdges(context: DocumentContext, origin: CallOrigin, item: CallHierarchyItem,
  direction: "incoming" | "outgoing", current: () => boolean) {
  if (!item.uri.startsWith("file:")) return [];
  const fileId = context.files.fileIdOf(fileURLToPath(item.uri));
  if (!fileId) return [];
  const graph = await context.service.callHierarchy(context.fileId, enginePosition(origin.position), context.profile, direction,
    { fileId, at: enginePosition(item.selectionRange.start) }, current);
  if (!graph || graph.node.name !== item.name) return [];
  return graph.edges.flatMap((edge) => {
    const node = lspNode(context, edge.node, origin);
    return node ? [{ node, fromRanges: edge.sites.map(lspSpan) }] : [];
  });
}
