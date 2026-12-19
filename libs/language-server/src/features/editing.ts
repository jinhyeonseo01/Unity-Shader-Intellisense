import { fileURLToPath } from "node:url";
import { SymbolKind, type CallHierarchyItem, type Position, type WorkspaceEdit } from "vscode-languageserver/node";
import type { FileSpan } from "@clerin/shader-engine/language-service/language-service";
import type { DocumentContext } from "../project/project-analyses";
import { enginePosition, fileUri, lspSpan } from "./positions";

export async function prepareRename(context: DocumentContext, position: Position, current: () => boolean) {
  const result = await context.service.rename(context.fileId, enginePosition(position), context.profile, undefined, current);
  return result ? { range: lspSpan(result.selection), placeholder: result.name } : null;
}

export async function rename(context: DocumentContext, uri: string, version: number, position: Position, newName: string,
  versioned: boolean, current: () => boolean): Promise<WorkspaceEdit | null> {
  const result = await context.service.rename(context.fileId, enginePosition(position), context.profile, newName, current);
  if (!result) return null;
  const edits = result.locations.map((span) => ({ range: lspSpan(span), newText: newName }));
  return versioned ? { documentChanges: [{ textDocument: { uri, version }, edits }] } : { changes: { [uri]: edits } };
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
