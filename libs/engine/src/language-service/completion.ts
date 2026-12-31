// Completion at a position of an analyzed unit. What fits there comes from
// the unit's tokens before the word being typed, not from the line's text:
// - after `.`: the members of the object's type as the binder typed it, so
//   `a.b.`, `arr[i].` and `GetMainLight().` work alike;
// - a type position (after a modifier, in a function declaration's
//   parameter list, a template argument): type names, and the modifiers that
//   can still be written before one there;
// - a declaration's name (after a type): nothing, the name is new;
// - the start of a declaration at file scope or in a struct: type names,
//   macros, modifiers and declaration keywords;
// - elsewhere: the names visible at the cursor (the binder's scope tree:
//   another function's locals are not), type names, macros, intrinsics and
//   keywords.
// The word typed so far narrows the list only to labels holding its letters
// in order (any case); the editor matches and ranks, and `sortText` puts the
// nearest names first.

import { scopeAt, tokenLocation, type BoundSymbol, type MacroSymbol } from "../bind/binder";
import { MODIFIERS, nextModifiers, USUAL_MODIFIERS } from "../hlsl/modifiers";
import { describeBuiltin, type BuiltinHover } from "../services/builtin-hover";
import { declarationRank, type HoverInfo, type UnitServices } from "../services/services";
import { intrinsicNames } from "../types/builtins";
import { dxrRecordFields, dxrValueNames } from "../types/dxr";
import { isObjectName, objectNames } from "../types/objects";
import { isNumericTypeName, typeToString, type Type } from "../types/type";
import { methodNames } from "../types/builtin-signatures";
import { modifierHover, type LanguageHover } from "./language-hover";

export type CompletionItem = {
  label: string; kind: string; detail: string; sortText: string;
  /** A single-line replacement with 1-based UTF-16 columns, end exclusive. */
  edit?: { startCol: number; endCol: number; text: string };
  snippet?: true;
  /** `describeCompletion` has more to say about it. */
  described?: true;
};

/** What an item stands for: a declaration of the unit, a function of the language, which can be a method of `object`, or a word that is described. */
type Named = { symbol: BoundSymbol } | { macro: MacroSymbol } | { builtin: string; object?: Type } | { modifier: LanguageHover };
type Candidates = Map<string, { item: CompletionItem; named?: Named }>;

export function prefixItems(names: Iterable<string>, kind: string, before: string, after: string, col: number,
  rank: (name: string) => number = () => 0): CompletionItem[] {
  const prefix = before.toLowerCase();
  const edit = { startCol: col - before.length, endCol: col + after.length };
  return [...new Set(names)].filter((name) => name.toLowerCase().startsWith(prefix))
    .map((label) => ({ label, kind, detail: "", sortText: String(rank(label)) + label,
      edit: { ...edit, text: label } }))
    .sort((a, b) => a.sortText.localeCompare(b.sortText));
}

const SCALAR_TYPES = ["bool", "int", "uint", "half", "float", "double", "min16float", "min10float", "min16int", "min12int", "min16uint"];
const SIZES = [1, 2, 3, 4];
const NUMERIC_TYPES = SCALAR_TYPES.flatMap((s) => [s, ...SIZES.map((n) => `${s}${n}`), ...SIZES.flatMap((r) => SIZES.map((c) => `${s}${r}x${c}`))]);
const OBJECT_TYPES = [
  "Texture1D", "Texture1DArray", "Texture2D", "Texture2DArray", "Texture3D", "TextureCube", "TextureCubeArray", "Texture2DMS", "Texture2DMSArray",
  "RWTexture1D", "RWTexture1DArray", "RWTexture2D", "RWTexture2DArray", "RWTexture3D",
  "Buffer", "RWBuffer", "StructuredBuffer", "RWStructuredBuffer", "ByteAddressBuffer", "RWByteAddressBuffer",
  "AppendStructuredBuffer", "ConsumeStructuredBuffer", "ConstantBuffer",
  "SamplerState", "SamplerComparisonState", "sampler", "sampler2D", "sampler3D", "samplerCUBE",
];
const OTHER_TYPES = ["void", "vector", "matrix", ...objectNames("rayTracing")];

const DECLARATION_KEYWORDS = ["struct", "cbuffer", "tbuffer", "typedef", "namespace"];
const STATEMENT_KEYWORDS = ["if", "else", "for", "while", "do", "switch", "case", "default", "return", "break", "continue", "discard", "struct", "typedef"];
const EXPRESSION_KEYWORDS = ["true", "false"];

// Lower sorts first: the names nearest the cursor, then the unit's, then the language's.
const RANK = { local: "0", member: "0", method: "1", global: "1", function: "2", userType: "3", typeMacro: "4", builtinType: "5", macro: "6", intrinsic: "7", keyword: "8" };

type Context = "member" | "type" | "parameter" | "name" | "declaration" | "statement" | "expression";

export function completionsAt(services: UnitServices, fileId: string, line: number, col: number): CompletionItem[] {
  return [...candidatesAt(services, fileId, line, col).values()].map(({ item, named }) => (named ? { ...item, described: true } : item));
}

/** What a hover would say about the name that an item of the list at this position has; null for a word with nothing behind it. */
export function describeCompletion(services: UnitServices, fileId: string, line: number, col: number, label: string): { info: HoverInfo | BuiltinHover | LanguageHover; symbol?: BoundSymbol } | null {
  const named = candidatesAt(services, fileId, line, col).get(label)?.named;
  if (!named) return null;
  if ("symbol" in named) return { info: services.describeSymbol(named.symbol), symbol: named.symbol };
  if ("modifier" in named) return { info: named.modifier };
  const info = "macro" in named ? services.describeMacro(named.macro) : describeBuiltin(named.builtin, named.object, services.unit.rayTracing);
  return info && { info };
}

/** The kinds of declared names that the list has in a context. Where a type is written it also has the macros that stand for one. */
const NAME_KINDS: Record<Context, readonly string[]> = {
  member: [], name: [],
  type: ["struct", "typedef"], parameter: ["struct", "typedef"],
  declaration: ["struct", "typedef", "macro"],
  statement: ["function", "variable", "struct", "typedef", "macro"], expression: ["function", "variable", "struct", "typedef", "macro"],
};

/** The kinds of names that completion offers at a position, for names that the code does not know yet. */
export function nameKindsAt(services: UnitServices, fileId: string, line: number, col: number): readonly string[] {
  const place = placeAt(services, fileId, line, col);
  return place ? NAME_KINDS[place.context] : [];
}

/** The word before a position, and what can be written there. */
function placeAt(services: UnitServices, fileId: string, line: number, col: number) {
  const file = services.unit.result.files.get(fileId);
  if (!file) return null;
  const word = /[A-Za-z_][A-Za-z0-9_]*$/.exec(file.lineText(line).slice(0, Math.max(0, col - 1)))?.[0] ?? "";
  const wordStart = file.offsetOf({ line, col }) - word.length;
  const tokens = services.unit.result.tokens;
  const before = services.tokenBefore(fileId, wordStart);
  const visible = services.visibleAt(fileId, wordStart);
  const types = typeNames(services, visible);

  // The token before the word answers only when nothing but space and comments
  // lies between them (code in an inactive `#if` branch has no tokens).
  const previous = before >= 0 ? tokens[before] : null;
  const location = previous ? tokenLocation(previous) : null;
  const inFile = !!location && location.fileId === fileId && location.end <= wordStart;
  const between = withoutComments(file.text.slice(inFile ? location.end : 0, wordStart));
  const adjacent = inFile && !between.trim();
  const lastChar = between.trimEnd().at(-1) ?? "";
  const context: Context = !adjacent
    ? (lastChar === "." ? "member" : "expression")
    : contextOf(services, before, types);
  return { word, before, visible, types, adjacent, context };
}

function candidatesAt(services: UnitServices, fileId: string, line: number, col: number): Candidates {
  const out: Candidates = new Map();
  const place = placeAt(services, fileId, line, col);
  if (!place) return out;
  const { word, before, visible, types, adjacent, context } = place;

  const add: Add = (label, kind, detail, sortText, named) => {
    if (!out.has(label) && matches(label, word)) out.set(label, { item: { label, kind, detail, sortText }, named });
  };

  if (context === "member") {
    const objectType = adjacent ? services.unit.bound.memberObjects.get(before) : undefined;
    if (objectType) addMembers(services, objectType, add);
    return out;
  }
  if (context === "name") return out;
  const modified = adjacent ? modifiedAt(services, before, context, types) : null;
  for (const word of modified ? nextModifiers(modified.place, modified.written) : []) {
    const info = modifierHover(word);
    add(word, "keyword", "", RANK.keyword, info ? { modifier: info } : undefined);
  }
  if (context === "type" || context === "parameter" || context === "declaration") {
    addTypes(services, types, add);
    if (context === "declaration") {
      addMacros(services, add);
      (modified?.place === "field" ? ["struct"] : DECLARATION_KEYWORDS).forEach((k) => add(k, "keyword", "", RANK.keyword));
    }
    return out;
  }
  for (const s of [...visible].sort((a, b) => declarationRank(a) - declarationRank(b))) {
    if (s.kind === "struct" || s.kind === "typedef" || s.kind === "cbuffer") continue;
    const local = s.kind === "parameter" || s.kind === "field" || (s.kind === "variable" && s.container !== null);
    const rank = local ? RANK.local : s.kind === "function" ? RANK.function : RANK.global;
    add(s.name, s.kind, s.kind === "function" ? functionDetail(s) : typeToString(s.type), rank, { symbol: s });
  }
  addTypes(services, types, add);
  addMacros(services, add);
  for (const n of intrinsicNames(services.unit.rayTracing)) add(n, "function", "intrinsic", RANK.intrinsic, { builtin: n });
  if (services.unit.rayTracing || /^(?:RAY_|HIT_KIND_|CANDIDATE_|COMMITTED_)/.test(word)) {
    for (const name of dxrValueNames) add(name, "variable", "uint", RANK.intrinsic);
  }
  (context === "statement" ? STATEMENT_KEYWORDS : []).concat(EXPRESSION_KEYWORDS).forEach((k) => add(k, "keyword", "", RANK.keyword));
  return out;
}

// A comment that is not closed stays: the word is written inside it.
const withoutComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\/|\/\/.*\n/g, " ");

// The letters of `word` appear in `label` in order, ignoring case.
function matches(label: string, word: string): boolean {
  if (!word) return true;
  const lower = label.toLowerCase();
  let at = 0;
  for (const ch of word.toLowerCase()) {
    at = lower.indexOf(ch, at);
    if (at < 0) return false;
    at += 1;
  }
  return true;
}

// A capital after a small letter or a digit, the last one of several before a small letter, and what follows a `_`.
const WORD_STARTS = /(?<![A-Za-z0-9])[A-Za-z0-9]|(?<=[a-z0-9])[A-Z]|(?<=[A-Z])[A-Z](?=[a-z])/g;

/**
 * How well a name fits the word typed so far, for names that are too many to
 * list them all: 0 when it begins with the word as it is typed, 1 in another
 * case, 2 when the word begins at a later word of the name (`mainlight` in
 * `GetMainLight`); null when it does not fit. The `_` of a name may be left out.
 */
export function nameFit(name: string, typed: string): 0 | 1 | 2 | null {
  if (name.startsWith(typed)) return 0;
  const word = typed.toLowerCase();
  const plain = (text: string) => word.includes("_") ? text.toLowerCase() : text.toLowerCase().replaceAll("_", "");
  const whole = plain(name);
  if (whole.startsWith(word)) return 1;
  // One or two letters are at the start of some word in most names.
  if (word.length < 3 || !whole.includes(word)) return null;
  return [...name.matchAll(WORD_STARTS)].some(({ index }) => plain(name.slice(index)).startsWith(word)) ? 2 : null;
}

type TypeNames = { user: BoundSymbol[]; macros: Map<string, string>; all: Set<string> };

// Type names usable at the cursor: the builtin ones, the visible structs and
// typedefs, and object-like macros that stand for a type (`real3`, `half`).
function typeNames(services: UnitServices, visible: readonly BoundSymbol[]): TypeNames {
  const user = visible.filter((s) => s.kind === "struct" || s.kind === "typedef");
  const all = new Set<string>([...NUMERIC_TYPES, ...OBJECT_TYPES, ...OTHER_TYPES, ...user.map((s) => s.name)]);
  const isType = (name: string) => all.has(name) || isNumericTypeName(name) || isObjectName(name);
  const macros = new Map<string, string>();
  // A macro may name another type macro; a few rounds reach every chain.
  for (let changed = true; changed;) {
    changed = false;
    for (const def of services.unit.result.macroDefinitions) {
      if (def.params !== null || def.body.length !== 1 || macros.has(def.name) || !isType(def.body[0].text)) continue;
      macros.set(def.name, def.body[0].text);
      all.add(def.name);
      changed = true;
    }
  }
  return { user, macros, all };
}

const isTemplateType = (name: string) => isObjectName(name) || name === "vector" || name === "matrix";

function contextOf(services: UnitServices, before: number, types: TypeNames): Context {
  const tokens = services.unit.result.tokens;
  const text = (i: number) => (i >= 0 ? tokens[i].text : "");
  const isTypeToken = (i: number) => i >= 0 && (types.all.has(text(i)) || isNumericTypeName(text(i)) || isObjectName(text(i)) || text(i) === ">");
  const t = text(before);
  if (t === ".") return "member";
  if (MODIFIERS.has(t)) return "type";
  if (t === "<" && isTemplateType(text(before - 1))) return "type";
  if (t === "(" || t === ",") {
    const open = openParen(services, before);
    // `Type name(`: a function's parameter list, at file scope (a call is in a body).
    if (open !== null && tokens[open - 1]?.kind === "identifier" && isTypeToken(open - 2) && !isInBody(services, open)) return "parameter";
    return "expression";
  }
  if (t === "typedef") return "type";
  if (["struct", "cbuffer", "tbuffer", "namespace"].includes(t)) return "name";
  if (tokens[before]?.kind === "identifier" && isTypeToken(before)) return "name";
  const blockStart = t === "{" && !["=", ",", "{"].includes(text(before - 1));
  if (before < 0 || t === ";" || t === "}" || blockStart) {
    return scopeAt(services.unit.bound, before) === 0 ? "declaration" : "statement";
  }
  return "expression";
}

/** The scope of a function begins with its declaration, before the `{` of its body. */
function isInBody(services: UnitServices, at: number): boolean {
  const { first } = services.unit.bound.scopes[scopeAt(services.unit.bound, at)];
  const { tokens } = services.unit.result;
  return scopeAt(services.unit.bound, at) !== 0 && tokens.slice(first, at).some(({ text }) => text === "{");
}

/** The declaration that starts at the cursor: what kind it is of, and the modifiers it has before the cursor. Null where none does. */
function modifiedAt(services: UnitServices, before: number, context: Context, types: TypeNames): { place: keyof typeof USUAL_MODIFIERS; written: string[] } | null {
  if (context === "parameter") return { place: "parameter", written: [] };
  if (context === "statement") return { place: "local", written: [] };
  if (context === "declaration") return { place: isInStruct(services, before) ? "field" : "global", written: [] };
  const tokens = services.unit.result.tokens;
  let start = before;
  while (start >= 0 && MODIFIERS.has(tokens[start].text)) start -= 1;
  if (context !== "type" || start === before) return null;
  // Without the modifiers the same place would start a declaration.
  const place = modifiedAt(services, start, contextOf(services, start, types), types)?.place;
  return place ? { place, written: tokens.slice(start + 1, before + 1).map(({ text }) => text) } : null;
}

/** Whether the innermost block that is open after the token is that of a struct. */
function isInStruct(services: UnitServices, from: number): boolean {
  const tokens = services.unit.result.tokens;
  let open = from;
  for (let depth = 0; open >= 0; open -= 1) {
    if (tokens[open].text === "}") depth += 1;
    else if (tokens[open].text === "{" && depth-- === 0) break;
  }
  for (let i = open - 1; i >= 0 && !/^[;{}]$/.test(tokens[i].text); i -= 1) if (/^(?:struct|class)$/.test(tokens[i].text)) return true;
  return false;
}

// The `(` that the token at `from` is inside of; null past a statement or block boundary.
function openParen(services: UnitServices, from: number): number | null {
  const tokens = services.unit.result.tokens;
  let depth = 0;
  for (let i = from; i >= 0; i -= 1) {
    const t = tokens[i].text;
    if (t === ")") depth += 1;
    else if (t === "(") {
      if (depth === 0) return i;
      depth -= 1;
    } else if (t === ";" || t === "{" || t === "}") return null;
  }
  return null;
}

type Add = (label: string, kind: string, detail: string, sortText: string, named?: Named) => void;

function functionDetail(s: BoundSymbol): string {
  return `${typeToString(s.type)}(${s.params?.labels.join(", ") ?? ""})`;
}

function addMembers(services: UnitServices, type: Type, add: Add): void {
  if (type.k === "struct") {
    const members = services.unit.bound.structs.get(type.symbolId);
    for (const s of members?.fields.values() ?? []) add(s.name, "field", typeToString(s.type), RANK.member, { symbol: s });
    for (const s of members?.methods ?? []) add(s.name, "method", functionDetail(s), RANK.method, { symbol: s });
  } else if (type.k === "vector" || type.k === "scalar") {
    const n = type.k === "vector" ? type.n : 1;
    for (const set of ["xyzw", "rgba"]) for (let k = 0; k < n; k += 1) add(set[k], "field", type.base, RANK.member);
    add("xyzw".slice(0, n), "field", typeToString(type), RANK.member);
  } else if (type.k === "matrix") {
    for (let r = 0; r < type.rows; r += 1) {
      for (let c = 0; c < type.cols; c += 1) {
        add(`_m${r}${c}`, "field", type.base, RANK.member);
        add(`_${r + 1}${c + 1}`, "field", type.base, RANK.member);
      }
    }
  } else if (type.k === "object") {
    for (const [name, field] of dxrRecordFields.get(type.name) ?? []) add(name, "field", typeToString(field), RANK.member);
    // Only the methods this type has (no `Sample` on an RW texture), with the first overload's parameters.
    for (const { name, first } of methodNames(type)) add(name, "method", `${first.head.split(" ")[0]}(${first.params.join(", ")})`, RANK.method, { builtin: name, object: type });
  }
}

function addTypes(services: UnitServices, types: TypeNames, add: Add): void {
  for (const s of types.user) add(s.name, s.kind, s.kind === "typedef" ? typeToString(s.type) : "struct", RANK.userType, { symbol: s });
  for (const macro of services.unit.macros.symbols.values()) {
    const target = types.macros.get(macro.name);
    if (target !== undefined) add(macro.name, "type", `#define ${macro.name} ${target}`, RANK.typeMacro, { macro });
  }
  for (const name of [...NUMERIC_TYPES, ...OBJECT_TYPES, ...OTHER_TYPES]) add(name, "type", "", RANK.builtinType);
}

function addMacros(services: UnitServices, add: Add): void {
  for (const m of services.unit.macros.symbols.values()) {
    add(m.name, "macro", m.directive ? `#pragma ${m.directive}` : m.functionLike ? `#define ${m.name}(...)` : "#define", RANK.macro, { macro: m });
  }
}
