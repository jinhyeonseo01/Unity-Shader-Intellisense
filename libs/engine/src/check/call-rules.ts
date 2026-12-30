// The arguments of a call: what an intrinsic or a method of an object takes,
// and that something can be written to where the parameter is `out`. Whether a
// function of the program takes them is known since the binder chose an overload.

import type { Expr } from "../hlsl/ast";
import { message } from "../text/message";
import { fitsSignature, intrinsicSignatures, isDescribed, isOutput, methodSignatures, type BuiltinSignature } from "../types/builtin-signatures";
import { T, typeToString } from "../types/type";
import type { Report, Unit } from "./finding";
import type { Writable } from "./target-rules";

export type Call = Extract<Expr, { kind: "Call" }>;

/** What an intrinsic or a method of an object can take. */
function signaturesOf({ bound: { tokenTypes } }: Unit, { callee }: Call): readonly BuiltinSignature[] {
  if (callee.kind === "Ident") return tokenTypes.has(callee.token) ? intrinsicSignatures(callee.name) : [];
  const object = callee.kind === "Member" ? callee.object.valueType : undefined;
  return callee.kind === "Member" && object && isDescribed(object) ? methodSignatures(object, callee.name) : [];
}

/** The arguments that the call writes to. */
export function writtenArguments(unit: Unit, call: Call): Expr[] {
  const { symbols, structs } = unit.bound;
  const symbol = call.callee.symbolId === undefined ? undefined : symbols.get(call.callee.symbolId);
  if (symbol) return call.args.filter((_, i) => symbol.params?.outputs[i]);
  const types = call.args.map((arg) => arg.valueType ?? T.unknown);
  const taken = signaturesOf(unit, call).find((signature) => fitsSignature(signature, types, structs));
  return call.args.filter((_, i) => isOutput(taken?.params[i] ?? ""));
}

export function callRules(unit: Unit, report: Report, writable: Writable): (call: Call) => void {
  const { symbols, structs } = unit.bound;

  return (call) => {
    const { callee, args } = call;
    for (const arg of writtenArguments(unit, call)) writable(arg);
    if (callee.symbolId !== undefined && symbols.has(callee.symbolId)) return;
    const signatures = signaturesOf(unit, call);
    if (!signatures.length || (callee.kind !== "Ident" && callee.kind !== "Member")) return;
    const types = args.map((arg) => arg.valueType ?? T.unknown);
    if (signatures.some((signature) => fitsSignature(signature, types, structs))) return;
    const { head, params } = signatures.find((signature) => signature.params.length === args.length) ?? signatures[0];
    report({
      code: "HLSL_NO_OVERLOAD", first: callee.token, last: callee.token,
      message: message("hlsl.noSignature", { name: callee.name, args: types.map((type) => (type.k === "unknown" ? "?" : typeToString(type))).join(", "), signature: `${head}(${params.join(", ")})` }),
    });
  };
}
