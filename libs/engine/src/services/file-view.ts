// File view: the whole-file results of one analysis
// profile, built once and applied at once: semantic tokens, inactive ranges
// (lines) and inactive spans (dropped macro arguments). Both sources build it with the same projection, so a file looks
// the same whether its view comes from the Index v6 unit (default profile)
// or from a runtime analysis (any profile, workspace files).

import { defineNameOffsets, type UnitServices } from "./services";
import { SEMANTIC_TOKEN_MODIFIERS, SEMANTIC_TOKEN_TYPES, tokenTypeFor, type SemanticToken, type SemanticTokenType } from "./semantic-tokens";
import { codeLines } from "../text/code-lines";
import type { DroppedArg } from "../preprocess/preprocessor";
import type { SourceFile } from "../text/source-file";
import { isShaderFile, parseShaderLab } from "../shaderlab/shaderlab-parser";
import { passKey, shaderLineOwners, type PassId } from "../unit/unity-pass-unit";

/** The one semantic token legend; the editor registers it as is. */
export const SEMANTIC_LEGEND = { tokenTypes: SEMANTIC_TOKEN_TYPES, tokenModifiers: SEMANTIC_TOKEN_MODIFIERS } as const;

/**
 * Occurrence role codes, as stored in Index v6 unit rows. `off`: a macro name
 * in a conditional directive that the profile does not define. `unexpanded`:
 * a name in a macro body the unit never expands, linked by name
 * (binder.ts `bindBodyNames`); it is colored like a read.
 */
export const ROLE_CODE = { decl: 0, read: 1, write: 2, call: 3, type: 4, use: 5, condition: 6, off: 7, unexpanded: 8 } as const;

const DECLARATION = 1 << SEMANTIC_TOKEN_MODIFIERS.indexOf("declaration");
const INACTIVE = 1 << SEMANTIC_TOKEN_MODIFIERS.indexOf("inactive");
const DISABLED = 1 << SEMANTIC_TOKEN_MODIFIERS.indexOf("disabled");

export type InactiveRange = { startLine: number; endLine: number }; // 1-based, inclusive

/**
 * Characters of an active line that are not compiled: an argument that does
 * not survive the expansion of the function-like macro `macro`. 1-based,
 * end exclusive.
 *
 * `definition` is the `#define` of `macro` in effect (null when its file is
 * unknown), `emptyBody` whether that body is empty, and `otherLines` the other
 * `#define macro` lines of the same file (other branches of an `#if`).
 */
export type InactiveSpan = {
  startLine: number;
  startCol: number;
  endLine: number;
  endCol: number;
  macro: string;
  definition: { fileId: string; line: number } | null;
  emptyBody: boolean;
  otherLines: number[];
};

/** Index v6 form of an inactive span: [startLine, startCol, endLine, endCol, macro, definition fileId, definition line, empty body (0/1), other lines]. */
export type InactiveSpanRow = [number, number, number, number, string, string | null, number, number, number[]];

export const inactiveSpanRow = (s: InactiveSpan): InactiveSpanRow =>
  [s.startLine, s.startCol, s.endLine, s.endCol, s.macro, s.definition?.fileId ?? null, s.definition?.line ?? 0, s.emptyBody ? 1 : 0, s.otherLines];

const inactiveSpanOfRow = ([startLine, startCol, endLine, endCol, macro, defFileId, defLine, emptyBody, otherLines]: InactiveSpanRow): InactiveSpan =>
  ({ startLine, startCol, endLine, endCol, macro, definition: defFileId ? { fileId: defFileId, line: defLine } : null, emptyBody: emptyBody === 1, otherLines });

/** The inactive span of a dropped argument in `file`; `fileOf` finds the definition's file. */
export function inactiveSpanOf(file: SourceFile, d: DroppedArg, fileOf: (fileId: string) => SourceFile | null | undefined): InactiveSpan {
  const start = file.positionOf(d.start);
  const end = file.positionOf(d.end);
  const defFile = fileOf(d.definition.location.fileId);
  const defLine = defFile ? defFile.lineOf(d.definition.location.start) : 0;
  return {
    startLine: start.line,
    startCol: start.col,
    endLine: end.line,
    endCol: end.col,
    macro: d.macro,
    definition: defFile ? { fileId: defFile.fileId, line: defLine } : null,
    emptyBody: d.definition.body.length === 0,
    otherLines: defFile ? defineNameOffsets(defFile, d.macro).map((offset) => defFile.lineOf(offset)).filter((l) => l !== defLine) : [],
  };
}

/** A macro name a directive tests that the profile does not define and no declaration is known of: it has no symbol. */
export type UnknownMacroName = [line: number, col: number, length: number];

export type FileView = {
  fileId: string;
  tokens: SemanticToken[]; // sorted by position, one per position
  inactive: InactiveRange[]; // sorted, unique
  inactiveSpans: InactiveSpan[]; // sorted, unique
};

const spanKey = (s: InactiveSpan) => `${s.startLine}:${s.startCol}:${s.endLine}:${s.endCol}`;

/** Token of an identifier resolved to `symbolId`; null when its kind is not highlighted. */
export function projectOccurrence(symbolId: string, role: number): Pick<SemanticToken, "type" | "modifiers"> | null {
  const type = tokenTypeFor(symbolId);
  return type ? { type, modifiers: role === ROLE_CODE.decl ? DECLARATION : role === ROLE_CODE.off ? DISABLED : 0 } : null;
}

// [line, col, length, symbolId, role code]
type Row = [number, number, number, string, number];
type OccurrenceRole = keyof typeof ROLE_CODE;
type OccurrenceVisitor = (line: number, col: number, length: number, symbolId: string, role: OccurrenceRole, offset: number) => void;

/** For each unit, whether it answers for a line of the file: a line of a .shader is read as one pass, the shared ones as `view`. */
export function lineOwnership(file: SourceFile, view: PassId | null): (services: UnitServices) => (line: number) => boolean {
  let owners: ReadonlyMap<number, string> | null = null;
  return ({ unit: { program } }) => {
    if (!program?.pass || !isShaderFile(file.fileId)) return () => true;
    const lines = owners ??= shaderLineOwners(parseShaderLab(file), view);
    const own = passKey(program.pass);
    return (line) => (lines.get(line) ?? own) === own;
  };
}

/** Unmerged occurrences for one file, in the same order in both projections. */
export function visitUnitFileOccurrences(
  services: UnitServices, file: SourceFile, owned: (line: number) => boolean,
  identifier: OccurrenceVisitor, macro: OccurrenceVisitor,
): void {
  const { result, bound, bodyNames, macros } = services.unit;
  for (const occurrence of bound.occurrences) {
    const token = result.tokens[occurrence.token];
    if (token.fileId !== file.fileId) continue;
    const { line, col } = file.positionOf(token.start);
    if (owned(line)) identifier(line, col, token.end - token.start, occurrence.symbolId, occurrence.role, token.start);
  }
  for (const { location, symbolId } of bodyNames) {
    if (location.fileId !== file.fileId) continue;
    const { line, col } = file.positionOf(location.start);
    if (owned(line)) identifier(line, col, location.end - location.start, symbolId, "unexpanded", location.start);
  }
  for (const { location, symbolId, role } of macros.occurrences) {
    if (location.fileId !== file.fileId || !symbolId) continue;
    const { line, col } = file.positionOf(location.start);
    if (owned(line)) macro(line, col, location.end - location.start, symbolId, role, location.start);
  }
}

/** The file's macro names without a symbol. */
export function unknownMacroNames(services: UnitServices, file: SourceFile, owned: (line: number) => boolean): UnknownMacroName[] {
  const names: UnknownMacroName[] = [];
  for (const { location, symbolId, role } of services.unit.macros.occurrences) {
    if (symbolId || role !== "condition" || location.fileId !== file.fileId) continue;
    const { line, col } = file.positionOf(location.start);
    if (owned(line)) names.push([line, col, location.end - location.start]);
  }
  return names;
}

export function appendUnitFileInactive(
  services: UnitServices, file: SourceFile, owned: (line: number) => boolean, ranges: InactiveRange[], spans: InactiveSpan[],
): void {
  const { inactiveRanges, droppedArgs, files } = services.unit.result;
  for (const range of inactiveRanges.get(file.fileId) ?? []) ranges.push(...ownedRuns(range, owned));
  for (const arg of droppedArgs) {
    if (arg.fileId !== file.fileId) continue;
    const span = inactiveSpanOf(file, arg, (id) => files.get(id));
    if (owned(span.startLine)) spans.push(span);
  }
}

function buildView(fileId: string, rows: Row[], unknown: ReadonlyArray<[...UnknownMacroName, string?]>, inactive: InactiveRange[], spans: InactiveSpan[]): FileView {
  const tokens: SemanticToken[] = [];
  for (const [line, col, length, symbolId, role] of rows) {
    const projected = projectOccurrence(symbolId, role);
    if (projected) tokens.push({ line, col, length, ...projected });
  }
  for (const [line, col, length] of unknown) tokens.push({ line, col, length, type: "macro", modifiers: DISABLED });
  // Stable sort: at one position the row that came first wins.
  tokens.sort((a, b) => a.line - b.line || a.col - b.col);
  const unique = tokens.filter((t, i) => i === 0 || t.line !== tokens[i - 1].line || t.col !== tokens[i - 1].col);
  const ranges = [...new Map(inactive.map((r) => [`${r.startLine}:${r.endLine}`, r])).values()]
    .sort((a, b) => a.startLine - b.startLine || a.endLine - b.endLine);
  const inactiveSpans = [...new Map(spans.map((r) => [spanKey(r), r])).values()]
    .sort((a, b) => a.startLine - b.startLine || a.startCol - b.startCol || a.endLine - b.endLine || a.endCol - b.endCol);
  return { fileId, tokens: unique, inactive: ranges, inactiveSpans };
}

/**
 * View of `fileId` from the units it was analyzed in (one per pass of a
 * .shader with its own passes, else one). Each line of a .shader shows the
 * result of the one pass that owns it (`shaderLineOwners`): `view` for the
 * code it compiles, null for the auto pass. Identifier occurrences come
 * before macro occurrences, and earlier units before later ones.
 */
export function fileViewFromUnits(units: readonly UnitServices[], fileId: string, view: PassId | null = null): FileView {
  const identifiers: Row[] = [];
  const macros: Row[] = [];
  const unknown: UnknownMacroName[] = [];
  const inactive: InactiveRange[] = [];
  const spans: InactiveSpan[] = [];
  let ownership: ReturnType<typeof lineOwnership> | null = null;
  for (const services of units) {
    const file = services.unit.result.files.get(fileId);
    if (!file) continue;
    const owned = (ownership ??= lineOwnership(file, view))(services);
    visitUnitFileOccurrences(services, file, owned,
      (line, col, length, symbolId, role) => identifiers.push([line, col, length, symbolId, ROLE_CODE[role]]),
      (line, col, length, symbolId, role) => macros.push([line, col, length, symbolId, ROLE_CODE[role]]));
    unknown.push(...unknownMacroNames(services, file, owned));
    appendUnitFileInactive(services, file, owned, inactive, spans);
  }
  return buildView(fileId, [...identifiers, ...macros], unknown, inactive, spans);
}

/** The runs of `range` whose lines `owned` keeps. */
function ownedRuns(range: InactiveRange, owned: (line: number) => boolean): InactiveRange[] {
  const out: InactiveRange[] = [];
  let start: number | null = null;
  for (let line = range.startLine; line <= range.endLine + 1; line += 1) {
    if (line <= range.endLine && owned(line)) start ??= line;
    else if (start !== null) {
      out.push({ startLine: start, endLine: line - 1 });
      start = null;
    }
  }
  return out;
}

/** Index v6 unit rows (already narrowed to one profile) of a file. */
export type IndexUnitRows = {
  refs: string[];
  occurrences: Array<[number, number, number, number, number, string?]>; // line, col, length, refIndex, role, profile mask
  macroOccurrences: Array<[number, number, number, number, number, string?]>;
  unknownMacros?: Array<[...UnknownMacroName, string?]>; // the last: profile mask
  inactive?: Array<[number, number]>;
  inactiveSpans?: InactiveSpanRow[];
};

/** View of `fileId` from its Index v6 unit (default profile: the index stores that profile's inactive ranges and spans). */
export function fileViewFromIndexUnit(fileId: string, unit: IndexUnitRows): FileView {
  const rows = (list: IndexUnitRows["occurrences"]): Row[] => list.map(([line, col, length, ref, role]) => [line, col, length, unit.refs[ref], role]);
  const inactive = (unit.inactive ?? []).map(([startLine, endLine]) => ({ startLine, endLine }));
  const spans = (unit.inactiveSpans ?? []).map(inactiveSpanOfRow);
  return buildView(fileId, [...rows(unit.occurrences), ...rows(unit.macroOccurrences)], unit.unknownMacros ?? [], inactive, spans);
}

const byPosition = (a: SemanticToken, b: SemanticToken) => a.line - b.line || a.col - b.col;

/** The inactive span of `view` that holds (line, col), if any. */
export function inactiveSpanAt(view: Pick<FileView, "inactiveSpans">, line: number, col: number): InactiveSpan | null {
  return view.inactiveSpans.find((s) =>
    (line > s.startLine || (line === s.startLine && col >= s.startCol)) && (line < s.endLine || (line === s.endLine && col < s.endCol))) ?? null;
}

/**
 * Tokens of a view's inactive ranges and spans. The
 * view's profile does not parse that code, so its identifiers are colored
 * with the `inactive` modifier from, in order: (1) `otherProfiles`, the
 * file's Index v6 rows of every profile (the resolution of a profile where
 * the code is active); (2) `kindByName`, a name lookup (kind only, for code
 * no profile resolves and for workspace files). Never outside the inactive
 * ranges and spans, never where the view already has a token. On
 * preprocessor lines only (1)'s macro rows count: a conditional directive
 * nested in an inactive branch shows its macro names as another profile
 * resolves them; the name lookup skips those lines.
 */
export function inactiveRegionTokens(view: FileView, sources: {
  otherProfiles?: IndexUnitRows | null;
  text?: string | null;
  kindByName?: ReadonlyMap<string, SemanticTokenType>;
}): SemanticToken[] {
  if (view.inactive.length === 0 && view.inactiveSpans.length === 0) return [];
  const lines = new Set<number>();
  for (const r of view.inactive) for (let l = r.startLine; l <= r.endLine; l += 1) lines.add(l);
  const spanLines = new Set<number>();
  for (const s of view.inactiveSpans) for (let l = s.startLine; l <= s.endLine; l += 1) spanLines.add(l);
  // A word inside an inactive range, or wholly inside an inactive span.
  const inSpan = (line: number, col: number, length: number) => {
    const span = spanLines.has(line) ? inactiveSpanAt(view, line, col) : null;
    return !!span && span === inactiveSpanAt(view, line, col + length - 1);
  };
  const inside = (line: number, col: number, length: number) => lines.has(line) || inSpan(line, col, length);
  const taken = new Set(view.tokens.map((t) => `${t.line}:${t.col}`));
  const out = new Map<string, SemanticToken>();
  const add = (t: SemanticToken) => {
    const key = `${t.line}:${t.col}`;
    if (!taken.has(key) && !out.has(key)) out.set(key, t);
  };
  const code = sources.text ? codeLines(sources.text) : null;
  const isDirective = (line: number) => !!code && /^\s*#/.test(code[line - 1] ?? "");
  const unit = sources.otherProfiles;
  if (unit) {
    const rows = [...unit.occurrences.map((row) => ({ row, macro: false })), ...unit.macroOccurrences.map((row) => ({ row, macro: true }))];
    for (const { row: [line, col, length, ref, role], macro } of rows) {
      if (!inside(line, col, length) || (!macro && isDirective(line))) continue;
      const projected = projectOccurrence(unit.refs[ref], role);
      if (projected) add({ line, col, length, type: projected.type, modifiers: projected.modifiers | INACTIVE });
    }
  }
  const kindByName = sources.kindByName;
  if (code && kindByName && kindByName.size > 0) {
    for (const line of [...new Set([...lines, ...spanLines])].sort((a, b) => a - b)) {
      const text = code[line - 1];
      if (text === undefined || /^\s*#/.test(text)) continue;
      for (const m of text.matchAll(/[A-Za-z_][A-Za-z0-9_]*/g)) {
        const col = (m.index ?? 0) + 1;
        const type = kindByName.get(m[0]);
        if (type && inside(line, col, m[0].length)) add({ line, col, length: m[0].length, type, modifiers: INACTIVE });
      }
    }
  }
  return [...out.values()].sort(byPosition);
}

/**
 * Names in `text` whose every token in `tokens` has one type: a file's own
 * resolved names, for the name lookup of its inactive ranges.
 */
export function kindsOfResolvedNames(tokens: readonly SemanticToken[], text: string): Map<string, SemanticTokenType> {
  const lines = text.split(/\r?\n/);
  const kinds = new Map<string, SemanticTokenType | null>();
  for (const t of tokens) {
    const name = (lines[t.line - 1] ?? "").slice(t.col - 1, t.col - 1 + t.length);
    if (!name) continue;
    const seen = kinds.get(name);
    if (seen === undefined) kinds.set(name, t.type);
    else if (seen !== t.type) kinds.set(name, null);
  }
  return new Map([...kinds].filter((e): e is [string, SemanticTokenType] => e[1] !== null));
}
