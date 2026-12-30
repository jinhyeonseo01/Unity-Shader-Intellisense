import type { BoundSymbol, MacroSymbol } from "../bind/binder";
import { locationIn } from "../language-service/locations";
import { isShaderFile, parseShaderLab } from "../shaderlab/shaderlab-parser";
import {
  appendUnitFileInactive, inactiveSpanRow, ROLE_CODE, unitLineFilter, unknownMacroNames, visitUnitFileOccurrences,
  type InactiveRange, type InactiveSpan, type InactiveSpanRow, type UnknownMacroName,
} from "../services/file-view";
import { titleParams, type UnitServices } from "../services/services";
import { symbolTitle, type TitleParam } from "../services/symbol-title";
import type { Position, SourceFile } from "../text/source-file";
import { typeToString } from "../types/type";
import { shaderLineOwners } from "../unit/unity-pass-unit";

export type IndexSymbolRow = [
  id: string, kind: string, name: string, line: number, col: number, length: number, type: string | null,
  parameters: TitleParam[] | "(...)" | null, container: string | null,
  namePosition: [line: number, col: number, length: number, fileId?: string] | null,
];

type Declaration = [key: string, symbolId: string, row: IndexSymbolRow];
type Occurrence = [key: string, offset: number, line: number, col: number, length: number, symbolId: string, role: number];
type MacroOccurrence = {
  key: string;
  slot: number;
  row: [line: number, col: number, length: number];
  symbolId: string;
  role: number;
  decl: Declaration | null;
  external: [fileId: string, ...Declaration] | null;
};

export type UnitFileIndex = {
  symbols: Declaration[];
  occurrences: Occurrence[];
  macroOccurrences: MacroOccurrence[];
  unknownMacros: UnknownMacroName[];
  inactive: Array<[startLine: number, endLine: number]>;
  inactiveSpans: InactiveSpanRow[];
};

/** `title`: the declaration in one line, as `symbolTitle` makes it. */
export type UnitDeclaration = Position & { fileId: string; length: number; name: string; kind: string; title: string };

function macroSymbolRow(def: MacroSymbol, position: Position): IndexSymbolRow {
  return [def.id, def.directive ? "keyword" : "macro", def.name, position.line, position.col,
    def.location.end - def.location.start, def.directive, def.functionLike ? "(...)" : null, null, null];
}

function nameRow(services: UnitServices, symbol: BoundSymbol, fileId: string): IndexSymbolRow[9] {
  const name = services.nameLocation(symbol.declToken);
  if (name.fileId === symbol.location.fileId && name.start === symbol.location.start) return null;
  const position = services.unit.result.files.get(name.fileId)!.positionOf(name.start);
  const row: [number, number, number] = [position.line, position.col, name.end - name.start];
  return name.fileId === fileId ? row : [...row, name.fileId];
}

/** Collect the declarations used by project search, grouped by their owning source. */
export function collectUnitDeclarations(services: UnitServices): Map<string, UnitDeclaration[]> {
  const { bound, macros, program, result } = services.unit;
  const pass = program?.pass ?? null;
  const files = new Map<string, UnitDeclaration[]>();
  for (const id of result.files.keys()) if (!id.startsWith("<unity>/")) files.set(id, []);
  for (const symbol of bound.symbols.values()) {
    const { fileId, start, end } = symbol.location;
    const rows = files.get(fileId);
    if (!rows || symbol.container !== null) continue;
    const spelling = nameRow(services, symbol, fileId);
    const at = spelling ? { fileId: spelling[3] ?? fileId, line: spelling[0], col: spelling[1], length: spelling[2] }
      : locationIn(result.files.get(fileId)!, start, end);
    rows.push({ ...at, kind: symbol.kind, name: symbol.name,
      title: symbolTitle(symbol.kind, symbol.name, typeToString(symbol.type), symbol.params ? titleParams(symbol) : null).text });
  }
  const lineFilters = new Map<string, (line: number) => boolean>();
  for (const { location: { fileId, start }, role, symbolId } of macros.occurrences) {
    if (role !== "decl" || !symbolId) continue;
    const symbol = macros.symbols.get(symbolId);
    const rows = files.get(fileId);
    if (!rows || !symbol) continue;
    const file = result.files.get(fileId)!;
    const at = file.positionOf(start);
    if (pass && isShaderFile(fileId)) {
      let owned = lineFilters.get(fileId);
      if (!owned) {
        owned = unitLineFilter(pass, shaderLineOwners(parseShaderLab(file), null));
        lineFilters.set(fileId, owned);
      }
      if (!owned(at.line)) continue;
    }
    const kind = symbol.directive ? "keyword" : "macro";
    rows.push({ ...at, fileId, length: symbol.location.end - symbol.location.start, kind, name: symbol.name,
      title: symbolTitle(kind, symbol.name, symbol.directive, symbol.functionLike ? "(...)" : null).text });
  }
  return files;
}

/**
 * Project one analyzed unit onto one source file. A pass owns only part of a
 * .shader's file view. Keep every declaration, since its code may use a
 * symbol declared on a shared line owned by another pass.
 */
export function collectUnitFileIndex(
  services: UnitServices, file: SourceFile, sourceOf: (fileId: string) => SourceFile | null, includeInactive: boolean,
): UnitFileIndex {
  const { fileId } = file;
  const { bound, macros, program } = services.unit;
  const pass = program?.pass ?? null;
  const owners = pass && isShaderFile(fileId) ? shaderLineOwners(parseShaderLab(file), null) : null;
  const owned = unitLineFilter(pass, owners);
  const symbols: Declaration[] = [];
  for (const symbol of bound.symbols.values()) {
    if (symbol.location.fileId !== fileId) continue;
    const position = file.positionOf(symbol.location.start);
    const name = nameRow(services, symbol, fileId);
    // A profile whose macro writes the name elsewhere has a distinct declaration row.
    const key = `${symbol.id}|${symbol.location.start}${name ? `|${name.join(":")}` : ""}`;
    symbols.push([key, symbol.id, [symbol.id, symbol.kind, symbol.name, position.line, position.col,
      symbol.location.end - symbol.location.start, typeToString(symbol.type), symbol.params ? titleParams(symbol) : null,
      symbol.container, name]]);
  }
  const occurrences: Occurrence[] = [];
  const macroOccurrences: MacroOccurrence[] = [];
  visitUnitFileOccurrences(services, file, owned,
    (line, col, length, symbolId, role, offset) => {
      // Another profile may expand the same spelling into a read.
      const key = `${offset}|${symbolId}${role === "unexpanded" ? "|unexpanded" : ""}`;
      occurrences.push([key, offset, line, col, length, symbolId, ROLE_CODE[role]]);
    },
    (line, col, length, symbolId, role, offset) => {
      const def = macros.symbols.get(symbolId);
      // A keyword's use can be a condition in one profile and off in another.
      const entry: MacroOccurrence = {
        key: `${offset}|${symbolId}|${role}`,
        slot: offset,
        row: [line, col, length],
        symbolId,
        role: ROLE_CODE[role],
        decl: null,
        external: null,
      };
      if (role === "decl" && def) entry.decl = [`${def.id}|${offset}`, def.id, macroSymbolRow(def, { line, col })];
      if (def?.external) {
        const declaringFile = sourceOf(def.location.fileId);
        if (declaringFile) {
          entry.external = [def.location.fileId, `${def.id}|${def.location.start}`, def.id,
            macroSymbolRow(def, declaringFile.positionOf(def.location.start))];
        }
      }
      macroOccurrences.push(entry);
    });
  const inactive: InactiveRange[] = [];
  const spans: InactiveSpan[] = [];
  if (includeInactive) appendUnitFileInactive(services, file, owned, inactive, spans);
  return {
    symbols,
    occurrences,
    macroOccurrences,
    unknownMacros: unknownMacroNames(services, file, owned),
    inactive: inactive.map((range) => [range.startLine, range.endLine]),
    inactiveSpans: spans.map(inactiveSpanRow),
  };
}
