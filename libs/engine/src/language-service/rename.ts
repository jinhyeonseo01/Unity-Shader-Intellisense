import catalog from "../../data/unity-language-catalog.json" with { type: "json" };
import type { BoundSymbol } from "../bind/binder";
import { isBuiltinTypeName } from "../hlsl/parser";
import { fileTokens, lex } from "../lexer/lexer";
import type { Token } from "../lexer/tokens";
import type { Location } from "../preprocess/preprocessor";
import type { UnitServices } from "../services/services";
import { parseShaderLab } from "../shaderlab/shaderlab-parser";
import type { SourceFile } from "../text/source-file";
import { intrinsicNames } from "../types/builtins";
import { directLocation, functionDeclarations, functionKey } from "./source-structure";

const ENTRY_PRAGMAS = new Set(["vertex", "fragment", "hull", "domain", "geometry", "kernel"]);
const CONDITIONAL_DIRECTIVES = new Set(["if", "ifdef", "ifndef", "elif", "else"]);
const RESERVED = new Set([...Object.values(catalog.keywords.hlsl).flat(), ...intrinsicNames(),
  ...("class interface namespace template enum using public private protected operator sizeof union this asm " +
    "true false struct typedef cbuffer tbuffer register packoffset vector matrix technique technique10 technique11").split(" ")]);

function sourceTokens(file: SourceFile): Token[] {
  return file.fileId.endsWith(".shader") ? parseShaderLab(file).programBlocks.flatMap(({ start, end }) => lex(file, { start, end }))
    : lex(file);
}

function pragmaEntry(tokens: Token[], index: number): string | undefined {
  const [hash, pragma, stage, entry] = tokens.slice(index - 3, index + 1);
  return hash?.kind === "hash" && pragma?.text === "pragma" && ENTRY_PRAGMAS.has(stage?.text)
    && !pragma.atLineStart && !stage.atLineStart && !entry.atLineStart ? stage.text : undefined;
}

function entrySymbol(unit: UnitServices, file: SourceFile, token: Token, stage: string) {
  const honored = unit.unit.result.pragmas.some((pragma) => pragma.honored && !pragma.otherPlatform && pragma.fileId === file.fileId
    && pragma.line === file.lineOf(token.start) && pragma.text.split(/\s+/, 2).join(" ") === stage + " " + token.text);
  if (!honored) return;
  const functions = unit.unit.bound.globals.get(token.text)?.filter((symbol) => symbol.kind === "function" && !symbol.prototype);
  return functions?.length === 1 ? functions[0] : undefined;
}

export function renameLocations(file: SourceFile, offset: number, primary: UnitServices, units: readonly UnitServices[], newName?: string):
  { selection: Location; locations: Location[]; name: string } | null {
  if (!file.fileId.startsWith("Assets/")) return null;
  const raw = sourceTokens(file);
  const index = raw.findIndex((token) => token.kind === "identifier" && token.start <= offset && offset < token.end);
  if (index < 0) return null;
  const selected = raw[index];
  const stage = pragmaEntry(raw, index);
  const selectedBinding = primary.boundNameAt(file.fileId, offset);
  const symbol = stage ? entrySymbol(primary, file, selected, stage) : selectedBinding?.symbol;
  if (!symbol || symbol.name !== selected.text || symbol.prototype) return null;
  const decl = directLocation(primary, symbol.declToken);
  if (decl?.fileId !== file.fileId) return null;
  const local = symbol.kind === "parameter" || (symbol.kind === "variable" && !!symbol.container);
  const privateGlobal = (symbol.kind === "function" || symbol.kind === "struct") && !symbol.container && file.fileId.endsWith(".shader");
  if (!local && !privateGlobal) return null;
  if (newName !== undefined && (!/^[A-Za-z_]\w*$/.test(newName) || RESERVED.has(newName) || isBuiltinTypeName(newName))) return null;

  const enclosing = local ? primary.unit.bound.symbols.get(symbol.container!) : undefined;
  const scope = enclosing && functionDeclarations(primary).find((fn) => fn.nameToken === enclosing.declToken && fn.body);
  const first = scope && directLocation(primary, scope.first);
  const last = scope && directLocation(primary, scope.last);
  if (local && (first?.fileId !== file.fileId || last?.fileId !== file.fileId
    || primary.unit.result.tokens[scope!.last]?.text !== "}")) return null;
  const inside = (token: Token) => !local || (token.start >= first!.start && token.end <= last!.end);
  const changed = new Map<number, Location>();
  const other = new Set<number>();
  const unproven = new Set<number>();
  const candidates = [primary, ...units.filter((unit) => unit !== primary)];
  for (const unit of candidates) {
    const owner = unit.boundNameAt(file.fileId, decl.start)?.symbol;
    if (owner?.kind === "function") {
      const key = functionKey(owner);
      const overloads = unit.unit.bound.globals.get(owner.name)?.filter((item) => item.kind === "function") ?? [];
      if (overloads.some((item) => item.prototype && functionKey(item) === key)) return null;
      const hasAnotherOverload = overloads.some((item) => functionKey(item) !== key);
      // A variant can change an argument's type while leaving the call and
      // both overload declarations at the same source positions.
      if (hasAnotherOverload && [...unit.unit.result.files.values()].some((source) => fileTokens(source)
        .some((token, i, tokens) => token.kind === "hash" && CONDITIONAL_DIRECTIVES.has(tokens[i + 1]?.text ?? "")))) return null;
    }
    if (newName !== undefined && newName !== symbol.name && (unit.unit.result.finalMacros.has(newName)
      || unit.unit.result.macroDefinitions.some((macro) => macro.name === newName)
      || [...unit.unit.bound.symbols.values()].some((item) => item.name === newName))) return null;
    if (owner && unit.unit.bodyNames.some((occurrence) => occurrence.symbolId === owner.id)) return null;
    const failed = new Set(unit.unit.bound.calls.filter((call) => call.ambiguous).map((call) => call.token));
    for (const issue of unit.unit.bound.issues) if (issue.kind === "noOverload") failed.add(issue.token);
    for (const occurrence of unit.unit.bound.occurrences) {
      const token = unit.unit.result.tokens[occurrence.token];
      const loc = directLocation(unit, occurrence.token);
      if (owner?.id === occurrence.symbolId) {
        if (loc?.fileId !== file.fileId || token.text !== symbol.name || failed.has(occurrence.token)) return null;
        changed.set(loc.start, loc);
      } else if (loc?.fileId === file.fileId && token.text === symbol.name) {
        other.add(loc.start);
      }
    }
    for (const [i, token] of raw.entries()) {
      if (token.kind !== "identifier" || token.text !== symbol.name || !inside(token)) continue;
      const pragma = pragmaEntry(raw, i);
      if (!pragma) continue;
      const resolved = entrySymbol(unit, file, token, pragma);
      if (resolved && resolved.id === owner?.id) changed.set(token.start, token);
      else if (resolved) other.add(token.start);
    }
    for (const item of unit.unit.bound.unresolved) {
      const token = unit.unit.result.tokens[item];
      if (token.fileId === file.fileId && token.text === symbol.name) unproven.add(token.start);
    }
  }
  if (newName !== undefined && newName !== symbol.name && raw.some((token) => token.kind === "identifier" && token.text === newName)) return null;
  if (raw.some((token) => token.kind === "identifier" && inside(token) && token.text === symbol.name && !changed.has(token.start)
    && !other.has(token.start))) return null;
  if (!changed.has(selected.start) || [...changed.keys()].some((start) => other.has(start) || unproven.has(start))) return null;
  if (privateGlobal && candidates.some((unit) => unit.unit.result.includes.some((include) => !include.targetFileId))) return null;
  return { selection: selected, name: symbol.name, locations: [...changed.values()].sort((a, b) => a.start - b.start) };
}
