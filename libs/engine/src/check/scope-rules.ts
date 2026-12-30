// Names against the scopes of the binder: two declarations of one name that
// cannot stand together, and a name used where its declaration is not visible.

import { scopeAt, type BindResult, type BoundSymbol } from "../bind/binder";
import type { Span } from "../hlsl/ast";
import { message, type Message } from "../text/message";
import { isKnown, typeToString } from "../types/type";
import type { Report, Unit } from "./finding";
import { functionsOf } from "./walk";

const isVariable = ({ kind }: BoundSymbol) => kind === "variable" || kind === "parameter";

/** Why `later` cannot be declared where `earlier` is. A pair that one compiler takes is not here, as a struct and a variable. */
function clash(earlier: BoundSymbol, later: BoundSymbol, structs: BindResult["structs"]): Message | null {
  if (earlier.namespace !== later.namespace) return null;
  const twice = message("hlsl.declaredTwice", { name: later.name });
  if (earlier.kind === "struct" && later.kind === "struct") return [earlier, later].some(({ id }) => structs.get(id)?.partial) ? null : twice;
  if (isVariable(earlier) && isVariable(later)) return twice;
  const kinds = [earlier.kind, later.kind];
  if (kinds.includes("function") && kinds.some((kind) => kind === "variable")) return twice;
  if (kinds.includes("typedef")) {
    if (kinds.includes("cbuffer")) return null;
    return kinds.includes("function") || kinds.includes("variable") || (isKnown(earlier.type) && isKnown(later.type) && earlier.type.key !== later.type.key) ? twice : null;
  }
  const [a, b] = [earlier.params, later.params];
  if (!a || !b || a.types.length !== b.types.length || earlier.container !== later.container) return null;
  // `out`, `const` and such, as they are before the type of the label. They tell overloads apart, the last only in FXC.
  const modifiers = ({ labels, labelTypes }: typeof a, i: number) => labels[i].slice(0, labelTypes[i][0]);
  if (!a.types.every((type, i) => isKnown(type) && type.key === b.types[i].key && modifiers(a, i) === modifiers(b, i))) return null;
  if (!earlier.prototype && !later.prototype) return twice;
  if (a.required < a.types.length && b.required < b.types.length) return message("hlsl.defaultAgain", { name: later.name });
  return isKnown(earlier.type) && isKnown(later.type) && earlier.type.key !== later.type.key
    ? message("hlsl.prototypeReturns", { name: later.name, type: typeToString(later.type), other: typeToString(earlier.type) }) : null;
}

/** `parsed`: whether no error is in the way of a span. `whole`: whether the file scope is as Unity compiles it. */
export function scopeRules({ ast, bound }: Unit, { parsed, whole }: { parsed: (span: Span) => boolean; whole: boolean }, report: Report): void {
  const { scopes, symbols, globals, structs, calls } = bound;

  const compare = (declared: readonly BoundSymbol[]) => declared.forEach((later, i) => {
    for (const earlier of declared.slice(0, i)) {
      const text = clash(earlier, later, structs);
      if (!text || !parsed({ first: later.declToken, last: later.declToken })) continue;
      report({
        code: "HLSL_REDEFINITION", first: later.declToken, last: later.declToken, message: text,
        related: [{ token: earlier.declToken, message: message("hlsl.declaredHere", { name: later.name }) }],
      });
      return;
    }
  });

  const compareNames = (declared: readonly BoundSymbol[]) => {
    const names = new Map<string, BoundSymbol[]>();
    for (const symbol of declared) names.set(symbol.name, [...names.get(symbol.name) ?? [], symbol]);
    for (const same of names.values()) if (same.length > 1) compare(same);
  };

  const outside = new Set(functionsOf(ast.decls).filter(({ owner }) => owner !== null).map(({ nameToken }) => nameToken));
  const typesOf = ({ params }: BoundSymbol) => params!.types;
  for (const [id, { methods, partial }] of structs) {
    if (methods.length > 1) compareNames(methods);
    for (const method of partial ? [] : methods) {
      if (!outside.has(method.declToken) || method.container !== id || !typesOf(method).every(isKnown) || !parsed({ first: method.declToken, last: method.declToken })) continue;
      const declared = methods.some((other) => other !== method && other.name === method.name && typesOf(other).length === typesOf(method).length
        && typesOf(other).every((type, i) => !isKnown(type) || type.key === typesOf(method)[i].key));
      const struct = symbols.get(id);
      if (!declared && struct) report({
        code: "HLSL_MEMBER", first: method.declToken, last: method.declToken, message: message("hlsl.methodUndeclared", { name: method.name, type: struct.name }),
        related: [{ token: struct.declToken, message: message("hlsl.declaredHere", { name: struct.name }) }],
      });
    }
  }

  // A scope still sees the variables of its `for` statements after them.
  const inside = scopes.map((scope): BoundSymbol[] => scope.symbols.map((id) => symbols.get(id)!)
    .filter(({ kind }) => kind !== "field" && kind !== "function"));
  scopes.forEach(({ parent, last, loop }, i) => {
    if (!i || inside[i].length + (loop ? 1 : 0) < 2) return;
    compareNames(inside[i]);
    if (!loop || !parent) return;
    for (const variable of inside[i]) compare([variable, ...inside[parent].filter(({ name, declToken }) => name === variable.name && declToken > last).slice(0, 1)]);
  });

  if (!whole) return;
  for (const declared of globals.values()) if (declared.length > 1) compare(declared);

  // The binder finds a function that is declared later, for the reader.
  for (const { token, symbolId } of calls) {
    const symbol = symbolId === null ? undefined : symbols.get(symbolId);
    if (!symbol || symbol.container || symbol.declToken < token || globals.get(symbol.name)?.some(({ declToken }) => declToken < token)) continue;
    report({
      code: "HLSL_OUT_OF_SCOPE", first: token, last: token, message: message("hlsl.declaredLater", { name: symbol.name }),
      related: [{ token: symbol.declToken, message: message("hlsl.declaredHere", { name: symbol.name }) }],
    });
  }
}

/** The declaration of a name that is not visible at `token`: one further on, or one in a block that has ended. */
export function hiddenDeclaration({ scopes, symbols, globals }: BindResult, token: number, name: string): BoundSymbol | null {
  let at = scopeAt({ scopes }, token);
  while (scopes[at].parent) at = scopes[at].parent!;
  for (let i = at; i > 0 && i < scopes.length && scopes[i].first <= scopes[at].last; i += 1) {
    const local = scopes[i].symbols.map((id) => symbols.get(id)!).find((symbol) => symbol.name === name && symbol.kind !== "field" && symbol.kind !== "function");
    if (local) return local;
  }
  return globals.get(name)?.find(({ kind, declToken }) => kind !== "cbuffer" && declToken > token) ?? null;
}
