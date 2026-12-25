import { LSPErrorCodes, ResponseError, type ChangeAnnotation, type Position, type WorkspaceEdit } from "vscode-languageserver/node";
import { message, type Message } from "@clerin/shader-engine/text/message";
import type { KeywordEditGroup } from "../indexing/keyword-rename";
import { hasCompletePackages } from "../indexing/shader-name-query";
import { messageText } from "../messages";
import type { ProjectAnalyses } from "../project/project-analyses";
import { captureEditBuffers, versionedProjectEdit, type RenameDocuments } from "./editing";
import { enginePosition, lspRange } from "./positions";

/** A client without a preview of the groups gets only those that are sure. */
export type RenameClient = { versioned: boolean; annotations: boolean; warn(text: string): void };

const MAX_WARNINGS = 5;
/** Unity reads a file it did not write over what it has not saved. */
const LOSES_UNSAVED = message("rename.saveFirst");
const GROUPS: Record<KeywordEditGroup, { label: Message; description?: Message; ask: boolean }> = {
  shaders: { label: message("rename.groupShaders"), ask: false },
  scripts: { label: message("rename.groupScripts"), ask: false },
  otherScripts: { label: message("rename.groupOtherScripts"), description: message("rename.unknownShader"), ask: true },
  variants: { label: message("rename.groupVariants"), ask: false },
  materials: { label: message("rename.groupMaterials"), description: LOSES_UNSAVED, ask: true },
  embedded: { label: message("rename.groupEmbedded"), description: LOSES_UNSAVED, ask: true },
};

const refuse = (reason: Message) => new ResponseError(LSPErrorCodes.RequestFailed, messageText(reason));

/** Whether the line names a keyword at the column by itself, for a project whose shaders are not known yet. */
function writesKeyword(line: string, character: number): boolean {
  const directive = /^\s*#\s*pragma\s+(?:multi_compile|shader_feature|dynamic_branch)\w*\s+/.exec(line);
  if (directive) return character >= directive[0].length && /\w/.test(line.slice(Math.max(0, character - 1), character + 1));
  return [...line.matchAll(/\[\s*(?:Toggle|ToggleOff)\s*\(([^)]*)\)/g)].some(({ 0: text, 1: name, index }) =>
    index + text.length - name.length - 1 <= character && character < index + text.length);
}

/** The keyword at the place; undefined where there is none, and an error that says why it cannot be renamed. */
async function keywordAt(analyses: ProjectAnalyses, uri: string, position: Position, newName: string | undefined,
  documents: RenameDocuments, versioned: boolean, signal: AbortSignal, current: () => boolean,
) {
  const context = await analyses.documentContext(uri, current);
  if (!context || !versioned || !current()) return undefined;
  const { project, fileId } = context;
  const scope = analyses.indexScope(project.root);
  const line = documents.get(uri)?.getText().split(/\r?\n/)[position.line] ?? "";
  if (!scope?.signal) {
    if (!writesKeyword(line, position.character)) return undefined;
    throw refuse(message(project.standalone ? "rename.needsProject" : !scope || scope.status === "off" || scope.status === "failed" ? "rename.noIndex" : "rename.needsIndex"));
  }
  const answer = await analyses.searchIndex(scope, { kind: "keywordRename", fileId, ...enginePosition(position), newName }, signal);
  if (!current() || scope.signal.aborted || answer?.kind !== "keywordRename" || !answer.found.site) return undefined;
  if (project.standalone) throw refuse(message("rename.needsProject"));
  if (!hasCompletePackages(project)) throw refuse(message("rename.needsPackages"));
  if (answer.found.heldBy) throw refuse(answer.found.heldBy);
  return { scope, found: answer.found };
}

export async function prepareKeyword(analyses: ProjectAnalyses, uri: string, position: Position, documents: RenameDocuments,
  versioned: boolean, signal: AbortSignal, current: () => boolean,
) {
  const keyword = await keywordAt(analyses, uri, position, undefined, documents, versioned, signal, current);
  return keyword && { range: lspRange(keyword.found.site!), placeholder: keyword.found.name! };
}

export async function renameKeyword(analyses: ProjectAnalyses, uri: string, position: Position, newName: string, documents: RenameDocuments,
  { versioned, annotations, warn }: RenameClient, signal: AbortSignal, current: () => boolean,
): Promise<WorkspaceEdit | null | undefined> {
  const keyword = await keywordAt(analyses, uri, position, newName, documents, versioned, signal, current);
  if (!keyword) return undefined;
  const { scope, found } = keyword;
  const buffers = captureEditBuffers(scope.files, documents);
  const groups = new Set<KeywordEditGroup>();
  const files = (found.files ?? []).map(({ fileId, text, edits }) => ({ fileId, text,
    edits: edits.filter(({ group }) => annotations || !GROUPS[group].ask).map(({ at, newText, group }) => {
      groups.add(group);
      return { range: lspRange(at), newText, ...(annotations ? { annotationId: group } : {}) };
    }) })).filter(({ edits }) => edits.length);
  if (!files.length) return null;
  const edit = await versionedProjectEdit(analyses, scope, documents, buffers, files, current);
  if (!edit) return null;
  const left = annotations ? [] : (found.files ?? []).filter(({ edits }) => edits.some(({ group }) => GROUPS[group].ask))
    .map(({ fileId }) => message("rename.leftUnsure", { name: found.name!, file: fileId }));
  const warnings = [...found.warnings ?? [], ...left].map(messageText);
  if (warnings.length) warn([...warnings.slice(0, MAX_WARNINGS), ...(warnings.length > MAX_WARNINGS ? [`+${warnings.length - MAX_WARNINGS}`] : [])].join("\n"));
  const changeAnnotations = Object.fromEntries([...groups].map((group): [string, ChangeAnnotation] => {
    const { label, description, ask } = GROUPS[group];
    return [group, { label: messageText(label), needsConfirmation: ask, ...(description ? { description: messageText(description) } : {}) }];
  }));
  return annotations ? { ...edit, changeAnnotations } : edit;
}
