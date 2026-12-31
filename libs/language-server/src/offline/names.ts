// What a name of the project is, where it is used and what renaming it takes.
import { ResponseError, type WorkspaceEdit } from "vscode-languageserver/node";
import { SourceFile } from "@clerin/shader-engine/text/source-file";
import { describeBuiltin } from "@clerin/shader-engine/services/builtin-hover";
import { renameAcrossFiles, type RenameDocuments } from "../features/editing";
import { renameKeyword } from "../features/keyword-rename";
import { projectReferences } from "../features/project-search";
import type { IndexedDefinition } from "../indexing/symbol-search";
import { documentPath } from "../project/graph-shaders";
import type { IndexScope } from "../project/project-indexing";
import { normalizedSource } from "../project/project-files";
import { declarationAt } from "./declaration-text";
import type { OpenedProject } from "./opened-project";
import type { Gap, NameUse, RenameAnswer, RenameEdit, SymbolAnswer, SymbolDefinition, UsesAnswer } from "./types";

const NEVER = new AbortController().signal;
const always = () => true;
const position = ({ line, col }: { line: number; col: number }) => ({ line: line - 1, character: col - 1 });
/** Those whose code says more than their title: what is in them. */
const WITH_MEMBERS = new Set(["struct", "cbuffer"]);
const MAX_CODE_LINES = 60;

class Lines {
  private readonly files = new Map<string, SourceFile | null>();
  private readonly opened: OpenedProject;

  constructor(opened: OpenedProject) {
    this.opened = opened;
  }

  file(fileId: string): SourceFile | null {
    let file = this.files.get(fileId);
    if (file === undefined) {
      const text = normalizedSource(this.opened.text(fileId));
      this.files.set(fileId, file = text === null ? null : new SourceFile(fileId, text));
    }
    return file;
  }

  at(fileId: string, line: number): string {
    return this.file(fileId)?.lineText(line).trim() ?? "";
  }
}

async function definitionsOf(opened: OpenedProject, scope: IndexScope, name: string): Promise<IndexedDefinition[]> {
  const found = await opened.analyses.searchIndex(scope, { kind: "symbol", name }, NEVER);
  return found?.kind === "symbol" ? found.definitions : [];
}

function toDefinition(opened: OpenedProject, lines: Lines, { fileId, line, col, kind, title, about, comment, code }: IndexedDefinition): SymbolDefinition {
  const file = WITH_MEMBERS.has(kind) ? lines.file(fileId) : null;
  const text = code ?? (file && declarationAt(file, line)?.text) ?? null;
  const cut = text?.split("\n");
  return { ...opened.place(fileId, line, col), kind, title, about: about ?? comment, code: cut && cut.length > MAX_CODE_LINES ? [...cut.slice(0, MAX_CODE_LINES), "…"].join("\n") : text };
}

/** Null without an index. */
export async function describeSymbol(opened: OpenedProject, name: string): Promise<SymbolAnswer | null> {
  const scope = opened.analyses.indexScope(opened.project.root);
  if (!scope?.signal) return null;
  const lines = new Lines(opened);
  const help = await opened.analyses.searchIndex(scope, { kind: "symbolHelp", name }, NEVER);
  const { instead, similar } = help?.kind === "symbolHelp" ? help : { instead: [], similar: [] };
  const included = await opened.analyses.searchIndex(scope, { kind: "includeSet", name }, NEVER);
  const firstOf = async (names: readonly string[]) => (await Promise.all(names.map(async (other): Promise<SymbolDefinition[]> => {
    const [first] = await definitionsOf(opened, scope, other);
    const language = first ? null : describeBuiltin(other, undefined, true);
    return first ? [{ ...toDefinition(opened, lines, first), code: null }]
      : [{ file: "", path: null, line: 0, column: 0, kind: "language", title: language?.title ?? other, about: language?.doc ?? null, code: null }];
  }))).flat();
  const builtin = describeBuiltin(name, undefined, true);
  return {
    name, include: included?.kind === "includeSet" ? included.set : null,
    definitions: (await definitionsOf(opened, scope, name)).map((found) => toDefinition(opened, lines, found)),
    builtin: builtin && { titles: builtin.overloads?.map(({ title }) => title) ?? [builtin.title], about: builtin.doc ?? null, page: builtin.page ?? null },
    instead: await firstOf(instead), similar: builtin ? [] : await firstOf(similar),
  };
}

/** `within`: the file that declares it, for a name that several do. Null without an index. */
export async function findUses(opened: OpenedProject, name: string, within: string | null): Promise<UsesAnswer | null> {
  const { analyses, files, project: { root } } = opened;
  const scope = analyses.indexScope(root);
  if (!scope?.signal) return null;
  const lines = new Lines(opened);
  const use = (fileId: string, line: number, column: number, declaration: boolean, sure: boolean): NameUse =>
    ({ ...opened.place(fileId, line, column), text: lines.at(fileId, line), declaration, sure });
  const named = within ? null : await analyses.searchIndex(scope, { kind: "nameUses", action: "named", name }, NEVER);
  if (named?.kind === "nameUses" && named.of) {
    return { name, kind: named.of, notChecked: [], uses: (named.places ?? []).map(({ fileId, line, col, declaration, unsure }) => use(fileId, line, col, declaration === true, !unsure)) };
  }
  const definition = (await definitionsOf(opened, scope, name)).find(({ fileId }) => !within || fileId === within);
  if (!definition) return { name, kind: null, uses: [], notChecked: [] };
  const at = position(definition);
  const found = await opened.withDocument(definition.fileId, (uri) => projectReferences(analyses, uri, at, true, NEVER, always));
  const notChecked: Gap[] = found?.scope && found.scope.state !== "ready"
    ? [{ what: `some uses of ${name}`, why: `${found.scope.checked} of ${found.scope.total ?? "all"} programs that could use it were searched to the end` }] : [];
  return { name, kind: definition.kind, notChecked, uses: (found?.locations ?? []).flatMap(({ uri, range: { start } }) => {
    const fileId = files.fileIdOf(documentPath(uri) ?? "");
    return fileId ? [use(fileId, start.line + 1, start.character + 1, fileId === definition.fileId && start.line === at.line && start.character === at.character, true)] : [];
  }) };
}

/** The document that is open, as a rename asks for the editor's. */
const documentsWith = (uri: string, version: number, text: string): RenameDocuments => {
  const document = { uri, version, getText: () => text };
  return { all: () => [document], get: (asked) => (asked === uri ? document : undefined) };
};

function editsOf(opened: OpenedProject, lines: Lines, edit: WorkspaceEdit): RenameEdit[] {
  return (edit.documentChanges ?? []).flatMap((change) => {
    const fileId = "edits" in change ? opened.fileIdOf(documentPath(change.textDocument.uri) ?? "") : null;
    if (!fileId || !("edits" in change)) return [];
    return change.edits.flatMap((each) => ("newText" in each ? [{
      ...opened.place(fileId, each.range.start.line + 1, each.range.start.character + 1), endColumn: each.range.end.character + 1,
      text: lines.at(fileId, each.range.start.line + 1), newText: each.newText,
      sure: !("annotationId" in each) || edit.changeAnnotations?.[each.annotationId]?.needsConfirmation !== true,
    }] : []));
  });
}

/** What to change for another name. Nothing is changed. Null without an index. */
export async function planRename(opened: OpenedProject, name: string, newName: string, within: string | null): Promise<RenameAnswer | null> {
  const { analyses, files, project: { root } } = opened;
  const scope = analyses.indexScope(root);
  if (!scope?.signal) return null;
  const lines = new Lines(opened);
  const why: string[] = [];
  const named = await analyses.searchIndex(scope, { kind: "nameUses", action: "named", name }, NEVER);
  const ofName = named?.kind === "nameUses" && named.of ? named : null;
  const kind = ofName?.of ?? null;
  const declarations = ofName ? (ofName.declarations ?? []).map(({ at }) => ({ ...at, kind: kind! })) : await definitionsOf(opened, scope, name);
  const own = declarations.filter(({ fileId }) => !files.readOnly(fileId) && (!within || fileId === within));
  const answer: RenameAnswer = { name, newName, kind: kind ?? own[0]?.kind ?? null, complete: false, why, edits: [] };
  if (!own.length) {
    why.push(declarations.length ? `${name} is declared in ${declarations[0].fileId}, which is not the project's to change` : `the project declares no ${name}`);
    return answer;
  }
  const others = [...new Set(own.map(({ fileId }) => fileId))].slice(1);
  const at = position(own[0]);
  const edit = await opened.withContext(own[0].fileId, async (context, uri, text, version): Promise<WorkspaceEdit | null> => {
    const documents = documentsWith(uri, version, text);
    try {
      return kind === "keyword" ? await renameKeyword(analyses, uri, at, newName, documents, { versioned: true, annotations: true, warn: (said) => why.push(...said.split("\n")) }, NEVER, always) ?? null
        : await renameAcrossFiles(analyses, context, uri, at, newName, documents, true, NEVER, always);
    } catch (error) {
      if (!(error instanceof ResponseError)) throw error;
      why.push(error.message);
      return null;
    }
  });
  if (edit) {
    const edits = editsOf(opened, lines, edit);
    // The rename of a variable follows one declaration, and a keyword's all of them.
    const left = kind === "keyword" ? [] : others.filter((fileId) => !edits.some(({ file }) => file === fileId));
    if (left.length) why.push(`${left.join(", ")} declares another ${name}, which stays`);
    return { ...answer, complete: true, edits };
  }
  if (!why.length) why.push(`not every use of ${name} could be confirmed`);
  if (kind === "property") why.push("scenes, prefabs and animations are not searched, and can keep a value by this name");
  const uses = await findUses(opened, name, within);
  const writable = (uses?.uses ?? []).filter(({ file }) => !files.readOnly(file));
  return { ...answer, edits: writable.map(({ declaration: _, ...use }) => ({ ...use, endColumn: use.column + name.length, newText: newName })) };
}
