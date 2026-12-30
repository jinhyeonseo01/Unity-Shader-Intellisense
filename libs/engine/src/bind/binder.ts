// Binder + type checker: one pass over the AST with a scope stack.
//
// Produces the symbol table (with types), the occurrence table (identifier
// token -> symbol, including struct members and methods) and per-token types
// for hover. Calls are resolved with C++-style conversion ranking: a candidate
// wins when it is at least as good for every argument and better for one.
//
// Scopes: file (globals, functions, structs, cbuffer members) -> function
// (parameters) -> blocks. Values are visible only after their declaration;
// functions may be referenced before their definition (resolved at the end).
// A struct's fields and methods are visible in all its methods, whatever their
// order, and the variables of a `for` stay visible after it.
// The scopes stay in the result as a tree over token spans, so that a later
// question ("what is visible here?", `visibleSymbols`) gets the same answer
// the binder had at that point.

import type { Location, MacroDefinition, PPToken, PreprocessResult } from "../preprocess/preprocessor";
import { foldConstant, listComponents } from "./expression-facts";
import type { Decl, Expr, FunctionDecl, Param, Stmt, StructDecl, TranslationUnitAst, TypeRef, VarDecl } from "../hlsl/ast";
import { commonType, componentCount, conversionCost, takesOutput, type StructShape } from "../types/conversion";
import { T, OBJECT_TYPE_RE, isNumeric, parseNumericTypeName, typeToString, withBase, type Type } from "../types/type";
import { fitsSignature, hasIndexedField, hasMethod, intrinsicSignatures, isDescribed, isNewerMethod } from "../types/builtin-signatures";
import { intrinsicReturnType, methodReturnType, objectIndexType, swizzleType } from "../types/builtins";
import { dxrRecordFields, dxrValueNames } from "../types/dxr";
import { DXR_TYPES } from "../types/type";
import { isBuiltinTypeName } from "../hlsl/parser";
import { declarationSymbolId, keywordSitesOfPragmaLine, type MacroDeclaration, type MacroDeclarationTable } from "../profile/macro-declarations";
import { isAnalysisHost } from "../unit/builtin-hosts";

// Type name of `struct { ... } name;` declarators (hover shows it).
const ANONYMOUS_STRUCT = "struct { ... }";

export type SymbolKind = "function" | "variable" | "parameter" | "field" | "struct" | "cbuffer" | "typedef";

export type BoundSymbol = {
  id: string;
  kind: SymbolKind;
  name: string;
  declToken: number;
  location: Location; // expansion location if declared through a macro
  container: string | null; // owning struct/cbuffer/function symbol id
  typeName: string | null;
  type: Type; // value type; for functions the return type
  // Functions only. `labels`: each parameter as written for display, e.g.
  // "inout float3 normalWS" or "float scale = 1.0" (signature help, hover);
  // `labelTypes`: where the type is in each label, [start, length].
  // `outputs`: which are `out` or `inout`.
  params?: { types: Type[]; required: number; outputs: boolean[]; labels: string[]; labelTypes: Array<[number, number]> };
  // Functions only: declared without a body. A prototype and its definition
  // can sit in different files (URP's *.deprecated.hlsl headers declare what
  // the main header defines); navigation and overload lists prefer the definition.
  prototype?: true;
  // Variables, parameters and fields: `static`, `const`, `out` and such, as written.
  modifiers?: readonly string[];
  // `A::B` of what `namespace A { namespace B { ... } }` declares; the file scope holds it by its last name.
  namespace?: string;
  semantic?: string; // fields and parameters
  init?: Expr; // variables
  // The whole number its initializer gives, which it keeps if it is constant.
  value?: number;
};

/** Whether the symbol always has its initializer's value. A `const` global without `static` is set from outside. */
export const isConstant = ({ kind, container, modifiers = [] }: BoundSymbol): boolean =>
  kind !== "parameter" && modifiers.includes("const") && (container !== null || modifiers.includes("static"));

export type OccurrenceRole = "decl" | "read" | "write" | "call" | "type";
export type Occurrence = { token: number; symbolId: string; role: OccurrenceRole };

export type CallResolution = { token: number; symbolId: string | null; candidates: number; ambiguous: boolean; intrinsic: boolean };

/**
 * A scope over a token span (inclusive): the file (index 0), a function (its
 * parameters), a block or a `for`. `symbols`: the ids declared in it, in
 * declaration order; a method's scope also lists its struct's fields.
 * `loop`: it is a `for`, whose variables the scope that holds it still sees after it.
 * Scopes are in pre-order, so a scope comes after the one that holds it.
 */
export type BindScope = { parent: number | null; first: number; last: number; symbols: string[]; loop?: true };

/**
 * A problem the binder found, as facts; language-service/diagnostics.ts words
 * them. Tokens are unit token indices, `first`..`last` an expression's span.
 * Each is a case HLSL compilers reject where every type involved is known: an
 * unknown type never reports more. Whether values fit their places is for
 * check/checker.ts to say.
 */
export type BindIssue =
  | { kind: "unknownType"; token: number; name: string }
  | { kind: "noOverload"; token: number; name: string; candidates: string[]; args: Type[] }
  | { kind: "swizzle"; token: number; name: string; object: Type }
  // `struct`: the object's, where it is one.
  | { kind: "unknownMember"; token: number; name: string; object: Type; struct?: BoundSymbol }
  // A function, a type or a buffer where a value is read, and a value that is called.
  | { kind: "notAValue"; token: number; symbol: BoundSymbol }
  | { kind: "notAFunction"; token: number; symbol: BoundSymbol };

export type BindResult = {
  symbols: Map<string, BoundSymbol>;
  occurrences: Occurrence[];
  tokenTypes: Map<number, Type>; // identifier / member tokens -> value type
  calls: CallResolution[];
  unresolved: number[]; // identifier tokens with no visible declaration
  globals: ReadonlyMap<string, readonly BoundSymbol[]>; // the file scope at the end of the unit
  scopes: BindScope[];
  memberObjects: Map<number, Type>; // each member access's `.` token -> the type of the object before it
  issues: BindIssue[];
  structs: ReadonlyMap<string, StructMembers>; // by the symbol id of a struct's type
};

export function tokenLocation(token: PPToken): Location {
  return token.expansion ?? { fileId: token.fileId, start: token.start, end: token.end };
}

// Parameter modifiers worth showing in a signature (not `static`, `precise`, ...).
const SHOWN_PARAM_MODIFIERS = new Set(["in", "out", "inout", "uniform", "const"]);

// Tokens as written, a space where the source had one.
function spell(tokens: PPToken[], first: number, last: number): string {
  let out = "";
  for (let i = first; i <= last; i += 1) out += (i > first && tokens[i].leadingSpace ? " " : "") + tokens[i].text;
  return out;
}

function paramLabel(p: Param, type: Type, tokens: PPToken[]): { label: string; type: [number, number] } {
  const modifiers = p.modifiers.filter((m) => SHOWN_PARAM_MODIFIERS.has(m));
  // An array parameter reads as written: `float weights[4]`, not `float[4] weights`.
  let declarator = p.name ?? "";
  let shownType = type;
  while (shownType.k === "array" && p.name) {
    declarator += `[${shownType.size ?? ""}]`;
    shownType = shownType.elem;
  }
  const typeText = typeToString(shownType);
  const label = [...modifiers, typeText, declarator].filter(Boolean).join(" ");
  const typeStart = modifiers.length > 0 ? modifiers.join(" ").length + 1 : 0;
  return { label: p.init ? `${label} = ${spell(tokens, p.init.first, p.init.last)}` : label, type: [typeStart, typeText.length] };
}

const COMPARISON = new Set(["==", "!=", "<", ">", "<=", ">="]);

export function literalType(text: string, literalKind: string): Type {
  if (literalKind === "bool") return T.scalar("bool");
  if (literalKind === "string") return text.startsWith("'") ? T.scalar("int") : T.string;
  if (/^0[xX]/.test(text)) return /[uU]/.test(text) ? T.scalar("uint") : T.scalar("int");
  if (/[hH]$/.test(text)) return T.scalar("half");
  if (/[.eE]|[fF]$/.test(text)) return T.scalar("float");
  return /[uU]/.test(text) ? T.scalar("uint") : T.scalar("int");
}

type Names = Map<string, BoundSymbol[]>;
/** `ended`: the variables of the `for` statements that ended in the scope. A name of the scope itself comes first. */
type OpenScope = { names: Names; ended: Names | null };
export type StructMembers = Omit<StructShape, "fields"> & { fields: Map<string, BoundSymbol>; methods: BoundSymbol[] };

type DeclaredAs = { idSuffix?: string; modifiers?: readonly string[]; semantic?: string | null };
type PendingCall = { token: number; name: string; namespace?: string; args: Type[] };
type BindPrefix = {
  rayTracing: boolean;
  symbols: Map<string, BoundSymbol>;
  occurrences: Occurrence[];
  tokenTypes: Map<number, Type>;
  calls: CallResolution[];
  unresolved: number[];
  pendingCalls: PendingCall[];
  globals: Map<string, BoundSymbol[]>;
  scopes: BindScope[];
  memberObjects: Map<number, Type>;
  issues: BindIssue[];
  structs: Map<string, StructMembers>;
  imports: Set<string>;
};

const bindPrefixes = new WeakMap<readonly Decl[], BindPrefix>();

export function bindUnit(ast: TranslationUnitAst, tokens: PPToken[], prefix?: readonly Decl[], rayTracing = false): BindResult {
  const cached = prefix && bindPrefixes.get(prefix);
  const saved = cached?.rayTracing === rayTracing ? cached : undefined;
  const symbols = new Map(saved?.symbols);
  const occurrences: Occurrence[] = saved?.occurrences.slice() ?? [];
  const tokenTypes = new Map(saved?.tokenTypes);
  const calls: CallResolution[] = saved?.calls.slice() ?? [];
  const unresolved: number[] = saved?.unresolved.slice() ?? [];
  const pendingCalls: PendingCall[] = saved?.pendingCalls.slice() ?? [];
  const globals: Names = new Map(saved?.globals);
  const scopes: OpenScope[] = [{ names: globals, ended: null }];
  // The scope tree, and the tree node of each entry of `scopes`.
  const scopeTree: BindScope[] = [{ parent: null, first: 0, last: Math.max(0, tokens.length - 1), symbols: saved?.scopes[0].symbols.slice() ?? [] }];
  if (saved) for (let i = 1; i < saved.scopes.length; i++) scopeTree.push(saved.scopes[i]);
  const scopeNodes: number[] = [0];
  const memberObjects = new Map(saved?.memberObjects);
  const issues: BindIssue[] = saved?.issues.slice() ?? [];
  const structs = new Map(saved?.structs);
  // The struct of the method that is being bound: the type of `this`.
  let self: Type | null = null;
  let namespace: string | undefined;
  // The names of `using namespace N;` and `using N::f;`.
  const imports = new Set(saved?.imports);

  const declare = (kind: SymbolKind, name: string, declToken: number, container: string | null, typeName: string | null, type: Type, { idSuffix = "", modifiers = [], semantic }: DeclaredAs = {}): BoundSymbol => {
    const location = tokenLocation(tokens[declToken]);
    const local = container !== null && (kind === "parameter" || (kind === "variable" && scopes.length > 1));
    const base = local
      ? `${container}/${kind}:${name}@${location.start}` // locals: kind + declaration position, same in every unit
      : `${location.fileId}#${kind}:${kind === "field" || (kind === "function" && container) ? `${container!.split(":").pop()}.` : ""}${name}${idSuffix}`;
    let id = base;
    for (let n = 2; symbols.has(id); n += 1) id = `${base}~${n}`; // same name in another #if branch / prototype
    const symbol: BoundSymbol = { id, kind, name, declToken, location, container, typeName, type };
    if (modifiers.length) symbol.modifiers = modifiers;
    if (semantic) symbol.semantic = semantic;
    if (namespace && !local) symbol.namespace = namespace;
    symbols.set(id, symbol);
    if (kind === "field") {
      if (container) structs.get(container)?.fields.set(name, symbol);
    } else if (!(kind === "function" && container)) {
      const { names } = scopes[scopes.length - 1];
      const list = names.get(name);
      names.set(name, list ? [...list, symbol] : [symbol]);
      scopeTree[scopeNodes[scopeNodes.length - 1]].symbols.push(id);
    }
    occurrences.push({ token: declToken, symbolId: id, role: "decl" });
    tokenTypes.set(declToken, type);
    return symbol;
  };

  /** `token`, the name of `expr` if it is an expression's, stands for `symbol`. */
  const refer = (token: number, symbol: BoundSymbol, role: OccurrenceRole, expr?: Expr) => {
    occurrences.push({ token, symbolId: symbol.id, role });
    tokenTypes.set(token, symbol.type);
    if (expr) expr.symbolId = symbol.id;
  };

  /** The struct that `S` of `S::member` names. `token` is the one of `S`. */
  const ownerStruct = (owner: string, token: number): Extract<Type, { k: "struct" }> | null => {
    const named = lookup(owner, token)?.find((s) => s.kind === "struct" || s.kind === "typedef");
    if (named?.type.k !== "struct") return structs.has(missingId(owner)) ? T.struct(owner, missingId(owner)) : null;
    occurrences.push({ token, symbolId: named.id, role: "type" });
    return named.type;
  };
  // A header can define the methods of a struct that another one declares.
  const missingId = (owner: string) => `?struct:${owner}`;
  const missingStruct = (owner: string) => {
    const id = missingId(owner);
    structs.set(id, { fields: new Map(), methods: [], bases: [], partial: true });
    return T.struct(owner, id);
  };

  /** `token` is the one of the last name of `A::B::name`. */
  const lookup = (qualifiedName: string, token: number): BoundSymbol[] | null => {
    const separator = qualifiedName.lastIndexOf("::");
    const name = separator >= 0 ? qualifiedName.slice(separator + 2) : qualifiedName;
    const owner = separator > 0 ? ownerStruct(qualifiedName.slice(0, separator), token - 2) : null;
    if (owner) {
      const members = structs.get(owner.symbolId);
      const field = members?.fields.get(name);
      const methods = members?.methods.filter((method) => method.name === name);
      return field ? [field] : methods?.length ? methods : null;
    }
    const qualifier = separator > 0 ? qualifiedName.slice(0, separator) : null;
    for (let i = qualifier === null ? scopes.length - 1 : 0; i > 0; i -= 1) {
      const found = scopes[i].names.get(name) ?? scopes[i].ended?.get(name);
      if (found) return found;
    }
    return inNamespace(globals.get(name), qualifier);
  };

  /** Those of the file scope's `found` that the name means here: from the open namespace outward, or in `qualifier`. */
  const inNamespace = (found: BoundSymbol[] | undefined, qualifier: string | null): BoundSymbol[] | null => {
    if (!found || (!qualifier && !namespace && !found.some((symbol) => symbol.namespace))) return found ?? null;
    const imported = (symbol: BoundSymbol) => !qualifier && symbol.namespace !== undefined && (imports.has(symbol.namespace) || imports.has(`${symbol.namespace}::${symbol.name}`));
    for (let open = namespace ?? ""; ; open = open.slice(0, Math.max(0, open.lastIndexOf("::")))) {
      const wanted = [open, qualifier].filter(Boolean).join("::");
      // `E::A` of `enum E { A }`.
      const visible = found.filter((symbol) => (symbol.namespace ?? "") === wanted || imported(symbol) || (qualifier !== null && symbol.typeName === qualifier && symbol.modifiers?.includes("static")));
      if (visible.length) return visible;
      if (!open) return null;
    }
  };

  // ---- types ----
  const typeOfRef = (ref: TypeRef, arrayDims: Array<Expr | null> = []): Type => typeOfDims(resolveTypeName(ref), arrayDims);

  const typeOfDims = (elem: Type, arrayDims: Array<Expr | null>): Type => {
    arrayDims.forEach((dim) => bindExpr(dim));
    return arrayDims.reduceRight((type, dim) => T.array(type, dim?.constant ?? null), elem);
  };

  const resolveTypeName = (ref: TypeRef): Type => {
    ref.type = typeOfName(ref);
    return ref.type;
  };

  const typeOfName = (ref: TypeRef): Type => {
    const numeric = parseNumericTypeName(ref.name);
    if (numeric) return numeric;
    const args = ref.templateArgs;
    if (ref.name === "vector" || ref.name === "matrix") {
      const elem = args[0]?.kind === "TypeRef" ? resolveTypeName(args[0]) : T.scalar("float");
      const base = isNumeric(elem) ? elem.base : "float";
      const n = (i: number, d: number) => (args[i]?.kind === "IntArg" ? Number.parseInt((args[i] as { value: string }).value, 10) : d);
      return ref.name === "vector" ? T.vector(base, n(1, 4)) : T.matrix(base, n(1, 4), n(2, 4));
    }
    if (ref.name === "void") return T.void;
    if (ref.name === "string") return T.string;
    const found = lookup(ref.name, ref.nameToken);
    const named = found?.find((s) => s.kind === "struct" || s.kind === "typedef");
    if (named) {
      occurrences.push({ token: ref.nameToken, symbolId: named.id, role: "type" });
      return named.type;
    }
    if (DXR_TYPES.includes(ref.name)) {
      const flags = ref.name === "RayQuery" && args[0]?.kind === "IntArg" ? args[0].value : undefined;
      const type = T.object(ref.name, [], flags);
      tokenTypes.set(ref.nameToken, type);
      return type;
    }
    if (OBJECT_TYPE_RE.test(ref.name) || /^(RW|RasterizerOrdered)/.test(ref.name)) {
      return T.object(ref.name, args.filter((a): a is TypeRef => a.kind === "TypeRef").map(resolveTypeName));
    }
    if (!isBuiltinTypeName(ref.name)) issues.push({ kind: "unknownType", token: ref.nameToken, name: ref.name });
    return T.unknown;
  };

  // ---- calls ----
  // `matched`: some candidate takes these arguments (an unknown argument type
  // converts to anything); otherwise `symbol` is a fallback by arity.
  const pickOverload = (candidates: BoundSymbol[], args: Type[]): { symbol: BoundSymbol | null; ambiguous: boolean; matched: boolean } => {
    const viable: Array<{ symbol: BoundSymbol; costs: number[] }> = [];
    for (const c of candidates) {
      const p = c.params;
      if (!p) continue;
      if (args.length < p.required || args.length > p.types.length) continue;
      const costs = args.map((a, i) => (p.outputs[i] && !takesOutput(p.types[i], a) ? Infinity : conversionCost(a, p.types[i], structs)));
      if (costs.some((x) => x === Infinity)) continue;
      viable.push({ symbol: c, costs });
    }
    if (viable.length === 0) {
      // fall back to arity-only match so navigation still works
      const byArity = candidates.filter((c) => c.params && args.length >= c.params.required && args.length <= c.params.types.length);
      return { symbol: byArity[0] ?? null, ambiguous: byArity.length > 1, matched: false };
    }
    const better = (a: number[], b: number[]) => a.every((x, i) => x <= b[i]) && a.some((x, i) => x < b[i]);
    const undominated = viable.filter((v) => !viable.some((w) => w !== v && better(w.costs, v.costs)));
    // What that ranking leaves tied, HLSL compilers settle by the worst
    // conversion: `PositivePow(float3, float)` takes the float3 overload (a
    // splat) over the float one (a truncation).
    const worst = (v: { costs: number[] }) => Math.max(0, ...v.costs);
    const least = Math.min(...undominated.map(worst));
    const best = undominated.filter((v) => worst(v) === least);
    // identical signatures (prototype + definition) are not ambiguity; the call
    // goes to the definition
    const distinct = new Set(best.map((b) => b.symbol.params!.types.map((t) => t.key).join(",")));
    const bodies = best.filter((b) => !b.symbol.prototype);
    const pool = bodies.length > 0 ? bodies : best;
    const definition = pool.find((b) => b.symbol.id.indexOf("~") < 0) ?? pool[pool.length - 1];
    return { symbol: definition.symbol, ambiguous: distinct.size > 1, matched: true };
  };

  const noOverload = (token: number, name: string, functions: BoundSymbol[], args: Type[]) => {
    issues.push({ kind: "noOverload", token, name, candidates: functions.filter((f) => !f.prototype).map((f) => f.id), args });
  };

  /** `callee`: the expression that names what is called. */
  const resolveCall = (nameToken: number, name: string, candidates: BoundSymbol[] | null, args: Type[], callee: Expr, member = false): Type => {
    const functions = (candidates ?? []).filter((s) => s.kind === "function");
    const recordIntrinsic = (intrinsic: Type) => {
      calls.push({ token: nameToken, symbolId: null, candidates: 0, ambiguous: false, intrinsic: true });
      tokenTypes.set(nameToken, intrinsic);
      return intrinsic;
    };
    if (candidates?.length && !functions.length && ["variable", "parameter", "field"].includes(candidates[0].kind)) {
      refer(nameToken, candidates[0], "read", callee);
      issues.push({ kind: "notAFunction", token: nameToken, symbol: candidates[0] });
      return T.unknown;
    }
    if (functions.length > 0) {
      const { symbol, ambiguous, matched } = pickOverload(functions, args);
      // A function named like an intrinsic is one more overload of it, as Core's wrapper of TraceRay.
      const intrinsic = !matched && !member && intrinsicSignatures(name, rayTracing).some((signature) => fitsSignature(signature, args, structs))
        ? intrinsicReturnType(name, args, rayTracing) : null;
      if (intrinsic) return recordIntrinsic(intrinsic);
      if (!matched) noOverload(nameToken, name, functions, args);
      calls.push({ token: nameToken, symbolId: symbol?.id ?? null, candidates: functions.length, ambiguous, intrinsic: false });
      if (symbol) {
        refer(nameToken, symbol, "call", callee);
        return symbol.type;
      }
      return T.unknown;
    }
    const intrinsic = intrinsicReturnType(name, args, rayTracing && !member);
    if (intrinsic) return recordIntrinsic(intrinsic);
    pendingCalls.push({ token: nameToken, name, namespace, args });
    return T.unknown;
  };

  // ---- expressions ----
  const memberOf = (objectType: Type, expr: Extract<Expr, { kind: "Member" }>, role: OccurrenceRole): Type => {
    const { name, token } = expr;
    let t = objectType;
    while (t.k === "array") t = t.elem;
    if (t.k === "object" && t.name === "ConstantBuffer" && t.args[0]) t = t.args[0];
    // Only an element has members; they are still found, for the reader.
    if (objectType.k === "array" && name !== "Length") issues.push({ kind: "unknownMember", token, name, object: objectType });
    if (t.k === "struct") {
      const members = structs.get(t.symbolId);
      const field = members?.fields.get(name);
      if (field) {
        refer(token, field, role, expr);
        return field.type;
      }
      if (objectType.k !== "array") unknownMember(t, name, token);
      return T.unknown;
    }
    const field = t.k === "object" ? dxrRecordFields.get(t.name)?.get(name) : undefined;
    if (field) {
      tokenTypes.set(token, field);
      return field;
    }
    const swizzled = swizzleType(t, name);
    if (swizzled) {
      tokenTypes.set(token, swizzled);
      return swizzled;
    }
    // Letters of a swizzle that this type does not have (`.w` of a float3) or that mix sets (`.xg`).
    if (((t.k === "vector" || t.k === "scalar") && SWIZZLE_LETTERS.test(name)) || (t.k === "matrix" && MATRIX_SWIZZLE.test(name))) {
      issues.push({ kind: "swizzle", token, name, object: t });
    } else if (objectType.k !== "array" && !hasIndexedField(t, name)) unknownMember(t, name, token);
    return T.unknown;
  };

  const unknownMember = (object: Type, name: string, token: number) => {
    const known = object.k === "struct" ? structs.get(object.symbolId)?.partial === false : isNumeric(object) || isDescribed(object);
    if (known) issues.push({ kind: "unknownMember", token, name, object, struct: object.k === "struct" ? symbols.get(object.symbolId) : undefined });
  };

  const bindExpr = (expr: Expr | null, role: OccurrenceRole = "read"): Type => {
    if (!expr) return T.unknown;
    expr.valueType = typeOfExpr(expr, role);
    // A name's constant is its symbol's.
    if (expr.kind !== "Ident") expr.constant = foldConstant(expr);
    return expr.valueType;
  };

  const typeOfExpr = (expr: Expr, role: OccurrenceRole): Type => {
    switch (expr.kind) {
      case "Ident": {
        const found = lookup(expr.name, expr.token);
        if (found) {
          const pick = found[found.length - 1];
          refer(expr.token, pick, role === "type" && !NOT_VALUES.has(pick.kind) ? "read" : role, expr);
          if (NOT_VALUES.has(pick.kind)) {
            if (role !== "type") issues.push({ kind: "notAValue", token: expr.token, symbol: pick });
            return T.unknown;
          }
          expr.constant = isConstant(pick) ? pick.value : undefined;
          return pick.type;
        }
        if (expr.name === "true" || expr.name === "false") {
          expr.constant = Number(expr.name === "true");
          return T.scalar("bool");
        }
        if (expr.name === "this" && self) {
          tokenTypes.set(expr.token, self);
          return self;
        }
        if (dxrValueNames.has(expr.name)) {
          const type = T.scalar("uint");
          tokenTypes.set(expr.token, type);
          return type;
        }
        unresolved.push(expr.token);
        return T.unknown;
      }
      case "Literal":
        return literalType(expr.text, expr.literalKind);
      case "Call": {
        const candidates = expr.callee.kind === "Ident" ? lookup(expr.callee.name, expr.callee.token) : null;
        // `sizeof` takes types, and so can a macro that is not defined here.
        const takesTypes = expr.callee.kind === "Ident" && !candidates && !intrinsicReturnType(expr.callee.name, [], rayTracing);
        const args = expr.args.map((a) => bindExpr(a, takesTypes ? "type" : "read"));
        if (expr.callee.kind === "Ident") return resolveCall(expr.callee.token, expr.callee.name, candidates, args, expr.callee);
        if (expr.callee.kind === "Member") {
          const objectType = bindExpr(expr.callee.object);
          memberObjects.set(expr.callee.dotToken, objectType);
          const method = expr.callee.name;
          const [given] = (expr.callee.typeArgs ?? []).map((type) => typeOfRef(type));
          if (given && objectType.k === "object" && /^(?:Load|Store)$/.test(method)) return method === "Load" ? given : T.void;
          if (objectType.k === "struct") {
            const members = structs.get(objectType.symbolId);
            const methods = (members?.methods ?? []).filter((m) => m.name === method);
            const field = members?.fields.get(method);
            if (field) return resolveCall(expr.callee.token, method, [field], args, expr.callee, true);
            if (!methods.length) {
              unknownMember(objectType, method, expr.callee.token);
              return T.unknown;
            }
            return resolveCall(expr.callee.token, method, methods, args, expr.callee, true);
          }
          const builtin = hasMethod(objectType, method) ? methodReturnType(objectType, method) : null;
          if (builtin) {
            tokenTypes.set(expr.callee.token, builtin);
            calls.push({ token: expr.callee.token, symbolId: null, candidates: 0, ambiguous: false, intrinsic: true });
            return builtin;
          }
          if (method && !(objectType.k === "object" && isNewerMethod(method))) unknownMember(objectType, method, expr.callee.token);
          return T.unknown;
        }
        bindExpr(expr.callee);
        return T.unknown;
      }
      case "Constructor": {
        const args = expr.args.map((a) => bindExpr(a));
        // A function can have the name of a struct.
        const functions = lookup(expr.type.name, expr.type.nameToken)?.filter(({ kind }) => kind === "function");
        return functions?.length ? resolveCall(expr.type.nameToken, expr.type.name, functions, args, expr) : typeOfRef(expr.type);
      }
      case "Member": {
        const objectType = bindExpr(expr.object, role === "write" ? "write" : "read");
        memberObjects.set(expr.dotToken, objectType);
        return expr.name ? memberOf(objectType, expr, role === "write" ? "write" : "read") : T.unknown;
      }
      case "Index": {
        const objectType = bindExpr(expr.object, role === "write" ? "write" : "read");
        bindExpr(expr.index);
        if (objectType.k === "array") return objectType.elem;
        if (objectType.k === "vector") return T.scalar(objectType.base);
        if (objectType.k === "matrix") return T.vector(objectType.base, objectType.cols);
        return objectIndexType(objectType) ?? T.unknown;
      }
      case "Unary": {
        const t = bindExpr(expr.operand, expr.op === "++" || expr.op === "--" ? "write" : "read");
        return expr.op === "!" && isNumeric(t) ? withBase(t, "bool") : t;
      }
      case "Binary": {
        const l = bindExpr(expr.left);
        const r = bindExpr(expr.right);
        const c = commonType(l, r);
        if (COMPARISON.has(expr.op) || expr.op === "&&" || expr.op === "||") return withBase(c, "bool");
        return c;
      }
      case "Assign": {
        const t = bindExpr(expr.target, "write");
        bindExpr(expr.value);
        return t;
      }
      case "Ternary": {
        const cond = bindExpr(expr.cond);
        const type = commonType(bindExpr(expr.then), bindExpr(expr.else));
        // `v > 0 ? 1 : 0` picks for each component of the condition.
        return type.k === "scalar" && isNumeric(cond) ? withBase(cond, type.base) : type;
      }
      case "Cast": {
        bindExpr(expr.operand);
        return typeOfRef(expr.type, expr.arrayDims);
      }
      case "InitList":
        expr.items.forEach((i) => bindExpr(i));
        return T.unknown;
      case "Comma": {
        let last: Type = T.unknown;
        for (const i of expr.items) last = bindExpr(i);
        return last;
      }
      default:
        return T.unknown;
    }
  };

  const bindVarDecl = (decl: VarDecl, kind: SymbolKind, container: string | null) => {
    for (const d of decl.declarators) {
      const type = typeOfRef(decl.type, d.arrayDims);
      // `static float S::k = 1;` gives the field its value.
      const field = d.owner ? structs.get(ownerStruct(d.owner, d.nameToken - 2)?.symbolId ?? "")?.fields.get(d.name) : undefined;
      if (field) {
        occurrences.push({ token: d.nameToken, symbolId: field.id, role: "write" });
        tokenTypes.set(d.nameToken, field.type);
        bindExpr(d.init);
        if (d.init?.constant !== undefined) field.value = d.init.constant;
        continue;
      }
      // The initializer sees the name already.
      const symbol = declare(kind, d.name, d.nameToken, container, decl.type.name, type, decl);
      bindExpr(d.init);
      if (d.init) symbol.init = d.init;
      // `float2 k[] = { 1, 2, 3, 4 };` has the size its initializer gives.
      if (type.k === "array" && d.arrayDims[0] === null && d.init?.kind === "InitList") {
        const [given, each] = [listComponents(d.init, structs), componentCount(type.elem, structs)];
        if (given && each && given % each === 0) {
          symbol.type = T.array(type.elem, given / each);
          tokenTypes.set(d.nameToken, symbol.type);
        }
      }
      if (type.k === "scalar" && d.init?.constant !== undefined) symbol.value = d.init.constant;
    }
  };

  const withScope = (span: { first: number; last: number }, fn: () => void, loop?: true): Names => {
    const scope: OpenScope = { names: new Map(), ended: null };
    scopes.push(scope);
    scopeTree.push({ parent: scopeNodes[scopeNodes.length - 1], first: span.first, last: span.last, symbols: [], ...(loop && { loop }) });
    scopeNodes.push(scopeTree.length - 1);
    try {
      fn();
    } finally {
      scopes.pop();
      scopeNodes.pop();
    }
    return scope.names;
  };

  /** The body of an `if` or a loop. A declaration without braces is visible only there. */
  const bindBranch = (stmt: Stmt | null, fnId: string) => {
    if (stmt?.kind === "DeclStmt") withScope(stmt, () => bindStmt(stmt, fnId));
    else bindStmt(stmt, fnId);
  };

  const bindCondition = (stmt: Extract<Stmt, { kind: "If" | "While" }>, fnId: string, body: () => void) => {
    const { init, cond } = stmt;
    if (!init) {
      bindExpr(cond);
      body();
      return;
    }
    withScope(stmt, () => {
      bindStmt(init, fnId);
      // The name is written once, as the declaration.
      const symbol = scopes[scopes.length - 1].names.values().next().value?.[0];
      Object.assign(cond, { symbolId: symbol?.id, valueType: symbol?.type });
      body();
    });
  };

  const bindStmt = (stmt: Stmt | null, fnId: string) => {
    if (!stmt) return;
    switch (stmt.kind) {
      case "Block":
        withScope(stmt, () => stmt.statements.forEach((s) => bindStmt(s, fnId)));
        return;
      case "DeclStmt":
        if (stmt.decl.kind === "VarDecl") bindVarDecl(stmt.decl, "variable", fnId);
        else bindDecl(stmt.decl);
        return;
      case "ExprStmt":
        bindExpr(stmt.expr);
        return;
      case "If":
        bindCondition(stmt, fnId, () => {
          bindBranch(stmt.then, fnId);
          bindBranch(stmt.else, fnId);
        });
        return;
      case "For": {
        const variables = withScope(stmt, () => {
          bindStmt(stmt.init, fnId);
          bindExpr(stmt.cond);
          bindExpr(stmt.step);
          bindBranch(stmt.body, fnId);
        }, true);
        const outer = scopes[scopes.length - 1];
        outer.ended = new Map([...outer.ended ?? [], ...variables]);
        return;
      }
      case "While":
        bindCondition(stmt, fnId, () => bindBranch(stmt.body, fnId));
        return;
      case "DoWhile":
        bindExpr(stmt.cond);
        bindBranch(stmt.body, fnId);
        return;
      case "Switch":
        bindExpr(stmt.value);
        bindStmt(stmt.body, fnId);
        return;
      case "Case":
      case "Return":
        bindExpr(stmt.value);
        return;
      default:
        return;
    }
  };

  const declareFunction = (fn: FunctionDecl, container: string | null): BoundSymbol => {
    const returnType = typeOfRef(fn.returnType);
    const paramTypes = fn.params.map((p) => typeOfRef(p.type, p.arrayDims));
    let required = fn.params.length;
    while (required > 0 && fn.params[required - 1].init) required -= 1;
    const signature = `(${paramTypes.map((t) => t.key).join(",")})`;
    const symbol = declare("function", fn.name, fn.nameToken, container, fn.returnType.name, returnType, { idSuffix: signature });
    const labels = fn.params.map((p, i) => paramLabel(p, paramTypes[i], tokens));
    const outputs = fn.params.map(({ modifiers }) => modifiers.includes("out") || modifiers.includes("inout"));
    symbol.params = { types: paramTypes, required, outputs, labels: labels.map((l) => l.label), labelTypes: labels.map((l) => l.type) };
    if (!fn.body) symbol.prototype = true;
    return symbol;
  };

  const bindBody = (fn: FunctionDecl, symbol: BoundSymbol, struct: Type | null) => {
    if (!fn.body) return;
    const { statements } = fn.body;
    withScope(fn, () => {
      fn.params.forEach((p, i) => {
        bindExpr(p.init);
        if (p.name !== null && p.nameToken !== null) declare("parameter", p.name, p.nameToken, symbol.id, p.type.name, symbol.params!.types[i], p);
      });
      const members = struct?.k === "struct" ? structs.get(struct.symbolId) : undefined;
      if (members) {
        const { names } = scopes[scopes.length - 1];
        const listed = scopeTree[scopeNodes[scopeNodes.length - 1]].symbols;
        const parameters = new Set(names.keys());
        for (const member of [...members.fields.values(), ...members.methods]) {
          if (parameters.has(member.name)) continue;
          names.set(member.name, [...(names.get(member.name) ?? []), member]);
          listed.push(member.id);
        }
      }
      const outer = self;
      self = struct;
      statements.forEach((s) => bindStmt(s, symbol.id));
      self = outer;
    });
  };

  const bindFunction = (fn: FunctionDecl) => {
    for (const { args } of fn.attributes) args.forEach((arg) => bindExpr(arg));
    // `float S::f() { ... }` defines a method that the struct declares.
    const struct = fn.owner ? ownerStruct(fn.owner, fn.nameToken - 2) ?? missingStruct(fn.owner) : null;
    const symbol = declareFunction(fn, struct?.symbolId ?? null);
    const members = struct && structs.get(struct.symbolId);
    // The members can be those of a saved prefix, which others use too.
    if (struct && members) structs.set(struct.symbolId, { ...members, methods: [...members.methods, symbol] });
    bindBody(fn, symbol, struct);
  };

  /** Declares the struct, its fields and its methods, and gives its type. */
  const bindStruct = (decl: StructDecl, first = decl.trailing[0]): Type => {
    // Anonymous `struct { ... } name;`: no struct symbol, but its fields
    // belong to the declared variable's type, so `name.field` resolves.
    // The container is named after the first declarator.
    let type: Type = T.unknown;
    if (decl.name !== null && decl.nameToken !== null) {
      const struct = declare("struct", decl.name, decl.nameToken, null, decl.name, T.unknown);
      type = struct.type = T.struct(decl.name, struct.id);
    } else if (first) type = T.struct(ANONYMOUS_STRUCT, `${tokenLocation(tokens[first.nameToken]).fileId}#struct:${first.name}`);
    const container = type.k === "struct" ? type.symbolId : null;
    const members = { fields: new Map<string, BoundSymbol>(), methods: [] as BoundSymbol[], bases: [] as string[], partial: !decl.body };
    for (const ref of decl.bases) {
      const base = typeOfRef(ref);
      const inherited = base.k === "struct" ? structs.get(base.symbolId) : undefined;
      if (base.k !== "struct" || !inherited || inherited.partial) members.partial = true;
      if (base.k !== "struct" || !inherited) continue;
      members.bases.push(base.symbolId, ...inherited.bases);
      inherited.fields.forEach((field, name) => members.fields.set(name, field));
      members.methods.push(...inherited.methods);
    }
    if (container) structs.set(container, members);
    for (const inner of decl.nested) {
      const innerType = bindStruct(inner);
      for (const d of inner.trailing) declare("field", d.name, d.nameToken, container, inner.name ?? ANONYMOUS_STRUCT, typeOfDims(innerType, d.arrayDims), d);
    }
    for (const field of decl.fields) {
      for (const d of field.declarators) declare("field", d.name, d.nameToken, container, field.type.name, typeOfRef(field.type, d.arrayDims), { modifiers: field.modifiers, semantic: d.semantic });
    }
    const methods = decl.methods.map((method) => declareFunction(method, container));
    // A method hides the inherited one with the same parameters.
    const signature = ({ name, params }: BoundSymbol) => `${name}(${params!.types.map((t) => t.key).join(",")})`;
    const own = new Set(methods.map(signature));
    members.methods = [...members.methods.filter((method) => !own.has(signature(method))), ...methods];
    decl.methods.forEach((method, i) => bindBody(method, methods[i], type));
    return type;
  };

  function bindUnitDecl(decl: Decl) {
    namespace = decl.namespace;
    bindDecl(decl);
  }

  function bindDecl(decl: Decl) {
    switch (decl.kind) {
      case "VarDecl":
        bindVarDecl(decl, "variable", null);
        return;
      case "StructDecl": {
        const type = bindStruct(decl);
        for (const d of decl.trailing) {
          declare("variable", d.name, d.nameToken, null, decl.name ?? ANONYMOUS_STRUCT, typeOfDims(type, d.arrayDims));
        }
        return;
      }
      case "CBufferDecl":
        declare("cbuffer", decl.name, decl.nameToken, null, null, T.unknown);
        // cbuffer members live in the global scope
        decl.members.forEach((m) => (m.kind === "VarDecl" ? bindVarDecl(m, "variable", null) : bindDecl(m)));
        return;
      case "TypedefDecl": {
        const struct = decl.type.kind === "StructDecl" ? bindStruct(decl.type, decl.declarators[0]) : null;
        for (const d of decl.declarators) {
          const type = decl.type.kind === "TypeRef" ? typeOfRef(decl.type, d.arrayDims) : typeOfDims(struct ?? T.unknown, d.arrayDims);
          declare("typedef", d.name, d.nameToken, null, decl.type.name ?? ANONYMOUS_STRUCT, type);
        }
        return;
      }
      case "EnumDecl": {
        const values: Array<number | undefined> = [];
        if (decl.name !== null && decl.nameToken !== null) declare("typedef", decl.name, decl.nameToken, null, "int", T.scalar("int"));
        decl.members.forEach((member, i) => {
          bindExpr(member.value);
          const previous = i ? values[i - 1] : -1;
          values.push(member.value ? member.value.constant : previous === undefined ? undefined : previous + 1);
          declare("variable", member.name, member.nameToken, null, decl.name ?? "int", T.scalar("int"), { modifiers: ["static", "const"] }).value = values[i];
        });
        return;
      }
      case "UsingDecl":
        imports.add(decl.name);
        return;
      case "FunctionDecl":
        bindFunction(decl);
        return;
    }
  }

  let first = 0;
  if (prefix) {
    first = prefix.length;
    if (!saved) {
      prefix.forEach(bindUnitDecl);
      // Forward calls in the prefix can resolve to declarations in the suffix.
      // Save the pending calls before resolving them against the whole unit.
      bindPrefixes.set(prefix, {
        rayTracing,
        symbols: new Map(symbols), occurrences: occurrences.slice(), tokenTypes: new Map(tokenTypes),
        calls: calls.slice(), unresolved: unresolved.slice(), pendingCalls: pendingCalls.slice(),
        globals: new Map(globals), scopes: [{ ...scopeTree[0], symbols: scopeTree[0].symbols.slice() }, ...scopeTree.slice(1)],
        memberObjects: new Map(memberObjects), issues: issues.slice(), structs: new Map(structs), imports: new Set(imports),
      });
    }
  }
  for (let i = first; i < ast.decls.length; i++) bindUnitDecl(ast.decls[i]);

  // Calls to functions defined later in the unit.
  for (const call of pendingCalls) {
    namespace = call.namespace;
    const functions = lookup(call.name, call.token)?.filter((s) => s.kind === "function") ?? [];
    if (functions.length === 0) {
      unresolved.push(call.token);
      calls.push({ token: call.token, symbolId: null, candidates: 0, ambiguous: false, intrinsic: false });
      continue;
    }
    const { symbol, ambiguous, matched } = pickOverload(functions, call.args);
    if (!matched) noOverload(call.token, call.name, functions, call.args);
    calls.push({ token: call.token, symbolId: symbol?.id ?? null, candidates: functions.length, ambiguous, intrinsic: false });
    if (symbol) {
      occurrences.push({ token: call.token, symbolId: symbol.id, role: "call" });
      tokenTypes.set(call.token, symbol.type);
    }
  }

  occurrences.sort((a, b) => a.token - b.token);
  return { symbols, occurrences, tokenTypes, calls, unresolved, globals, scopes: scopeTree, memberObjects, issues, structs };
}

const SWIZZLE_LETTERS = /^[xyzwrgba]{1,4}$/;
// What objects have besides methods: `texture.mips[lod][xy]`, `texture.sample[i][xy]`.
const NOT_VALUES: ReadonlySet<SymbolKind> = new Set<SymbolKind>(["function", "struct", "typedef", "cbuffer"]);
const MATRIX_SWIZZLE = /^(?:_m[0-9][0-9]|_[0-9][0-9])+$/;

/** The innermost scope holding a position just after token `before` (-1: before the first token). */
export function scopeAt(bound: Pick<BindResult, "scopes">, before: number): number {
  let found = 0;
  // Pre-order: the last scope that holds the position is the innermost one.
  bound.scopes.forEach((s, i) => {
    if (s.first <= before && before < s.last) found = i;
  });
  return found;
}

/**
 * The symbols visible at a position just after token `before`, innermost
 * scope first: values and types declared up to that token, and every
 * function (a call may come before the definition). A name declared in an
 * inner scope hides the same name further out; the declarations of one name
 * in one scope (overloads, `#if` branches) all stay.
 */
export function visibleSymbols(bound: BindResult, before: number): BoundSymbol[] {
  const out: BoundSymbol[] = [];
  const hidden = new Set<string>();
  for (let i: number | null = scopeAt(bound, before); i !== null; i = bound.scopes[i].parent) {
    const names = new Set<string>();
    for (const id of bound.scopes[i].symbols) {
      const s = bound.symbols.get(id)!;
      if (hidden.has(s.name)) continue;
      if (s.kind !== "function" && s.kind !== "field" && s.declToken > before) continue;
      names.add(s.name);
      out.push(s);
    }
    names.forEach((name) => hidden.add(name));
  }
  return out;
}

// ---- macros ----
// Macro names are consumed by the preprocessor, so their occurrences are kept
// as source locations rather than output-token indices.
//
// Shader keywords: every keyword of the unit's honored
// `#pragma multi_compile*/shader_feature*/dynamic_branch*` lines is a symbol
// (`fileId#keyword:NAME@line`) declared at its word on the pragma line. A use
// of an enabled keyword (a predefined macro) resolves to it. A directive use
// of a name with no definition in this profile ("off") resolves, in order, to
// the unit's keyword, a definition of the unit (before an #undef), or a
// declaration site of the package sources (`declarations`); else it stays
// unresolved (an unknown name). Pragmas of an analysis host declare nothing:
// the host only turns keywords on, and it is not a file a reader can open.

export type MacroSymbol = {
  id: string;
  name: string;
  location: Location;
  predefined: boolean;
  functionLike: boolean;
  directive: string | null; // a shader keyword's pragma directive (e.g. "shader_feature_local"); null for a #define
  external: boolean; // a declaration site outside this analysis (package sources table)
};
export type MacroOccurrence = { location: Location; symbolId: string | null; role: "decl" | "use" | "condition" | "off" };

export function bindMacros(result: PreprocessResult, declarations?: MacroDeclarationTable | null): { symbols: Map<string, MacroSymbol>; occurrences: MacroOccurrence[] } {
  const symbols = new Map<string, MacroSymbol>();
  const idOf = new Map<MacroDefinition, string>();
  const register = (def: MacroDefinition): string => {
    const known = idOf.get(def);
    if (known) return known;
    const base = `${def.location.fileId}#macro:${def.name}`;
    let id = base;
    for (let n = 2; symbols.has(id); n += 1) id = `${base}~${n}`;
    symbols.set(id, { id, name: def.name, location: def.location, predefined: def.predefined, functionLike: def.params !== null, directive: null, external: false });
    idOf.set(def, id);
    return id;
  };
  const occurrences: MacroOccurrence[] = [];
  for (const def of result.macroDefinitions) occurrences.push({ location: def.location, symbolId: register(def), role: "decl" });

  // The unit's own keywords; the first site of a name answers its uses.
  const keywordOf = new Map<string, string>();
  for (const pragma of result.pragmas) {
    const file = pragma.honored && !isAnalysisHost(pragma.fileId) ? result.files.get(pragma.fileId) : undefined;
    if (!file) continue;
    for (const site of keywordSitesOfPragmaLine(pragma.fileId, pragma.line, file.lineText(pragma.line))) {
      const id = `${pragma.fileId}#keyword:${site.name}@${pragma.line}`;
      if (symbols.has(id)) continue;
      const start = file.offsetOf({ line: pragma.line, col: site.col });
      const location = { fileId: pragma.fileId, start, end: start + site.length };
      symbols.set(id, { id, name: site.name, location, predefined: false, functionLike: false, directive: site.directive, external: false });
      if (!keywordOf.has(site.name)) keywordOf.set(site.name, id);
      // A shortcut directive's keywords share its word: no token of their own there.
      if (site.explicit) occurrences.push({ location, symbolId: id, role: "decl" });
    }
  }

  // A declaration site of the package sources: one in this unit's files first.
  const external = (name: string, kind?: MacroDeclaration["kind"]): string | null => {
    const sites = (declarations?.get(name) ?? []).filter((d) => !kind || d.kind === kind);
    const d = sites.find((x) => result.files.has(x.fileId)) ?? sites[0];
    if (!d) return null;
    const id = declarationSymbolId(d);
    if (!symbols.has(id)) {
      symbols.set(id, {
        id, name, location: { fileId: d.fileId, start: d.start, end: d.end }, predefined: false,
        functionLike: d.functionLike, directive: d.directive, external: true,
      });
    }
    return id;
  };
  const firstDefinition = new Map<string, MacroDefinition>();
  for (const def of result.macroDefinitions) if (!def.predefined && !firstDefinition.has(def.name)) firstDefinition.set(def.name, def);
  const definedInUnit = (name: string): string | null => {
    const def = firstDefinition.get(name);
    return def ? register(def) : null;
  };

  const seen = new Set<string>();
  for (const use of result.macroUses) {
    const key = `${use.location.fileId}:${use.location.start}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const role = use.inDirective ? "condition" : "use";
    const def = use.definition;
    if (def && !def.predefined) {
      occurrences.push({ location: use.location, symbolId: register(def), role });
    } else if (def) {
      // Predefined: an enabled keyword, else a platform/stage macro.
      occurrences.push({ location: use.location, symbolId: keywordOf.get(use.name) ?? external(use.name, "keyword") ?? register(def), role });
    } else {
      const id = keywordOf.get(use.name) ?? definedInUnit(use.name) ?? external(use.name);
      occurrences.push({ location: use.location, symbolId: id, role: id ? "off" : role });
    }
  }

  // Names in replacement lists not reached by an expansion above (expansions
  // win: they say what the name became in this unit). Linked to the macro
  // defined at the #define, else to one defined later in the unit; other
  // identifiers (parameters of other macros, functions, fields) get no row.
  for (const use of result.macroBodyUses) {
    const key = `${use.location.fileId}:${use.location.start}`;
    if (seen.has(key)) continue;
    const def = use.definition;
    const id = def && !def.predefined
      ? register(def)
      : def
        ? keywordOf.get(use.name) ?? external(use.name, "keyword") ?? register(def)
        : definedInUnit(use.name);
    if (!id) continue;
    seen.add(key);
    occurrences.push({ location: use.location, symbolId: id, role: "use" });
  }
  return { symbols, occurrences };
}

// ---- names in replacement lists that are never expanded ----
// A body is resolved where it is expanded, so the names of a body this unit
// never expands get no occurrence from bindUnit. Those that are not macros
// (bindMacros links them), parameters or members are linked to their
// declaration in the file scope at the end of the unit: what an expansion
// there would see. A name declared once there (a function's prototype and
// definition count as one) gets a link; none, or several, get none.

export type BodyNameOccurrence = { location: Location; symbolId: string };

export function bindBodyNames(result: PreprocessResult, bound: BindResult, macros: { occurrences: MacroOccurrence[] }): BodyNameOccurrence[] {
  if (result.macroBodyUses.length === 0) return [];
  const sites = new Map<string, Set<number>>();
  for (const { member, location } of result.macroBodyUses) {
    if (member) continue;
    let starts = sites.get(location.fileId);
    if (!starts) sites.set(location.fileId, (starts = new Set()));
    starts.add(location.start);
  }
  // Body names an expansion reached (the expansion decides) or bindMacros linked.
  for (const t of result.tokens) sites.get(t.fileId)?.delete(t.start);
  for (const o of macros.occurrences) sites.get(o.location.fileId)?.delete(o.location.start);
  const out: BodyNameOccurrence[] = [];
  for (const use of result.macroBodyUses) {
    if (use.member || !sites.get(use.location.fileId)?.delete(use.location.start)) continue;
    const declared = bound.globals.get(use.name) ?? [];
    const distinct = new Set(declared.map((d) => d.id.replace(/~\d+$/, "")));
    if (distinct.size === 1) out.push({ location: use.location, symbolId: declared[0].id });
  }
  return out;
}
