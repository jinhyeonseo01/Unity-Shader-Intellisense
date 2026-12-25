import { fileURLToPath } from "node:url";
import { LSPErrorCodes, ResponseError, SymbolKind, type CallHierarchyItem, type Position, type TextEdit, type WorkspaceEdit } from "vscode-languageserver/node";
import type { FileSpan } from "@clerin/shader-engine/language-service/locations";
import { message, type Message } from "@clerin/shader-engine/text/message";
import { messageText } from "../messages";
import type { DocumentContext, ProjectAnalyses } from "../project/project-analyses";
import type { IndexScope } from "../project/project-indexing";
import { diskProjectHost, isProjectIndexFile, normalizedSource, type ProjectFiles } from "../project/project-files";
import { enginePosition, fileUri, lspSpan } from "./positions";

/** An answer to a rename that the editor shows at the name. */
export const refuse = (reason: Message) => new ResponseError(LSPErrorCodes.RequestFailed, messageText(reason));

/** Why a rename that needs the project index cannot have it. */
export const indexMissing = ({ standalone }: DocumentContext["project"], scope: IndexScope | undefined): Message =>
  message(standalone ? "rename.needsProject" : !scope || scope.status === "off" || scope.status === "failed" ? "rename.noIndex" : "rename.needsIndex");

/** A rename edits what Unity compiles: a pass that is only assumed to include the header must not lead it to that pass's code. */
const withoutAssumedHost = (context: DocumentContext): DocumentContext =>
  context.profile.host?.assumed ? { ...context, profile: { ...context.profile, host: null } } : context;

export async function prepareRename(analyses: ProjectAnalyses, shown: DocumentContext, position: Position, versioned: boolean,
  current: () => boolean,
) {
  const context = withoutAssumedHost(shown);
  const global = await context.service.projectRenameTarget(context.fileId, enginePosition(position), context.profile, current);
  if (global) {
    const scope = analyses.indexScope(context.project.root);
    const { declaration: { fileId: declared }, name } = global.target;
    const declaration = fileUri(context.files, declared);
    const writable = await context.files.writableSource(declared);
    if (!versioned || !current()) return null;
    if (!writable) throw refuse(message("rename.declaredReadOnly", { name, file: declared }));
    if (!scope?.signal) throw refuse(indexMissing(context.project, scope));
    if (!declaration || !analyses.hasSingleProjectFile(declaration, context.project.root) || scope.signal.aborted) return null;
    return { range: lspSpan(global.selection), placeholder: global.target.name };
  }
  const result = await localRename(context, position, undefined, current);
  return result && { range: lspSpan(result.selection), placeholder: result.name };
}

/** The places of a name only this file uses; null where there is none, and an error that says why it cannot be renamed. */
async function localRename(context: DocumentContext, position: Position, newName: string | undefined, current: () => boolean) {
  const result = await context.service.rename(context.fileId, enginePosition(position), context.profile, newName, current);
  if (!result || !current()) return null;
  if ("refused" in result) throw refuse(result.refused);
  if (context.files.readOnly(context.fileId)) throw refuse(message("rename.declaredReadOnly", { name: result.name, file: context.fileId }));
  return result;
}

export async function rename(context: DocumentContext, uri: string, version: number, position: Position, newName: string,
  versioned: boolean, current: () => boolean): Promise<WorkspaceEdit | null> {
  const result = await localRename(context, position, newName, current);
  if (!result) return null;
  const edits = result.locations.map((span) => ({ range: lspSpan(span), newText: newName }));
  return versioned ? { documentChanges: [{ textDocument: { uri, version }, edits }] } : { changes: { [uri]: edits } };
}

type RenameDocument = { uri: string; version: number; getText(): string };
export type RenameDocuments = { all(): RenameDocument[]; get(uri: string): RenameDocument | undefined };
type OpenForEdit = Map<string, { uri: string; version: number; text: string }>;
type VersionedEdit = { fileId: string; text: string; edits: TextEdit[] };

export function captureEditBuffers(files: ProjectFiles, documents: RenameDocuments): OpenForEdit {
  const open: OpenForEdit = new Map();
  for (const document of documents.all()) {
    if (!document.uri.startsWith("file:") || !isProjectIndexFile(document.uri)) continue;
    const id = files.fileIdOf(fileURLToPath(document.uri));
    if (id) open.set(id, { uri: document.uri, version: document.version, text: normalizedSource(document.getText())! });
  }
  return open;
}

export async function renameAcrossFiles(analyses: ProjectAnalyses, shown: DocumentContext, uri: string, position: Position,
  newName: string, documents: RenameDocuments, versioned: boolean, signal: AbortSignal, current: () => boolean,
): Promise<WorkspaceEdit | null> {
  const context = withoutAssumedHost(shown);
  const origin = documents.get(uri);
  if (!origin || !current()) return null;
  const global = await context.service.projectRenameTarget(context.fileId, enginePosition(position), context.profile, current);
  if (!global) return current() ? rename(context, uri, origin.version, position, newName, versioned, current) : null;
  const scope = analyses.indexScope(context.project.root);
  if (!versioned || !scope?.signal || !current()) return null;
  const open = captureEditBuffers(context.files, documents);
  const result = await analyses.searchIndex(scope, {
    kind: "rename", target: global.target, newName, openDocuments: context.service.snapshotOpenDocuments(),
  }, signal);
  if (result?.kind !== "rename") return null;
  if (result.heldBy) throw refuse(result.heldBy);
  if (!result.files?.length) return null;
  return versionedProjectEdit(analyses, scope, documents, open,
    result.files.map(({ fileId, text, locations }) => ({ fileId, text,
      edits: locations.map((span) => ({ range: lspSpan(span), newText: newName })) })), current);
}

export async function versionedProjectEdit(analyses: ProjectAnalyses, scope: IndexScope, documents: RenameDocuments,
  open: OpenForEdit, files: VersionedEdit[], current: () => boolean,
): Promise<WorkspaceEdit | null> {
  const host = diskProjectHost(scope.files);
  const documentChanges: NonNullable<WorkspaceEdit["documentChanges"]> = [];
  for (const { fileId, text, edits } of files) {
    if (!current() || !scope.signal || scope.signal.aborted || !await scope.files.writableSource(fileId)) return null;
    const buffer = open.get(fileId);
    const address = buffer?.uri ?? fileUri(scope.files, fileId);
    if (!address || !analyses.hasSingleProjectFile(address, scope.root)) return null;
    const live = documents.get(address);
    if (buffer) {
      if (live?.version !== buffer.version || normalizedSource(live.getText()) !== text || buffer.text !== text) return null;
    } else if (live || normalizedSource(await host.fetchSource(fileId)) !== text) {
      return null;
    }
    documentChanges.push({ textDocument: { uri: address, version: buffer?.version ?? null }, edits });
  }
  return current() && scope.signal && !scope.signal.aborted ? { documentChanges } : null;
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
