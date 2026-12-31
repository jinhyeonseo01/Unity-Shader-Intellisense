import { tokenLocation } from "../bind/binder";
import { fileTokens } from "../lexer/lexer";
import type { Location } from "../preprocess/preprocessor";
import type { UnitServices } from "../services/services";
import { isShaderFile, parseShaderLab } from "../shaderlab/shaderlab-parser";
import type { Position, SourceFile } from "../text/source-file";
import type { Type } from "../types/type";
import type { PassId } from "../unit/unity-pass-unit";
import { completionsAt } from "./completion";
import { codeNameAt } from "./source-structure";

export type IncludeEditSite = {
  pass: PassId | null;
  insert: number;
  indent: string;
  start: number;
  end: number;
  prefix: string;
};

/** The code that the offset is in and an edit may change: the program of one pass, or a source compiled by itself. */
function programAt(file: SourceFile, offset: number): { pass: PassId | null; start: number; end: number } | null {
  if (!isShaderFile(file.fileId)) return { pass: null, start: 0, end: file.text.length };
  for (const sub of parseShaderLab(file).subShaders) {
    for (const { index, program } of sub.passes) {
      if (program && offset >= program.start && offset < program.end) return { pass: { subShader: sub.index, pass: index }, start: program.start, end: program.end };
    }
  }
  return null;
}

/** Where to include what a name needs. */
export function includeEditSite(file: SourceFile, at: Position): IncludeEditSite | null {
  const offset = file.offsetOf(at);
  const program = programAt(file, offset);
  if (!program) return null;
  const { pass, start, end } = program;
  const tokens = fileTokens(file, start, end);
  const word = tokens[codeNameAt(tokens, offset)];
  if (!word) return null;

  // Stay in the leading unconditional directives. A guard itself belongs
  // outside any include we add to a standalone header.
  let line = file.lineOf(start);
  const guard = /^\s*#\s*ifndef\s+(\w+)\s*$/.exec(file.lineText(line));
  if (!pass && guard && file.lineText(line + 1).trim().split(/\s+/).join(" ") === `#define ${guard[1]}`) line += 2;
  while (line < at.line && /^[ \t]*(?:$|#\s*(?:include(?:_with_pragmas)?|pragma|define|undef)\b[^\\]*$)/.test(file.lineText(line))) {
    if (file.lineText(line).includes("/*")) break;
    line++;
  }
  const insert = file.lineStartOffset(line);
  if (insert >= word.start) return null;
  return { pass, insert, indent: /^[ \t]*/.exec(file.lineText(line))?.[0] ?? "",
    start: word.start, end: word.end, prefix: file.text.slice(word.start, offset) };
}

/** Where to include what the header of an `#include` line needs: just before that line. No word of the file is in question. */
export function beforeIncludeSite(file: SourceFile, at: Position): IncludeEditSite | null {
  const line = file.lineText(at.line);
  const program = /^[ \t]*#[ \t]*include/.test(line) ? programAt(file, file.offsetOf(at)) : null;
  if (!program) return null;
  const insert = file.lineStartOffset(at.line);
  return { pass: program.pass, insert, indent: /^[ \t]*/.exec(line)![0], start: insert, end: insert, prefix: "" };
}

export type IncludeDeclaration = { fileId: string; kind: string };

/** The declaration that a name written at `offset` is really bound to. */
export function includedDeclaration(services: UnitServices, file: SourceFile, offset: number, name: string,
  declarations: readonly IncludeDeclaration[],
): IncludeDeclaration | null {
  const hit = services.boundNameAt(file.fileId, offset);
  if (hit) {
    return declarations.find(({ fileId, kind }) => hit.symbol.name === name && hit.symbol.location.fileId === fileId &&
      hit.symbol.kind === kind) ?? null;
  }
  const macro = services.referenceTargetAt(file.fileId, offset);
  return macro?.kind === "macro" ? declarations.find((d) => d.kind === "macro" && d.fileId === macro.fileId) ?? null : null;
}

/** The names that completion offers at `offset`, before a word is typed, with where they are declared. */
export function offeredDeclarations(services: UnitServices, file: SourceFile, offset: number): Map<string, IncludeDeclaration[]> {
  const { line, col } = file.positionOf(offset);
  const offered = new Map(completionsAt(services, file.fileId, line, col).map(({ label }) => [label, [] as IncludeDeclaration[]]));
  for (const { name, kind, location } of services.visibleAt(file.fileId, offset)) offered.get(name)?.push({ fileId: location.fileId, kind });
  for (const { name, location, predefined, directive } of services.unit.macros.symbols.values()) {
    if (!predefined && !directive) offered.get(name)?.push({ fileId: location.fileId, kind: "macro" });
  }
  return offered;
}

/**
 * What an inserted include does to the code that was there. `newProblem`:
 * an error that the unit did not have. `sameCode`: the expanded tokens and
 * their bindings are those of before; only a type that was unknown may have
 * become known.
 */
export function includeEffect(before: UnitServices, after: UnitServices, fileId: string, site: IncludeEditSite, insertionLength: number): { newProblem: boolean; sameCode: boolean } {
  type Binding = { symbol: string; types: Type[] };
  const existing = before.unit.result.files;
  const translated = (at: Location, trial: boolean): number | undefined => {
    if (at.fileId !== fileId) return at.start;
    if (trial && at.start >= site.insert && at.start < site.insert + insertionLength) return undefined;
    const start = at.start - (trial && at.start >= site.insert ? insertionLength : 0);
    return start >= site.start && start < site.end ? undefined : start;
  };
  const evidence = (services: UnitServices, trial: boolean) => {
    const { result, bound, ast } = services.unit;
    const key = (at: Location) => {
      const start = translated(at, trial);
      return start === undefined ? null : `${at.fileId}:${start}`;
    };
    const facts = new Set<string>();
    const tokens: string[] = [];
    const stableTokens = new Map<number, number>();
    for (const [i, token] of result.tokens.entries()) {
      const at = tokenLocation(token);
      const location = existing.has(at.fileId) && key(at);
      if (location) {
        stableTokens.set(i, tokens.length);
        tokens.push(`${location}:${token.text}`);
      }
    }
    const bindings = new Map<number, Binding>();
    for (const occurrence of bound.occurrences) {
      const position = stableTokens.get(occurrence.token);
      const symbol = bound.symbols.get(occurrence.symbolId);
      if (position === undefined || !symbol) continue;
      bindings.set(position, { symbol: `${key(symbol.location)}:${symbol.kind}`, types: [symbol.type, ...symbol.params?.types ?? []] });
    }
    const issue = (token: number, kind: string) => {
      const value = result.tokens[token];
      if (!value) return;
      const at = tokenLocation(value);
      const location = key(at) ?? `${at.fileId}:${site.start}`;
      facts.add(`${location}:${kind}`);
    };
    for (const error of ast.errors) issue(error.token, JSON.stringify(error.message));
    for (const token of bound.unresolved) issue(token, `unresolved ${result.tokens[token].text}`);
    for (const { token, kind } of bound.issues) {
      // The word can be the type of a declaration that is still being typed.
      const typed = kind === "notAValue" && key(tokenLocation(result.tokens[token])) === null;
      if (!typed) issue(token, kind);
    }
    for (const error of result.diagnostics) {
      const location = key(error);
      if (location) facts.add(`${location}:${JSON.stringify(error.message)}`);
    }
    return { tokens, bindings, facts };
  };
  const keeps = (was: Binding, is: Binding | undefined) => was.symbol === is?.symbol && was.types.length === is.types.length &&
    was.types.every((type, i) => type.k === "unknown" || type.key === is.types[i].key);
  const old = evidence(before, false);
  const updated = evidence(after, true);
  return {
    newProblem: [...updated.facts].some((fact) => !old.facts.has(fact)),
    sameCode: old.tokens.length === updated.tokens.length && old.tokens.every((token, i) => token === updated.tokens[i]) &&
      [...old.bindings].every(([key, binding]) => keeps(binding, updated.bindings.get(key))),
  };
}
