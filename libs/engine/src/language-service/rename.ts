import catalog from "../../data/unity-language-catalog.json" with { type: "json" };
import type { BoundSymbol } from "../bind/binder";
import { ENTRY_PRAGMAS } from "../check/entries";
import { isBuiltinTypeName } from "../hlsl/parser";
import { fileTokens } from "../lexer/lexer";
import type { Token } from "../lexer/tokens";
import type { Location } from "../preprocess/preprocessor";
import type { ReferenceTarget, UnitServices } from "../services/services";
import type { PropertySite } from "../shaderlab/material-properties";
import { isShaderFile } from "../shaderlab/shaderlab-parser";
import { message, type Message } from "../text/message";
import type { SourceFile } from "../text/source-file";
import { intrinsicNames } from "../types/builtins";
import { lineIsInactive, macroSources } from "./cursor-profile";
import { heldByMacro, uncompiledUses } from "./local-uses";
import { tiedNames, uniformNamed } from "./shader-properties";
import { codeTokens, directLocation, functionDeclarations, functionKey, sourceTokens, writtenLocation } from "./source-structure";

const CONDITIONAL_DIRECTIVES = new Set(["if", "ifdef", "ifndef", "elif", "else"]);
const RESERVED = new Set([...Object.values(catalog.keywords.hlsl).flat(), ...intrinsicNames(),
  ...("class interface namespace template enum using public private protected operator sizeof union this asm " +
    "true false struct typedef cbuffer tbuffer register packoffset vector matrix technique technique10 technique11").split(" ")]);

function pragmaEntry(tokens: readonly Token[], index: number): string | undefined {
  const [hash, pragma, stage, entry] = tokens.slice(index - 3, index + 1);
  return hash?.kind === "hash" && pragma?.text === "pragma" && ENTRY_PRAGMAS.has(stage?.text)
    && !pragma.atLineStart && !stage.atLineStart && !entry.atLineStart ? stage.text : undefined;
}

/** The function an entry pragma names at the offset: `#pragma vertex Vert`. */
export function entryFunctionAt(unit: UnitServices, file: SourceFile, offset: number): BoundSymbol | undefined {
  if (!/^\s*#/.test(file.lineText(file.lineOf(offset)))) return;
  const tokens = sourceTokens(file);
  const index = tokens.findIndex((token) => token.kind === "identifier" && token.start <= offset && offset < token.end);
  const stage = pragmaEntry(tokens, index);
  return stage ? entrySymbol(unit, file, tokens[index], stage) : undefined;
}

function entrySymbol(unit: UnitServices, file: SourceFile, token: Token, stage: string) {
  const honored = unit.unit.result.pragmas.some((pragma) => pragma.honored && !pragma.otherPlatform && pragma.fileId === file.fileId
    && pragma.line === file.lineOf(token.start) && pragma.text.split(/\s+/, 2).join(" ") === stage + " " + token.text);
  if (!honored) return;
  const functions = unit.unit.bound.globals.get(token.text)?.filter((symbol) => symbol.kind === "function" && !symbol.prototype);
  return functions?.length === 1 ? functions[0] : undefined;
}

export function validRenameName(name: string): boolean {
  return /^[A-Za-z_]\w*$/.test(name) && !RESERVED.has(name) && !isBuiltinTypeName(name);
}

/** `tied`: the names of the variables that Unity finds by this one's name, and that change with it. */
export type ProjectRenameTarget = ReferenceTarget & { declaration: Location; signature?: string; tied?: string[] };

/** Every name the rename changes, with its new one. */
export const renamedNames = ({ name, tied = [] }: ProjectRenameTarget, newName: string): Map<string, string> =>
  new Map([name, ...tied].map((old) => [old, old.replace(name, () => newName)]));

export function projectRenameSelection(unit: UnitServices, file: SourceFile, offset: number):
  { target: ProjectRenameTarget; selection: Location } | null {
  const raw = sourceTokens(file);
  const index = raw.findIndex((token) => token.kind === "identifier" && token.start <= offset && offset < token.end);
  if (index < 0) return null;
  const token = raw[index];
  const stage = pragmaEntry(raw, index);
  const binding = unit.boundNameAt(file.fileId, offset);
  const symbol = stage ? entrySymbol(unit, file, token, stage) : binding?.symbol;
  if (!symbol || symbol.container !== null || symbol.prototype || symbol.name !== token.text) return null;
  const at = binding && writtenLocation(unit, binding.token);
  if (!stage && (!at || at.fileId !== file.fileId || at.start !== token.start)) return null;
  const target = renameTarget(unit, symbol);
  return target && { target, selection: { fileId: file.fileId, start: token.start, end: token.end } };
}

/** The variable a material property sets, chosen by the property's name in ShaderLab. */
export function propertyRenameSelection(unit: UnitServices, file: SourceFile, { name, start, end }: PropertySite):
  { target: ProjectRenameTarget; selection: Location } | null {
  const symbol = uniformNamed(unit, name);
  const target = symbol && renameTarget(unit, symbol);
  return target && { target, selection: { fileId: file.fileId, start, end } };
}

function renameTarget(unit: UnitServices, symbol: BoundSymbol): ProjectRenameTarget | null {
  const declaration = writtenLocation(unit, symbol.declToken);
  const tied = tiedNames(symbol);
  return declaration && { ...unit.boundReferenceTarget(symbol), declaration, signature: symbol.kind === "function" ? functionKey(symbol) : undefined,
    ...(uniformNamed(unit, symbol.name) === symbol ? { property: true, ...(tied.length ? { tied } : {}) } : {}) };
}

export function renameSpellings(file: SourceFile, names: readonly string[]): Location[] {
  if (!names.some((name) => file.text.includes(name))) return [];
  return sourceTokens(file).filter((token) => token.kind === "identifier" && names.includes(token.text))
    .map(({ start, end }) => ({ fileId: file.fileId, start, end }));
}

export const renameLocationKey = ({ fileId, start }: Location): string => JSON.stringify([fileId, start]);

/**
 * Whether code of a pass tests its shader stage. The editor analyzes a pass in
 * its fragment context, and a stage macro could change bindings while leaving
 * the same spellings in place.
 */
export function dependsOnShaderStage({ unit }: UnitServices): boolean {
  return !!unit.program && isShaderFile(unit.program.fileId) && [...unit.result.files.values()].some((file) => file.text.includes("SHADER_STAGE_") &&
    sourceTokens(file).some((token) => token.kind === "identifier" && token.text.startsWith("SHADER_STAGE_")));
}

/**
 * Keep editing positions distinct from navigation's projected macro locations.
 * `ofProperty`: the unit's shader has the property being renamed, which sets
 * the variable of that name in every pass, whichever file declares it there.
 */
export function classifyRenameUnit(unit: UnitServices, target: ProjectRenameTarget, ofProperty: boolean):
  { changes: Location[]; other: Location[]; unresolved: Location[] } | null {
  const { bound, result, bodyNames, ast } = unit.unit;
  if (ast.errors.length || [...bound.symbols.values()].some((symbol) => symbol.prototype && functionKey(symbol) === target.signature)) return null;
  const uniform = ofProperty ? uniformNamed(unit, target.name) : null;
  const owners = new Set([...bound.symbols.values()].filter((symbol) => symbol.name === target.name &&
    (symbol === uniform || unit.boundReferenceTarget(symbol).key === target.key)).map(({ id }) => id));
  const tied = target.tied ?? [];
  if (owners.size) for (const name of tied) {
    const symbol = uniformNamed(unit, name);
    if (symbol) owners.add(symbol.id);
  }
  const names = new Set([target.name, ...tied]);
  if (bodyNames.some(({ symbolId }) => owners.has(symbolId))) return null;
  const uncertain = new Set(bound.calls.filter((call) => call.ambiguous).map(({ token }) => token));
  for (const issue of bound.issues) if (issue.kind === "noOverload") uncertain.add(issue.token);
  const changes: Location[] = [];
  const other: Location[] = [];
  const unresolved: Location[] = [];
  const classified = new Set<number>();
  for (const occurrence of bound.occurrences) {
    const token = result.tokens[occurrence.token];
    const at = writtenLocation(unit, occurrence.token);
    if (owners.has(occurrence.symbolId)) {
      // `name##_ST` makes a tied name of the texture's: `keepsRenameBindings` sees whether it follows.
      if (!at && token.expansion && tied.includes(token.text)) continue;
      if (!at || !names.has(token.text) || uncertain.has(occurrence.token)) return null;
      changes.push(at);
    } else if (at && names.has(token.text) && !uncertain.has(occurrence.token)) {
      other.push(at);
    } else {
      continue;
    }
    classified.add(occurrence.token);
  }
  for (const [i, token] of result.tokens.entries()) {
    if (classified.has(i)) continue;
    if (names.has(token.text)) {
      const at = writtenLocation(unit, i);
      if (at) unresolved.push(at);
    }
  }
  // The argument of a macro that only pastes it: `TRANSFORM_TEX(uv, _MainTex)` compiles `_MainTex_ST`.
  if (tied.length) for (const { fileId, start, end, text, expansion, origin } of result.tokens) {
    if (!expansion || origin || !tied.includes(text) || result.files.get(fileId)?.text.slice(start, end) !== target.name) continue;
    (owners.size ? changes : other).push({ fileId, start, end });
  }
  if (target.signature) for (const file of result.files.values()) {
    if (!file.text.includes(target.name)) continue;
    const tokens = sourceTokens(file);
    for (const [i, token] of tokens.entries()) {
      if (token.text !== target.name) continue;
      const stage = pragmaEntry(tokens, i);
      if (!stage) continue;
      const line = file.lineOf(token.start);
      if (!result.pragmas.some((pragma) => pragma.honored && !pragma.otherPlatform && pragma.fileId === file.fileId && pragma.line === line)) continue;
      const entry = entrySymbol(unit, file, token, stage);
      const at = { fileId: file.fileId, start: token.start, end: token.end };
      if (entry && owners.has(entry.id)) changes.push(at);
      else (entry ? other : unresolved).push(at);
    }
  }
  return { changes, other, unresolved };
}

/**
 * What picks among the overloads of a name at its calls: the names the
 * overloads and the arguments take their types from, where those are
 * declared, and the files with the calls. Null when the unit has one function
 * of the name at most.
 */
export function overloadDependencies(unit: UnitServices, name: string): { names: Set<string>; declared: Location[]; callers: Set<string> } | null {
  const { bound, result: { tokens, files } } = unit.unit;
  const overloads = [...bound.symbols.values()].filter((symbol) => symbol.kind === "function" && symbol.name === name);
  if (overloads.length < 2) return null;
  const names = new Set<string>();
  const declared: Location[] = [];
  const callers = new Set<string>();
  const seen = new Set<BoundSymbol>();
  const bySite = new Map(bound.occurrences.map(({ token, symbolId }) => [token, bound.symbols.get(symbolId)]));
  const step = (from: number, open: string, close: string, by: 1 | -1) => {
    let depth = 0;
    let i = from;
    do {
      if (tokens[i].text === open) depth++;
      else if (tokens[i].text === close) depth--;
      i += by;
    } while (depth > 0 && i >= 0 && i < tokens.length);
    return i - by;
  };
  const read = (first: number, last: number) => {
    for (let i = first; i <= last; i++) {
      const { kind, text, expansion } = tokens[i];
      if (kind === "identifier") names.add(text);
      // The macro as the source writes it: another variant can define it otherwise.
      const macro = expansion && /^\w+/.exec(files.get(expansion.fileId)?.text.slice(expansion.start, expansion.end) ?? "");
      if (macro) names.add(macro[0]);
      const symbol = bySite.get(i);
      if (symbol) declare(symbol);
    }
  };
  const declare = (symbol: BoundSymbol) => {
    if (seen.has(symbol)) return;
    seen.add(symbol);
    declared.push(unit.nameLocation(symbol.declToken));
    const owner = symbol.container === null ? undefined : bound.symbols.get(symbol.container);
    if (owner && owner.kind !== "function") declare(owner);
    if (symbol.kind === "struct" || symbol.kind === "cbuffer") return;
    // Back to where the declaration starts: its type, and the names before it in a list.
    let first = symbol.declToken;
    while (first > 0 && !/^[;{}(]$/.test(tokens[first - 1].text) && !(symbol.kind === "parameter" && tokens[first - 1].text === ",")) {
      first = tokens[first - 1].text === ")" ? step(first - 1, ")", "(", -1) : first - 1;
    }
    read(first, symbol.kind === "function" ? step(symbol.declToken + 1, "(", ")", 1) : symbol.declToken);
  };
  overloads.forEach(declare);
  for (const { token } of bound.calls) {
    if (tokens[token].text !== name) continue;
    callers.add(unit.nameLocation(token).fileId);
    read(token + 1, step(token + 1, "(", ")", 1));
  }
  return { names, declared, callers };
}

/** Both units run the same pass/profile, with an overlay for the proposed edit. */
export function keepsRenameBindings(before: UnitServices, after: UnitServices, edits: ReadonlySet<string>, target: ProjectRenameTarget, name: string): boolean {
  const names = renamedNames(target, name);
  const old = before.unit;
  const next = after.unit;
  if (next.ast.errors.length || old.result.tokens.length !== next.result.tokens.length ||
    old.result.includes.length !== next.result.includes.length ||
    old.result.pragmas.length !== next.result.pragmas.length ||
    next.result.diagnostics.some((diagnostic) => !old.result.diagnostics.some((base) => base.fileId === diagnostic.fileId &&
      base.severity === diagnostic.severity && base.message === diagnostic.message))) return false;
  for (const [i, include] of old.result.includes.entries()) {
    const other = next.result.includes[i];
    if (include.fromFileId !== other.fromFileId || include.targetFileId !== other.targetFileId || include.literal !== other.literal ||
      include.skippedByGuard !== other.skippedByGuard) return false;
  }
  for (const [i, pragma] of old.result.pragmas.entries()) {
    const other = next.result.pragmas[i];
    if (pragma.fileId !== other.fileId || pragma.line !== other.line || pragma.honored !== other.honored ||
      pragma.otherPlatform !== other.otherPlatform) return false;
    if (pragma.text === other.text) continue;
    const [stage, entry] = pragma.text.split(/\s+/, 2);
    if (!ENTRY_PRAGMAS.has(stage) || other.text !== pragma.text.replace(/^(\S+\s+)\S+/, (_, prefix: string) => prefix + name)) return false;
    const from = old.result.files.get(pragma.fileId);
    const to = next.result.files.get(pragma.fileId);
    if (!from || !to) return false;
    const find = (file: SourceFile, text: string) => {
      const tokens = sourceTokens(file);
      return tokens.find((token, j) => token.text === text && file.lineOf(token.start) === pragma.line && pragmaEntry(tokens, j) === stage);
    };
    const written = find(from, entry);
    const renamed = find(to, name);
    if (!written || !renamed || !edits.has(renameLocationKey({ ...written, fileId: from.fileId }))) return false;
    const declaration = entrySymbol(before, from, written, stage);
    if (!declaration || entrySymbol(after, to, renamed, stage)?.declToken !== declaration.declToken) return false;
  }
  for (const [i, token] of old.result.tokens.entries()) {
    const other = next.result.tokens[i];
    const at = writtenLocation(before, i);
    const renamed = names.get(token.text) ?? token.text;
    // A name that a macro pastes follows its argument, and has to: the bindings are compared below.
    const kept = at ? other.text === (edits.has(renameLocationKey(at)) ? renamed : token.text) : other.text === token.text || (!!token.expansion && other.text === renamed);
    if (!kept || token.fileId !== other.fileId || !!token.expansion !== !!other.expansion) return false;
  }
  const binding = (unit: UnitServices) => new Set(unit.unit.bound.occurrences.map(({ token, role, symbolId }) =>
    `${token}:${role}:${unit.unit.bound.symbols.get(symbolId)?.declToken}`));
  const beforeBindings = binding(before);
  const afterBindings = binding(after);
  const unresolved = new Set(old.bound.unresolved);
  const issues = new Set(old.bound.issues.map((issue) => `${issue.kind}:${issue.token}`));
  const calls = new Map(old.bound.calls.map(({ token, ambiguous }) => [token, ambiguous]));
  return beforeBindings.size === afterBindings.size && [...beforeBindings].every((site) => afterBindings.has(site)) &&
    next.bound.unresolved.every((token) => unresolved.has(token)) &&
    next.bound.issues.every((issue) => issues.has(`${issue.kind}:${issue.token}`)) &&
    next.bound.calls.every(({ token, ambiguous }) => !ambiguous || calls.get(token) === true);
}

/** Why the name at the token is none that a rename can follow; null when nothing more is known about it. */
function otherName(unit: UnitServices, file: SourceFile, { text: name, start }: Token, symbol: BoundSymbol | undefined): Message | null {
  if (RESERVED.has(name) || isBuiltinTypeName(name)) return message("rename.language", { name });
  if (lineIsInactive(unit, file.fileId, file.lineOf(start))) return message("rename.skippedCode", { name });
  if (symbol?.kind === "field") return message("rename.member", { name });
  if (!symbol && (unit.unit.result.finalMacros.has(name) || macroSources(file).has(name))) return message("rename.macro", { name });
  const declared = symbol && unit.nameLocation(symbol.declToken).fileId;
  return declared && declared !== file.fileId ? message("rename.declaredElsewhere", { name, file: declared }) : null;
}

/** The places of a name that only this file uses, or why it cannot be renamed. `reachable`: the files that some variant of the unit reads. */
export function renameLocations(file: SourceFile, offset: number, primary: UnitServices, units: readonly UnitServices[],
  reachable: readonly SourceFile[], newName?: string): { selection: Location; locations: Location[]; name: string } | { refused: Message } | null {
  const raw = sourceTokens(file);
  const index = raw.findIndex((token) => token.kind === "identifier" && token.start <= offset && offset < token.end);
  if (index < 0) return null;
  const selected = raw[index];
  const stage = pragmaEntry(raw, index);
  const selectedBinding = primary.boundNameAt(file.fileId, offset);
  const symbol = stage ? entrySymbol(primary, file, selected, stage) : selectedBinding?.symbol;
  const reason = otherName(primary, file, selected, symbol);
  if (reason) return { refused: reason };
  if (!symbol || symbol.name !== selected.text || symbol.prototype) return null;
  const local = symbol.kind === "parameter" || (symbol.kind === "variable" && !!symbol.container);
  const privateGlobal = (symbol.kind === "function" || symbol.kind === "struct") && !symbol.container && isShaderFile(file.fileId);
  if (!local && !privateGlobal) return null;
  const unconfirmed = { refused: message("rename.unconfirmed", { name: symbol.name }) };
  const decl = directLocation(primary, symbol.declToken);
  if (decl?.fileId !== file.fileId) return unconfirmed;
  if (newName !== undefined && !validRenameName(newName)) return { refused: message("rename.invalidName", { name: newName }) };
  const taken = { refused: message("rename.nameInUse", { name: newName ?? "" }) };

  const enclosing = local ? primary.unit.bound.symbols.get(symbol.container!) : undefined;
  const scope = enclosing && functionDeclarations(primary).find((fn) => fn.nameToken === enclosing.declToken && fn.body);
  // The type a function starts with can be a macro, as `fixed4` and `real` are.
  const first = scope && (primary.unit.result.tokens[scope.first].expansion ?? directLocation(primary, scope.first));
  const last = scope && directLocation(primary, scope.last);
  if (local && (first?.fileId !== file.fileId || last?.fileId !== file.fileId
    || primary.unit.result.tokens[scope!.last]?.text !== "}")) return unconfirmed;
  const inside = (token: Token) => !local || (token.start >= first!.start && token.end <= last!.end);
  // A local is also written in the arguments of macros: the unit has those tokens as part of the expansion.
  const written = new Set(local ? codeTokens(raw).filter((token) => token.text === symbol.name && inside(token)).map(({ start }) => start) : []);
  const changed = new Map<number, Location>();
  const other = new Set<number>();
  const unproven = new Set<number>();
  const candidates = [primary, ...units.filter((unit) => unit !== primary)];
  for (const unit of candidates) {
    const owner = unit.boundNameAt(file.fileId, decl.start)?.symbol;
    if (owner?.kind === "function") {
      const key = functionKey(owner);
      const overloads = unit.unit.bound.globals.get(owner.name)?.filter((item) => item.kind === "function") ?? [];
      if (overloads.some((item) => item.prototype && functionKey(item) === key)) return unconfirmed;
      const hasAnotherOverload = overloads.some((item) => functionKey(item) !== key);
      // A variant can change an argument's type while leaving the call and
      // both overload declarations at the same source positions.
      if (hasAnotherOverload && [...unit.unit.result.files.values()].some((source) => fileTokens(source)
        .some((token, i, tokens) => token.kind === "hash" && CONDITIONAL_DIRECTIVES.has(tokens[i + 1]?.text ?? "")))) return unconfirmed;
    }
    if (newName !== undefined && newName !== symbol.name && (unit.unit.result.finalMacros.has(newName)
      || unit.unit.result.macroDefinitions.some((macro) => macro.name === newName)
      || [...unit.unit.bound.symbols.values()].some((item) => item.name === newName))) return taken;
    if (owner && unit.unit.bodyNames.some((occurrence) => occurrence.symbolId === owner.id)) return unconfirmed;
    const failed = new Set(unit.unit.bound.calls.filter((call) => call.ambiguous).map((call) => call.token));
    for (const issue of unit.unit.bound.issues) if (issue.kind === "noOverload") failed.add(issue.token);
    for (const occurrence of unit.unit.bound.occurrences) {
      const token = unit.unit.result.tokens[occurrence.token];
      const loc = directLocation(unit, occurrence.token)
        ?? (token.fileId === file.fileId && written.has(token.start) ? { fileId: token.fileId, start: token.start, end: token.end } : null);
      if (owner?.id === occurrence.symbolId) {
        if (loc?.fileId !== file.fileId || token.text !== symbol.name || failed.has(occurrence.token)) return unconfirmed;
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
  if (newName !== undefined && newName !== symbol.name && raw.some((token) => token.kind === "identifier" && token.text === newName)) return taken;
  if (!changed.has(selected.start) || [...changed.keys()].some((start) => other.has(start) || unproven.has(start))) return unconfirmed;
  const open = raw.filter((token, i) => token.kind === "identifier" && token.text === symbol.name && inside(token)
    && !changed.has(token.start) && !other.has(token.start) && !(local && raw[i - 1]?.text === "."));
  if (local) {
    const compiled = new Set(candidates.flatMap((unit) => unit.unit.result.tokens.flatMap(({ fileId, start }) => (fileId === file.fileId ? [start] : []))));
    if (open.some(({ start }) => !written.has(start) || compiled.has(start))) return unconfirmed;
    const range = { start: first!.start, end: last!.end };
    const uses = uncompiledUses(primary, reachable, file, symbol, { range, body: scope!.body! }, open);
    if ("refused" in uses) return uses;
    for (const use of uses) changed.set(use.start, use);
    const macro = heldByMacro(reachable, file, symbol.name, range, changed);
    if (macro) return { refused: macro };
  } else if (open.length) {
    return unconfirmed;
  }
  if (privateGlobal && candidates.some((unit) => unit.unit.result.includes.some((include) => !include.targetFileId))) return unconfirmed;
  return { selection: selected, name: symbol.name, locations: [...changed.values()].sort((a, b) => a.start - b.start) };
}
