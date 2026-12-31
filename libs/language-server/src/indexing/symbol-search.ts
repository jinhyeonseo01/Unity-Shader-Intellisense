// The symbols of a project by name, kind, package, signature and description,
// from the rows of its index: a row for each name of a kind, and all the
// definitions of one name.
import { comparePackageOrder } from "@clerin/shader-engine/index/package-order";
import type { FileLocation } from "@clerin/shader-engine/language-service/locations";
import { fileIdRoot, isDeprecatedFile } from "@clerin/shader-engine/preprocess/include-resolver";
import { docCommentAbove, MAX_DOC_LINES } from "@clerin/shader-engine/text/doc-comment";
import { SYMBOL_KINDS, type SymbolKind, type SymbolSearch, type SymbolSearchParams, type UnityProject } from "../protocol";
import type { ProjectIndex } from "./project-index";
import { reviewedDescription } from "./symbol-description";

export type SymbolQuery = { kind: "symbolSearch"; search: Omit<SymbolSearchParams, "projectRoot"> } | { kind: "symbol"; name: string };
/** `about`: what the reviewed descriptions say. `comment`: what is written above it. `code`: a macro's directive as it is written. */
export type IndexedDefinition = FileLocation & { kind: SymbolKind; title: string; about: string | null; comment: string | null; code: string | null };
type IndexedSymbol = Omit<SymbolSearch["symbols"][number], "definitions"> & { definitions: IndexedDefinition[] };
export type SymbolQueryResult =
  | ({ kind: "symbolSearch"; incomplete: boolean; symbols: IndexedSymbol[] } & Pick<SymbolSearch, "total" | "unfiltered" | "places" | "kinds">)
  | { kind: "symbol"; incomplete: boolean; definitions: IndexedDefinition[] };

/** The definitions a row brings along; the others are asked for with its name. */
const ROW_DEFINITIONS = 4;
/** How many rows of a kind are listed when they are grouped by it. */
const GROUP_ROWS = 20;
const MAX_CODE_LINES = 12;

/** `aboutEnglish`: the English text of a translated `about`, which a search finds too. */
type Definition = FileLocation & { title: string; about: string | null; aboutEnglish: string | null; comment: string | null };
type Row = { name: string; lower: string; kind: SymbolKind; definitions: Definition[]; text: string };

const tables = new WeakMap<ProjectIndex, Row[]>();
const isKind = (kind: string): kind is SymbolKind => (SYMBOL_KINDS as readonly string[]).includes(kind);
const textOf = ({ observations: { sources, inventory } }: ProjectIndex, fileId: string) => sources.get(fileId) ?? inventory.get(fileId) ?? "";

function table(index: ProjectIndex, project: UnityProject): Row[] {
  const known = tables.get(index);
  if (known) return known;
  const rows = new Map<string, Row>();
  const read = new Set<unknown>();
  const found = new Set<string>();
  const lines = new Map<string, string[]>();
  for (const unit of index.units) for (const list of unit.files.values()) {
    if (read.has(list)) continue;
    read.add(list);
    for (const { fileId, line, col, length, name, kind, title } of list) {
      const key = `${fileId}|${line}|${col}|${kind}|${name}`;
      if (!name || !isKind(kind) || found.has(key)) continue;
      found.add(key);
      let text = lines.get(fileId);
      if (!text) lines.set(fileId, text = textOf(index, fileId).split("\n"));
      const from = Math.max(0, line - 2 - MAX_DOC_LINES);
      // What is written above a #pragma is about the lines that follow, not about one keyword.
      const comment = kind === "keyword" ? null : docCommentAbove(text.slice(from, line).join("\n"), line - from);
      const reviewed = reviewedDescription(kind, name, fileId);
      const id = `${kind}|${name}`;
      const row = rows.get(id) ?? { name, lower: name.toLowerCase(), kind, definitions: [], text: "" };
      row.definitions.push({ fileId, line, col, length, title, about: reviewed?.text ?? null, aboutEnglish: reviewed?.en ?? null, comment });
      rows.set(id, row);
    }
  }
  const own = (id: string) => id === "Assets" || project.packages?.some(({ name, readOnly }) => !readOnly && id === `Packages/${name}`) === true;
  const rank = new Map<string, boolean>();
  const isOwn = (fileId: string) => {
    const place = fileIdRoot(fileId);
    if (!rank.has(place)) rank.set(place, own(place));
    return rank.get(place)!;
  };
  // The project's own files first, then the packages in the order the lists of files have. Every pass declares its keywords, so they come after the code.
  const order = (a: FileLocation, b: FileLocation) => Number(isOwn(b.fileId)) - Number(isOwn(a.fileId)) || comparePackageOrder(a.fileId, b.fileId);
  const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  const all = [...rows.values()];
  for (const row of all) {
    row.definitions.sort((a, b) => order(a, b) || Number(isDeprecatedFile(a.fileId)) - Number(isDeprecatedFile(b.fileId)) || compare(a.fileId, b.fileId) || a.line - b.line || a.col - b.col);
    row.text = [row.name, row.kind, ...new Set(row.definitions.flatMap(({ fileId, title, about, aboutEnglish, comment }) => [fileId, title, about ?? "", aboutEnglish ?? "", comment ?? ""]))].join("\n").toLowerCase();
  }
  all.sort((a, b) => Number(a.kind === "keyword") - Number(b.kind === "keyword") || order(a.definitions[0], b.definitions[0]) || compare(a.lower, b.lower) || kindRank(a) - kindRank(b) || compare(a.name, b.name));
  tables.set(index, all);
  return all;
}

/** Every name the project's shader files declare. */
export const symbolNames = (index: ProjectIndex, project: UnityProject): ReadonlySet<string> => new Set(table(index, project).map(({ name }) => name));

/** Names first: the same, then those that start with the words, then those that have them. */
function nameRank({ name, lower }: Row, query: string, words: readonly string[]): number {
  if (name === query) return 0;
  const wanted = query.toLowerCase();
  if (lower === wanted) return 1;
  if (lower.startsWith(wanted)) return 2;
  if (lower.includes(wanted)) return 3;
  return words.every((word) => lower.includes(word)) ? 4 : 5;
}

function counted<T extends string>(rows: readonly Row[], of: (row: Row) => Iterable<T>): { id: T; count: number }[] {
  const counts = new Map<T, number>();
  for (const row of rows) for (const id of of(row)) counts.set(id, (counts.get(id) ?? 0) + 1);
  return [...counts].map(([id, count]) => ({ id, count }));
}

const kindRank = ({ kind }: { kind: SymbolKind }) => SYMBOL_KINDS.indexOf(kind);
const placesOf = ({ definitions }: Row) => new Set(definitions.map(({ fileId }) => fileIdRoot(fileId)));

function searchSymbols(index: ProjectIndex, project: UnityProject, { query, places, kinds, byKind, limit }: Omit<SymbolSearchParams, "projectRoot">): SymbolQueryResult {
  const wanted = query.trim();
  const words = wanted.toLowerCase().split(/\s+/).filter(Boolean);
  const matching = table(index, project).filter(({ text }) => words.every((word) => text.includes(word)));
  const inPlaces = (row: Row) => !places.length || row.definitions.some(({ fileId }) => places.includes(fileIdRoot(fileId)));
  const inKinds = ({ kind }: Row) => !kinds.length || kinds.includes(kind);
  const found = matching.filter((row) => inPlaces(row) && inKinds(row));
  const ranks = new Map(found.map((row) => [row, wanted ? nameRank(row, wanted, words) : 0]));
  // A stable sort: rows of a rank stay in the table's order.
  found.sort((a, b) => (byKind ? kindRank(a) - kindRank(b) : 0) || ranks.get(a)! - ranks.get(b)!);
  const listed = new Map<SymbolKind, number>();
  const perKind = byKind && kinds.length !== 1 ? GROUP_ROWS : Infinity;
  const shown = found.filter(({ kind }) => {
    const count = listed.get(kind) ?? 0;
    listed.set(kind, count + 1);
    return count < perKind;
  }).slice(0, limit);
  return {
    kind: "symbolSearch", incomplete: index.unreadableFiles.length > 0, total: found.length, unfiltered: matching.length,
    places: counted(matching.filter(inKinds), placesOf).sort((a, b) => Number(b.id === "Assets") - Number(a.id === "Assets") || comparePackageOrder(a.id, b.id) || (a.id < b.id ? -1 : 1)),
    kinds: counted(matching.filter(inPlaces), ({ kind }) => [kind]).sort((a, b) => kindRank({ kind: a.id }) - kindRank({ kind: b.id })),
    symbols: shown.map((row) => {
      const definitions = row.definitions.filter(({ fileId }) => !places.length || places.includes(fileIdRoot(fileId)));
      const said = definitions.find(({ about, comment }) => about ?? comment);
      return { name: row.name, kind: row.kind, count: definitions.length, about: said?.about ?? said?.comment ?? null,
        definitions: definitions.slice(0, ROW_DEFINITIONS).map((definition) => ({ ...definition, kind: row.kind, code: null })) };
    }),
  };
}

/** A directive with the lines it goes on in. */
function directive(text: string, line: number): string {
  const lines = text.split("\n");
  let end = line - 1;
  while (lines[end]?.trimEnd().endsWith("\\") && end + 1 < lines.length) end++;
  const code = lines.slice(line - 1, Math.min(end + 1, line - 1 + MAX_CODE_LINES));
  return [...code, ...(end + 1 - line >= MAX_CODE_LINES ? ["…"] : [])].join("\n").trim();
}

export function symbolQuery(index: ProjectIndex, project: UnityProject, query: SymbolQuery): SymbolQueryResult {
  if (query.kind === "symbolSearch") return searchSymbols(index, project, query.search);
  const rows = table(index, project).filter(({ name }) => name === query.name).sort((a, b) => kindRank(a) - kindRank(b));
  return { kind: "symbol", incomplete: index.unreadableFiles.length > 0, definitions: rows.flatMap(({ kind, definitions }) =>
    definitions.map((definition) => ({ ...definition, kind, code: kind === "macro" ? directive(textOf(index, definition.fileId), definition.line) : null }))) };
}
