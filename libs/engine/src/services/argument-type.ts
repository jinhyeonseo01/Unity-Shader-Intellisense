// The type of an argument already typed in a call the cursor is in,
// for picking the overload that fits: `a.xyz * 2`, `float3(0, 1, 0)`,
// `normalize(n)`, `m[0]`, `(half)x`, `c ? a : b`.
//
// The call is still open, so the parser may not have made sense of it; the
// argument's tokens are typed here instead, leaning on what the binder gave
// each name (a variable, a member, a call's result) and falling back to the
// declared type of a plain name and the swizzle rules.

import type { Token } from "../lexer/tokens";
import { literalType } from "../bind/binder";
import { intrinsicReturnType, methodReturnType, objectIndexType, swizzleType } from "../types/builtins";
import { commonType } from "../types/conversion";
import { T, isNumeric, parseNumericTypeName, withBase, type Type } from "../types/type";

export type ArgumentTypeContext = {
  rayTracing: boolean;
  /** What the binder gave the identifier token (null if nothing). */
  valueTypeAt: (token: Token) => Type | null;
  /** The declared type of a plain name visible at the cursor. */
  typeOfName: (name: string) => Type | null;
  /** The type of a struct's field. */
  fieldType: (struct: Type, name: string) => Type | null;
};

const COMPARISON = new Set(["<", ">", "<=", ">=", "==", "!=", "&&", "||"]);
const BINARY = new Set(["+", "-", "*", "/", "%", "&", "|", "^", "<<", ">>", ...COMPARISON]);
const PREFIX = new Set(["-", "+", "!", "~", "++", "--"]);

const isPunct = (t: Token | undefined, text: string) => t?.kind === "punct" && t.text === text;

// Index of the bracket that closes the one at `open` (or tokens.length).
function closing(tokens: Token[], open: number): number {
  let depth = 0;
  for (let i = open; i < tokens.length; i += 1) {
    const t = tokens[i];
    if (t.kind !== "punct") continue;
    if (t.text === "(" || t.text === "[") depth += 1;
    else if (t.text === ")" || t.text === "]") {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return tokens.length;
}

const known = (t: Type | null | undefined): Type | null => (t && t.k !== "unknown" ? t : null);

/** The type of `tokens` as an expression, or null when it cannot be told. */
export function argumentType(tokens: Token[], ctx: ArgumentTypeContext): Type | null {
  if (tokens.length === 0) return null;
  // `c ? a : b`: the type of `a`.
  let depth = 0;
  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    if (t.kind !== "punct") continue;
    if (t.text === "(" || t.text === "[") depth += 1;
    else if (t.text === ")" || t.text === "]") depth -= 1;
    else if (depth === 0 && t.text === "?") {
      const colon = tokens.findIndex((u, k) => k > i && isPunct(u, ":"));
      return argumentType(tokens.slice(i + 1, colon < 0 ? tokens.length : colon), ctx);
    }
  }
  // Operands between top-level binary operators.
  const operands: Type[] = [];
  let comparison = false;
  let i = 0;
  while (i < tokens.length) {
    let bool = false;
    while (i < tokens.length && tokens[i].kind === "punct" && PREFIX.has(tokens[i].text)) {
      bool ||= tokens[i].text === "!";
      i += 1;
    }
    const end = primaryEnd(tokens, i);
    const type = primaryType(tokens.slice(i, end), ctx);
    if (!type) return null;
    operands.push(bool && isNumeric(type) ? withBase(type, "bool") : type);
    i = end;
    if (i >= tokens.length) break;
    const op = tokens[i];
    if (op.kind !== "punct" || !BINARY.has(op.text)) return null;
    comparison ||= COMPARISON.has(op.text);
    i += 1;
  }
  if (operands.length === 0) return null;
  const common = operands.reduce((a, b) => commonType(a, b));
  return comparison && isNumeric(common) ? withBase(common, "bool") : common;
}

// Where the primary expression starting at `i` ends: a name or literal or
// parenthesis, then any `(...)`, `[...]` and `.member`.
function primaryEnd(tokens: Token[], i: number): number {
  let k = i;
  if (isPunct(tokens[k], "(")) k = closing(tokens, k) + 1;
  else k += 1;
  // A cast `(type)x`: the operand belongs to it.
  if (isPunct(tokens[i], "(") && k - i === 3 && tokens[i + 1].kind === "identifier" && parseNumericTypeName(tokens[i + 1].text) && k < tokens.length) {
    return primaryEnd(tokens, k);
  }
  while (k < tokens.length) {
    if (isPunct(tokens[k], "(") || isPunct(tokens[k], "[")) k = closing(tokens, k) + 1;
    else if (isPunct(tokens[k], ".") && tokens[k + 1]?.kind === "identifier") k += 2;
    else break;
  }
  return k;
}

// The arguments of a call, split at its top-level commas.
function splitArguments(tokens: Token[]): Token[][] {
  const args: Token[][] = [[]];
  let depth = 0;
  for (const t of tokens) {
    if (isPunct(t, "(") || isPunct(t, "[")) depth += 1;
    else if (isPunct(t, ")") || isPunct(t, "]")) depth -= 1;
    if (depth === 0 && isPunct(t, ",")) args.push([]);
    else args[args.length - 1].push(t);
  }
  return args;
}

function intrinsicType(name: string, inner: Token[], ctx: ArgumentTypeContext): Type | null {
  const args = inner.length ? splitArguments(inner).map((a) => argumentType(a, ctx) ?? T.unknown) : [];
  return known(intrinsicReturnType(name, args, ctx.rayTracing));
}

function primaryType(tokens: Token[], ctx: ArgumentTypeContext): Type | null {
  const head = tokens[0];
  if (!head) return null;
  let type: Type | null;
  let k: number;
  if (isPunct(head, "(")) {
    const close = closing(tokens, 0);
    const inner = tokens.slice(1, close);
    const cast = inner.length === 1 && inner[0].kind === "identifier" ? parseNumericTypeName(inner[0].text) : null;
    if (cast && close + 1 < tokens.length) return cast; // `(half)x`
    type = argumentType(inner, ctx);
    k = close + 1;
  } else if (head.kind === "number") {
    type = literalType(head.text, "number");
    k = 1;
  } else if (head.kind === "identifier") {
    const call = isPunct(tokens[1], "(");
    // `float3(...)` is a constructor; `f(...)` gives what the binder resolved the call to,
    // else (the binder did not see it) an intrinsic's rule over its own arguments.
    const close = call ? closing(tokens, 1) : 0;
    type = (call ? parseNumericTypeName(head.text) : null)
      ?? known(ctx.valueTypeAt(head))
      ?? (call ? intrinsicType(head.text, tokens.slice(2, close), ctx) : known(ctx.typeOfName(head.text)));
    k = call ? close + 1 : 1;
  } else {
    return null;
  }
  while (type && k < tokens.length) {
    if (isPunct(tokens[k], "[")) {
      // Indexing: an array's element, a vector's component, a matrix's row.
      if (type.k === "array") type = type.elem;
      else if (type.k === "vector") type = T.scalar(type.base);
      else if (type.k === "matrix") type = T.vector(type.base, type.cols);
      else type = known(objectIndexType(type));
      k = closing(tokens, k) + 1;
    } else if (isPunct(tokens[k], ".")) {
      const member = tokens[k + 1];
      if (isPunct(tokens[k + 2], "(")) {
        type = known(methodReturnType(type, member.text)) ?? known(ctx.valueTypeAt(member));
        k = closing(tokens, k + 2) + 1;
      } else {
        type = known(ctx.valueTypeAt(member))
          ?? (type.k === "struct" ? known(ctx.fieldType(type, member.text)) : known(swizzleType(type, member.text)));
        k += 2;
      }
    } else {
      return null;
    }
  }
  return type;
}
