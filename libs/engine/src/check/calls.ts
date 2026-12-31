// What a call of the language takes and what an expression writes to.

import type { Expr } from "../hlsl/ast";
import { fitsSignature, intrinsicSignatures, isDescribed, isOutput, methodSignatures, type BuiltinSignature } from "../types/builtin-signatures";
import { T } from "../types/type";
import type { Unit } from "./finding";

export type Call = Extract<Expr, { kind: "Call" }>;

/** What an intrinsic or a method of an object can take. */
export function signaturesOf({ bound: { tokenTypes } }: Unit, { callee }: Call): readonly BuiltinSignature[] {
  if (callee.kind === "Ident") return tokenTypes.has(callee.token) ? intrinsicSignatures(callee.name, true) : [];
  // `bytes.Load<S>(0)` is DXC's own, and not described here.
  if (callee.kind === "Member" && callee.typeArgs) return [];
  const object = callee.kind === "Member" ? callee.object.valueType : undefined;
  return callee.kind === "Member" && object && isDescribed(object) ? methodSignatures(object, callee.name) : [];
}

/** What the call takes, of all that it can take. */
export function fittingSignature(unit: Unit, call: Call): BuiltinSignature | undefined {
  const types = call.args.map((arg) => arg.valueType ?? T.unknown);
  return signaturesOf(unit, call).find((signature) => fitsSignature(signature, types, unit.bound.structs));
}

/** The arguments that the call writes to. */
export function writtenArguments(unit: Unit, call: Call): Expr[] {
  const { symbols } = unit.bound;
  const symbol = call.callee.symbolId === undefined ? undefined : symbols.get(call.callee.symbolId);
  if (symbol) return call.args.filter((_, i) => symbol.params?.outputs[i]);
  const taken = fittingSignature(unit, call);
  return call.args.filter((_, i) => isOutput(taken?.params[i] ?? ""));
}

/** Whether `++` or `--` writes the operand. */
export const isStep = (operator: string): boolean => operator === "++" || operator === "--";

/** What the expression itself writes to. `replaced`: the old value is gone, which `a += b` and `a++` keep. */
export function writesOf(unit: Unit, expr: Expr): Array<{ target: Expr; replaced: boolean }> {
  switch (expr.kind) {
    case "Assign": return [{ target: expr.target, replaced: expr.op === "=" }];
    case "Unary": return isStep(expr.op) ? [{ target: expr.operand, replaced: false }] : [];
    case "Call": return writtenArguments(unit, expr).map((target) => ({ target, replaced: true }));
    default: return [];
  }
}
