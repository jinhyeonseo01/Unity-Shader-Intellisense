import { tokenLocation } from "../bind/binder";
import { fileTokens } from "../lexer/lexer";
import type { Location } from "../preprocess/preprocessor";
import type { UnitServices } from "../services/services";
import { parseShaderLab } from "../shaderlab/shaderlab-parser";
import type { Position, SourceFile } from "../text/source-file";
import type { PassId } from "../unit/unity-pass-unit";
import { completionsAt } from "./completion";

export type IncludeEditSite = {
  pass: PassId | null;
  insert: number;
  indent: string;
  start: number;
  end: number;
  prefix: string;
};

/** Only edit the program that owns the token or a source compiled by itself. */
export function includeEditSite(file: SourceFile, at: Position): IncludeEditSite | null {
  const offset = file.offsetOf(at);
  let start = 0;
  let end = file.text.length;
  let pass: PassId | null = null;
  if (file.fileId.toLowerCase().endsWith(".shader")) {
    for (const sub of parseShaderLab(file).subShaders) {
      for (const candidate of sub.passes) {
        const block = candidate.program;
        if (!block || offset < block.start || offset >= block.end) continue;
        pass = { subShader: sub.index, pass: candidate.index };
        start = block.start;
        end = block.end;
      }
    }
    if (!pass) return null;
  }
  const tokens = fileTokens(file, start, end);
  const i = tokens.findIndex((token) => token.kind === "identifier" && token.start <= offset && offset <= token.end);
  const word = tokens[i];
  if (!word || tokens[i - 1]?.text === "." || tokens[i - 1]?.text === "::") return null;
  let first = i;
  while (first > 0 && !tokens[first].atLineStart) first--;
  if (tokens[first].kind === "hash") return null;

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

export type IncludeDeclaration = { fileId: string; kind: string };

/** Require an actual binding for a written usage, and visibility for an unfinished completion. */
export function includedDeclaration(services: UnitServices, file: SourceFile, offset: number, name: string,
  declarations: readonly IncludeDeclaration[], completion: boolean,
): IncludeDeclaration | null {
  const hit = services.boundNameAt(file.fileId, offset);
  if (hit) {
    return declarations.find(({ fileId, kind }) => hit.symbol.name === name && hit.symbol.location.fileId === fileId &&
      hit.symbol.kind === kind) ?? null;
  }
  const macro = services.referenceTargetAt(file.fileId, offset);
  if (macro?.kind === "macro") return declarations.find((d) => d.kind === "macro" && d.fileId === macro.fileId) ?? null;
  if (!completion) return null;
  const { line, col } = file.positionOf(offset);
  if (!completionsAt(services, file.fileId, line, col).some(({ label }) => label === name)) return null;
  const visible = services.visibleAt(file.fileId, offset).filter((symbol) => symbol.name === name);
  const matches = declarations.filter(({ fileId, kind }) => visible.some((s) => s.location.fileId === fileId && s.kind === kind));
  return matches.length === 1 && visible.every((s) => s.location.fileId === matches[0].fileId) ? matches[0] : null;
}

/** Existing expanded tokens, bindings and errors must survive an insertion. */
export function keepsIncludeBehavior(before: UnitServices, after: UnitServices, fileId: string, site: IncludeEditSite,
  nameLength: number, insertionLength: number,
): boolean {
  const existing = before.unit.result.files;
  const translated = (at: Location, trial: boolean): number | undefined => {
    if (at.fileId !== fileId) return at.start;
    const from = site.start + (trial ? insertionLength : 0);
    const to = trial ? from + nameLength : site.end;
    if (at.start >= from && at.start < to) return undefined;
    if (trial && at.start >= site.insert && at.start < site.insert + insertionLength) return undefined;
    return at.start - (trial && at.start >= site.insert ? insertionLength : 0)
      - (trial && at.start >= to ? nameLength - (site.end - site.start) : 0);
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
    const bindings = new Map<number, string>();
    for (const occurrence of bound.occurrences) {
      const position = stableTokens.get(occurrence.token);
      const symbol = bound.symbols.get(occurrence.symbolId);
      if (position === undefined || !symbol) continue;
      bindings.set(position, `${key(symbol.location)}:${symbol.kind}:${symbol.type.key}:${symbol.params?.types.map((type) => type.key).join(",") ?? ""}`);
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
    for (const row of bound.issues) {
      if (row.kind === "truncation") continue;
      issue("token" in row ? row.token : row.first, row.kind);
    }
    for (const error of result.diagnostics) {
      const location = key(error);
      if (location) facts.add(`${location}:${JSON.stringify(error.message)}`);
    }
    return { tokens, bindings, facts };
  };
  const old = evidence(before, false);
  const updated = evidence(after, true);
  return old.tokens.length === updated.tokens.length && old.tokens.every((token, i) => token === updated.tokens[i]) &&
    [...old.bindings].every(([key, binding]) => updated.bindings.get(key) === binding) &&
    [...updated.facts].every((fact) => old.facts.has(fact));
}
