// What an expression says without running it: the whole number it always has,
// and how many components an initializer list gives.

import type { Expr } from "../hlsl/ast";
import { componentCount, type Structs } from "../types/conversion";
import { isNumeric } from "../types/type";

/** The whole number a number literal is, or undefined for one with a fraction. */
function literalValue(text: string): number | undefined {
  const digits = /^(0[xX][0-9a-fA-F]+|\d+)[uUlL]*$/.exec(text)?.[1];
  if (digits === undefined) return undefined;
  return /^0\d/.test(digits) ? Number.parseInt(digits, 8) : Number(digits);
}

const UNARY: Record<string, (value: number) => number> = { "-": (v) => -v, "+": (v) => v, "~": (v) => ~v, "!": (v) => Number(!v) };
const BINARY: Record<string, (left: number, right: number) => number> = {
  "+": (a, b) => a + b, "-": (a, b) => a - b, "*": (a, b) => a * b,
  "/": (a, b) => Math.trunc(a / b), "%": (a, b) => a % b,
  "<<": (a, b) => a << b, ">>": (a, b) => a >> b, "&": (a, b) => a & b, "|": (a, b) => a | b, "^": (a, b) => a ^ b,
  "==": (a, b) => Number(a === b), "!=": (a, b) => Number(a !== b),
  "<": (a, b) => Number(a < b), ">": (a, b) => Number(a > b), "<=": (a, b) => Number(a <= b), ">=": (a, b) => Number(a >= b),
  "&&": (a, b) => Number(a !== 0 && b !== 0), "||": (a, b) => Number(a !== 0 || b !== 0),
};

/** The whole number (0 or 1 for a bool) `expr` always has, from what its parts have; a name's own is the binder's to give. */
export function foldConstant(expr: Expr): number | undefined {
  switch (expr.kind) {
    case "Literal":
      return expr.literalKind === "bool" ? Number(expr.text === "true") : expr.literalKind === "number" ? literalValue(expr.text) : undefined;
    case "Unary":
      return expr.operand.constant === undefined ? undefined : UNARY[expr.op]?.(expr.operand.constant);
    case "Binary": {
      const [left, right] = [expr.left.constant, expr.right.constant];
      const value = left === undefined || right === undefined ? undefined : BINARY[expr.op]?.(left, right);
      return Number.isFinite(value) ? value : undefined;
    }
    case "Ternary":
      return expr.cond.constant === undefined ? undefined : (expr.cond.constant ? expr.then : expr.else).constant;
    case "Cast":
    case "Constructor": {
      const value = expr.kind === "Cast" ? expr.operand.constant : expr.args.length === 1 ? expr.args[0].constant : undefined;
      if (value === undefined || expr.valueType?.k !== "scalar") return undefined;
      const { base } = expr.valueType;
      return base === "bool" ? Number(value !== 0) : base === "int" || (base === "uint" && value >= 0) ? value : undefined;
    }
    default:
      return undefined;
  }
}

/** How many numbers `{ a, { b, c } }` gives. Null: not only numbers, or not known. */
export function listComponents(list: Extract<Expr, { kind: "InitList" }>, structs: Structs): number | null {
  let sum = 0;
  for (const item of list.items) {
    const count = item.kind === "InitList" ? listComponents(item, structs)
      : item.valueType && (isNumeric(item.valueType) || item.valueType.k === "struct" || item.valueType.k === "array") ? componentCount(item.valueType, structs) : null;
    if (count === null) return null;
    sum += count;
  }
  return sum;
}
