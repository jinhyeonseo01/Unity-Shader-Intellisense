// Position-based language services over one analyzed unit:
// definition, references, hover, and the inactive-branch notice.
// Positions are (fileId, offset) in original source text.

import { takePreprocessPrefix, type Location, type PreprocessResult } from "../preprocess/preprocessor";
import type { NameFacts } from "./described-symbols";
import { symbolTitle, type SymbolTitle, type TitleParam, type TitleSpan } from "./symbol-title";
import type { TranslationUnitAst } from "../hlsl/ast";
import { isDeprecatedFile } from "../preprocess/include-resolver";
import type { SourceFile } from "../text/source-file";
import { bindBodyNames, bindMacros, bindUnit, tokenLocation, visibleSymbols, type BindResult, type BodyNameOccurrence, type BoundSymbol, type MacroSymbol } from "../bind/binder";
import type { MacroDeclarationTable } from "../profile/macro-declarations";
import { parseHlsl, takeParsedPrefix } from "../hlsl/parser";
import { finishCooperatively, finishSteps } from "../unit/analysis-steps";
import type { PassId, UnityStage } from "../unit/unity-pass-unit";
import { typeToString, type Type } from "../types/type";
import { docCommentAbove } from "../text/doc-comment";

/** `property`: a variable that a material property of the same name sets. */
export type ReferenceTarget = { key: string; fileId: string; name: string; kind: "hlsl" | "macro" | "keyword"; property?: boolean };

function referenceTarget(kind: ReferenceTarget["kind"], name: string, at: Location, detail?: unknown): ReferenceTarget {
  return { kind, name, fileId: at.fileId, key: JSON.stringify([kind, name, at.fileId, at.start, at.end, detail]) };
}

const defineNamesCache = new WeakMap<SourceFile, Map<string, number[]>>();
/**
 * Where `file` names `name` in a `#define`, as offsets, in any branch:
 * read from the text, since the branches a profile skips are not parsed.
 */
export function defineNameOffsets(file: SourceFile, name: string): number[] {
  let byName = defineNamesCache.get(file);
  if (!byName) defineNamesCache.set(file, (byName = new Map()));
  let offsets = byName.get(name);
  if (!offsets) {
    offsets = [...file.text.matchAll(new RegExp(String.raw`^[ \t]*#[ \t]*define[ \t]+(?=${name}\b)`, "gm"))].map((m) => m.index + m[0].length);
    byName.set(name, offsets);
  }
  return offsets;
}

export type AnalyzedUnit = {
  result: PreprocessResult;
  ast: TranslationUnitAst;
  bound: BindResult;
  macros: ReturnType<typeof bindMacros>;
  bodyNames: BodyNameOccurrence[]; // names of replacement lists the unit never expands
  rayTracing: boolean;
  program: UnitProgram | null; // null for a header read alone
};

/**
 * What Unity compiles as a unit. `fileId`: the .shader, or the file that is a
 * program by itself. `pass`: the pass or the kernel; null for a program that
 * has neither. `stage`: the one the code is read as. `kernels`: those of a
 * compute shader that compile the same code.
 */
export type UnitProgram = { fileId: string; pass: PassId | null; stage: UnityStage; kernels: readonly string[] };

// `bodySymbolId`: a name in a body the unit never expands (bindBodyNames).
type Entry = { start: number; end: number; token?: number; macroSymbolId?: string | null; off?: boolean; bodySymbolId?: string };

/** `name`: the declared one. `titleTypes`: where the types are in `title`. `doc`: the comment above the
 *  declaration. `overloads`: every overload's title when a function has more
 *  than one, `overloadIndex` the hovered one.
 *  `unexpanded`: a name in a macro body the unit never expands, linked by name. */
export type HoverInfo = NameFacts & {
  title: string;
  titleTypes: TitleSpan[];
  type: string | null;
  location: Location | null;
  overloads?: Array<{ title: string; titleTypes: TitleSpan[] }>;
  overloadIndex?: number;
  off?: boolean;
  unexpanded?: boolean;
};

/**
 * The functions named `name`, one per parameter list: a prototype and its
 * definition are one, and the definition stands for both (its parameter names).
 */
export function functionOverloads(symbols: Iterable<BoundSymbol>, name: string): BoundSymbol[] {
  const byKey = new Map<string, BoundSymbol>();
  for (const s of symbols) {
    if (s.kind !== "function" || s.name !== name || !s.params) continue;
    const key = s.params.types.map((t) => t.key).join(",");
    const known = byKey.get(key);
    if (!known || (known.prototype && !s.prototype)) byKey.set(key, s);
  }
  return [...byKey.values()];
}

/**
 * Lower for the declaration that stands for a function's name where only one
 * is shown: a definition before a prototype, then one that is not deprecated.
 * URP's main headers begin with their *.deprecated.hlsl, so that one's come first.
 */
export const declarationRank = (s: BoundSymbol): number => (s.prototype ? 2 : 0) + Number(isDeprecatedFile(s.location.fileId));

/** A function's parameters as its title shows them (labels and where their types are). */
export function titleParams(s: BoundSymbol): TitleParam[] {
  return (s.params?.labels ?? []).map((label, i) => [label, ...s.params!.labelTypes[i]]);
}

/** A function as hover shows it: `half3 MixFog(half3 fragColor, half fogFactor)`. */
function functionTitle(s: BoundSymbol): SymbolTitle {
  return symbolTitle("function", s.name, typeToString(s.type), titleParams(s));
}

export class UnitServices {
  readonly unit: AnalyzedUnit;
  private readonly byFile = new Map<string, Entry[]>();
  private readonly occurrenceByToken = new Map<number, string>();
  private readonly referencesBySymbol = new Map<string, number[]>();
  private readonly bodyNamesBySymbol = new Map<string, Location[]>();
  // Each file's tokens in the unit (at their macro invocation when expanded), by position.
  private readonly tokensByFile = new Map<string, Array<{ start: number; token: number }>>();

  constructor(unit: AnalyzedUnit) {
    this.unit = unit;
    const tokens = unit.result.tokens;
    for (const o of unit.bound.occurrences) {
      if (!this.occurrenceByToken.has(o.token) || o.role !== "type") this.occurrenceByToken.set(o.token, o.symbolId);
      const list = this.referencesBySymbol.get(o.symbolId) ?? [];
      list.push(o.token);
      this.referencesBySymbol.set(o.symbolId, list);
    }
    const seen = new Set<string>();
    const add = (fileId: string, entry: Entry) => {
      const key = `${fileId}:${entry.start}`;
      if (seen.has(key)) return;
      seen.add(key);
      const list = this.byFile.get(fileId) ?? [];
      list.push(entry);
      this.byFile.set(fileId, list);
    };
    // Macro names first: a macro invocation's name is not an output token.
    for (const o of unit.macros.occurrences) add(o.location.fileId, { start: o.location.start, end: o.location.end, macroSymbolId: o.symbolId, off: o.role === "off" });
    // Identifier tokens at their spelling position (macro arguments included).
    tokens.forEach((t, i) => {
      if (t.kind !== "identifier" || !this.occurrenceByToken.has(i) && !unit.bound.tokenTypes.has(i)) return;
      add(t.fileId, { start: t.start, end: t.end, token: i });
    });
    for (const o of unit.bodyNames) {
      add(o.location.fileId, { start: o.location.start, end: o.location.end, bodySymbolId: o.symbolId });
      const list = this.bodyNamesBySymbol.get(o.symbolId) ?? [];
      list.push(o.location);
      this.bodyNamesBySymbol.set(o.symbolId, list);
    }
    for (const list of this.byFile.values()) list.sort((a, b) => a.start - b.start);
  }

  /** `declarations`: the package sources' macro declaration sites (macro-declarations.ts). */
  static analyze(result: PreprocessResult, declarations?: MacroDeclarationTable | null, program: UnitProgram | null = null): UnitServices {
    return finishSteps(UnitServices.analyzeSteps(result, declarations, program));
  }

  static async analyzeCooperatively(
    result: PreprocessResult, declarations: MacroDeclarationTable | null, program: UnitProgram | null,
    yieldAnalysis: () => Promise<void>, cancelled: () => boolean,
  ): Promise<UnitServices | null> {
    return finishCooperatively(UnitServices.analyzeSteps(result, declarations, program), yieldAnalysis, cancelled);
  }

  private static *analyzeSteps(
    result: PreprocessResult, declarations: MacroDeclarationTable | null | undefined, program: UnitProgram | null,
  ): Generator<void, UnitServices> {
    yield;
    const ast = parseHlsl(result.tokens, [], takePreprocessPrefix(result));
    yield;
    const rayTracing = result.finalMacros.has("SHADER_STAGE_RAY_TRACING");
    const bound = bindUnit(ast, result.tokens, takeParsedPrefix(ast), rayTracing);
    yield;
    const macros = bindMacros(result, declarations);
    return new UnitServices({ result, ast, bound, macros, bodyNames: bindBodyNames(result, bound, macros), rayTracing, program });
  }

  /** Whether the symbol is named anywhere but in its declaration. */
  isUsed(symbolId: string): boolean {
    return (this.referencesBySymbol.get(symbolId)?.length ?? 0) > 1;
  }

  private entryAt(fileId: string, offset: number): Entry | null {
    const list = this.byFile.get(fileId);
    if (!list) return null;
    let lo = 0;
    let hi = list.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const e = list[mid];
      if (offset < e.start) hi = mid - 1;
      else if (offset >= e.end) lo = mid + 1;
      else return e;
    }
    return null;
  }

  private symbolAt(fileId: string, offset: number): { symbol?: BoundSymbol; macro?: MacroSymbol; off?: boolean; token?: number; unexpanded?: boolean } | null {
    const e = this.entryAt(fileId, offset);
    if (!e) return null;
    if (e.bodySymbolId !== undefined) return { symbol: this.unit.bound.symbols.get(e.bodySymbolId), unexpanded: true };
    if (e.macroSymbolId !== undefined) {
      const macro = e.macroSymbolId ? this.unit.macros.symbols.get(e.macroSymbolId) : undefined;
      return macro ? { macro, off: e.off } : null;
    }
    const id = e.token !== undefined ? this.occurrenceByToken.get(e.token) : undefined;
    return { symbol: id ? this.unit.bound.symbols.get(id) : undefined, token: e.token };
  }

  /** A bound name written at this position, excluding inferred macro body links. */
  boundNameAt(fileId: string, offset: number): { symbol: BoundSymbol; token: number } | null {
    const hit = this.symbolAt(fileId, offset);
    return hit?.symbol && hit.token !== undefined ? { symbol: hit.symbol, token: hit.token } : null;
  }

  /**
   * The unit token just before `offset` in `fileId`: the token before the
   * first token of the file that starts at or after `offset` (so a word being
   * typed is its own token before). After the file's last token, or in a file
   * that put no tokens in the unit, the unit's last token.
   */
  tokenBefore(fileId: string, offset: number): number {
    const list = this.fileTokens(fileId);
    let lo = 0;
    let hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid].start < offset) lo = mid + 1;
      else hi = mid;
    }
    return lo < list.length ? list[lo].token - 1 : this.unit.result.tokens.length - 1;
  }

  /** The symbols visible at `offset` (`visibleSymbols`): locals declared before it, then globals. */
  visibleAt(fileId: string, offset: number): BoundSymbol[] {
    return visibleSymbols(this.unit.bound, this.tokenBefore(fileId, offset));
  }

  private fileTokens(fileId: string): Array<{ start: number; token: number }> {
    if (this.tokensByFile.size === 0) {
      this.unit.result.tokens.forEach((t, token) => {
        const location = tokenLocation(t);
        const list = this.tokensByFile.get(location.fileId) ?? [];
        list.push({ start: location.start, token });
        this.tokensByFile.set(location.fileId, list);
      });
      for (const list of this.tokensByFile.values()) list.sort((a, b) => a.start - b.start || a.token - b.token);
    }
    return this.tokensByFile.get(fileId) ?? [];
  }

  /** The value type the binder gave the identifier written at `offset` (a variable, a member, a call's result). */
  valueTypeAt(fileId: string, offset: number): Type | null {
    const e = this.entryAt(fileId, offset);
    return e?.token !== undefined ? this.unit.bound.tokenTypes.get(e.token) ?? null : null;
  }

  /**
   * Where the name of the token at `index` is written, for answers that point
   * at a name (definition, declarations, references, hover's location): its
   * spelling, where the cursor finds it too. A name a macro produced is
   * written in the macro's body or in its arguments, not at the invocation
   * (`tokenLocation`), which may not hold the name at all. A name spelled
   * outside the unit's files (an injected macro's value) is at its invocation.
   * Answers about structure (outline, symbol ids, diagnostics, scopes) keep
   * the invocation, where the declaration sits in the file.
   */
  nameLocation(index: number): Location {
    const t = this.unit.result.tokens[index];
    return this.unit.result.files.has(t.fileId) ? { fileId: t.fileId, start: t.start, end: t.end } : tokenLocation(t);
  }

  definition(fileId: string, offset: number): Location[] {
    const hit = this.symbolAt(fileId, offset);
    if (hit?.macro) return hit.macro.predefined ? [] : [hit.macro.location];
    if (hit?.symbol) return [this.nameLocation(hit.symbol.declToken)];
    const target = this.includeTargetAt(fileId, offset);
    return target ? [{ fileId: target, start: 0, end: 0 }] : [];
  }

  /**
   * Every declaration of the name at `offset` in the unit's files, also in
   * branches this profile skips: a macro's `#define` lines (read from the
   * text, since skipped branches are not parsed) and every function of the
   * name, overloads and prototypes. Any other name has its definition only.
   */
  declarations(fileId: string, offset: number): Location[] {
    const hit = this.symbolAt(fileId, offset);
    const out = new Map<string, Location>();
    const add = (loc: Location) => out.set(`${loc.fileId}:${loc.start}`, loc);
    if (hit?.macro) {
      const name = hit.macro.name;
      for (const file of this.unit.result.files.values()) {
        for (const start of defineNameOffsets(file, name)) add({ fileId: file.fileId, start, end: start + name.length });
      }
      // A keyword's `#pragma`, or a `#define` in a file the unit did not read.
      if (!hit.macro.predefined) add(hit.macro.location);
    } else if (hit?.symbol?.kind === "function") {
      const { name, container } = hit.symbol;
      for (const s of this.unit.bound.symbols.values()) if (s.kind === "function" && s.name === name && s.container === container) add(this.nameLocation(s.declToken));
    } else {
      this.definition(fileId, offset).forEach(add);
    }
    return [...out.values()];
  }

  /** Target file of the `#include` literal (quotes included) at `offset`, if resolved. */
  includeTargetAt(fileId: string, offset: number): string | null {
    const file = this.unit.result.files.get(fileId);
    if (!file) return null;
    const { line, col } = file.positionOf(offset);
    for (const inc of this.unit.result.includes) {
      if (inc.fromFileId !== fileId || inc.line !== line || !inc.targetFileId) continue;
      const start = file.lineText(line).indexOf(inc.literal); // 0-based column of the literal text
      if (start >= 0 && col >= start && col <= start + inc.literal.length + 1) return inc.targetFileId;
    }
    return null;
  }

  references(fileId: string, offset: number, includeDeclaration = true): Location[] {
    const hit = this.symbolAt(fileId, offset);
    if (hit?.macro) {
      return this.unit.macros.occurrences
        .filter((o) => o.symbolId === hit.macro!.id && (includeDeclaration || o.role !== "decl"))
        .map((o) => o.location);
    }
    if (!hit?.symbol) return [];
    const out = new Map<string, Location>();
    for (const i of this.referencesBySymbol.get(hit.symbol.id) ?? []) {
      const loc = this.nameLocation(i);
      if (!includeDeclaration && i === hit.symbol.declToken) continue;
      out.set(`${loc.fileId}:${loc.start}`, loc);
    }
    for (const loc of this.bodyNamesBySymbol.get(hit.symbol.id) ?? []) out.set(`${loc.fileId}:${loc.start}`, loc);
    return [...out.values()];
  }

  boundReferenceTarget(symbol: BoundSymbol): ReferenceTarget {
    const spelling = this.nameLocation(symbol.declToken);
    const owner = symbol.container === null ? undefined : this.unit.bound.symbols.get(symbol.container);
    return referenceTarget("hlsl", symbol.name, symbol.location, [symbol.kind, spelling.fileId, spelling.start, spelling.end,
      owner ? [owner.name, owner.location.fileId, owner.location.start] : null, symbol.params?.types.map((type) => type.key)]);
  }

  referenceTargetAt(fileId: string, offset: number): ReferenceTarget | null {
    const hit = this.symbolAt(fileId, offset);
    if (hit?.symbol && !hit.unexpanded) return this.boundReferenceTarget(hit.symbol);
    const macro = hit?.macro;
    if (!macro || macro.predefined || macro.external || (hit.off && !macro.directive)) return null;
    const target = referenceTarget(macro.directive ? "keyword" : "macro", macro.name, macro.location);
    const covers = (location: Location) => location.fileId === fileId && location.start <= offset && offset < location.end;
    if (macro.directive || covers(macro.location)) return target;
    const uses = this.unit.result.macroUses.filter(({ location }) => covers(location));
    // A spelling in a replacement list may refer to a different definition
    // at each expansion, or have only a guessed binding.
    return uses.length && uses.every(({ definition }) => definition && !definition.predefined &&
      referenceTarget("macro", definition.name, definition.location).key === target.key) ? target : null;
  }

  /** Positions with an actual binding to the same source declaration in this unit. */
  confirmedReferences(target: ReferenceTarget, includeDeclaration: boolean): Location[] {
    if (target.kind === "macro") {
      const { macroUses, macroDefinitions } = this.unit.result;
      const matches = (definition: typeof macroDefinitions[number]) => !definition.predefined && definition.name === target.name &&
        referenceTarget("macro", definition.name, definition.location).key === target.key;
      return [
        ...macroUses.filter(({ definition }) => definition && matches(definition)).map(({ location, expansion }) => expansion ?? location),
        ...(includeDeclaration ? macroDefinitions.filter(matches).map(({ location }) => location) : []),
      ];
    }
    if (target.kind === "keyword") {
      const { symbols, occurrences } = this.unit.macros;
      const ids = new Set([...symbols.values()].filter((macro) => !macro.external && macro.directive && macro.name === target.name &&
        referenceTarget("keyword", macro.name, macro.location).key === target.key).map(({ id }) => id));
      if (!ids.size) return [];
      const written = new Map(this.unit.result.macroUses.filter((use) => use.name === target.name)
        .map((use) => [`${use.location.fileId}:${use.location.start}`, use]));
      return occurrences.flatMap(({ symbolId, location, role }) => {
        if (!symbolId || !ids.has(symbolId)) return [];
        if (role === "decl") return includeDeclaration ? [location] : [];
        const use = written.get(`${location.fileId}:${location.start}`);
        return use ? [use.expansion ?? location] : [];
      });
    }
    const locations: Location[] = [];
    for (const symbol of this.unit.bound.symbols.values()) {
      if (symbol.name !== target.name || this.boundReferenceTarget(symbol).key !== target.key) continue;
      for (const i of this.referencesBySymbol.get(symbol.id) ?? []) {
        if (i === symbol.declToken && !includeDeclaration) continue;
        const token = this.unit.result.tokens[i];
        const file = this.unit.result.files.get(token.fileId);
        // A replacement-list token can bind differently at each invocation.
        const generated = token.origin || file?.text.slice(token.start, token.end) !== token.text;
        locations.push(i !== symbol.declToken && generated && token.expansion ? token.expansion : this.nameLocation(i));
      }
    }
    return locations;
  }

  /**
   * `off`: a macro name in a conditional directive that has no definition in
   * this profile (a keyword or macro that is off); the title is then its
   * declaration.
   */
  hover(fileId: string, offset: number): HoverInfo | null {
    const hit = this.symbolAt(fileId, offset);
    if (!hit) return null;
    if (hit.macro) return { ...this.describeMacro(hit.macro), ...(hit.off ? { off: true } : {}) };
    const type = hit.token !== undefined ? this.unit.bound.tokenTypes.get(hit.token) : undefined;
    if (!hit.symbol) return type ? { title: typeToString(type), titleTypes: [[0, typeToString(type).length]], kind: "expression", type: typeToString(type), location: null } : null;
    return { ...this.describeSymbol(hit.symbol), ...(hit.unexpanded ? { unexpanded: true } : {}) };
  }

  /** What a hover says about a macro or a keyword, wherever it is named. */
  describeMacro(m: MacroSymbol): HoverInfo {
    const file = m.external ? undefined : this.unit.result.files.get(m.location.fileId);
    const title = m.directive !== null
      ? `#pragma ${m.directive} ${m.name}`
      : file ? file.lineText(file.lineOf(m.location.start)).trim().replace(/\s*\\$/, "") : `#define ${m.name}${m.functionLike ? "(...)" : ""}`;
    const doc = m.predefined ? null : this.docAt(m.location);
    return { name: m.name, title, titleTypes: [], kind: "macro", type: null, location: m.predefined ? null : m.location, ...(m.predefined ? {} : { global: true }), ...(doc ? { doc } : {}) };
  }

  /** What a hover says about a declaration, wherever it is named. */
  describeSymbol(s: BoundSymbol): HoverInfo {
    const facts = this.factsOf(s);
    if (s.kind === "function") {
      const title = functionTitle(s);
      // Every overload of the name in the unit, this one marked (hover lists them on request).
      const overloads = this.overloadsOf(s.name).map((o) => ({ title: o.text, titleTypes: o.types }));
      return {
        title: title.text, titleTypes: title.types, type: typeToString(s.type), location: this.nameLocation(s.declToken), ...facts,
        ...(overloads.length > 1 ? { overloads, overloadIndex: Math.max(0, overloads.findIndex((o) => o.title === title.text)) } : {}),
      };
    }
    const title = symbolTitle(s.kind, s.name, s.kind === "struct" ? null : typeToString(s.type), null);
    return { title: title.text, titleTypes: title.types, type: s.kind === "struct" ? null : typeToString(s.type), location: this.nameLocation(s.declToken), ...facts };
  }

  factsOf(s: BoundSymbol): NameFacts {
    const doc = this.docAt(s.location);
    return { kind: s.kind, name: s.name, ...(s.container === null ? { global: true } : {}), ...(doc ? { doc } : {}) };
  }

  /** The comment above a declaration in one of the unit's files (doc-comment.ts). */
  docAt(location: Location): string | null {
    const file = this.unit.result.files.get(location.fileId);
    return file ? docCommentAbove(file.text, file.lineOf(location.start)) : null;
  }

  /** Titles of the functions named `name`, one per parameter list (`functionOverloads`). */
  overloadsOf(name: string): SymbolTitle[] {
    const titles = new Map<string, SymbolTitle>();
    for (const s of functionOverloads(this.unit.bound.symbols.values(), name)) {
      const title = functionTitle(s);
      if (!titles.has(title.text)) titles.set(title.text, title);
    }
    return [...titles.values()];
  }

  // For a line inside an inactive branch: the controlling directive text,
  // so the UI can say "inactive in this variant; enabled by <condition>".
  inactiveCondition(fileId: string, line: number, file: SourceFile): string | null {
    const range = (this.unit.result.inactiveRanges.get(fileId) ?? []).find((r) => line >= r.startLine && line <= r.endLine);
    if (!range) return null;
    return file.lineText(range.startLine - 1).trim();
  }
}
