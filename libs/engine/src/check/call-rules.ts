// The arguments of a call: what an intrinsic or a method of an object takes,
// and that something can be written to where the parameter is `out`. Whether a
// function of the program takes them is known since the binder chose an overload.

import type { Expr } from "../hlsl/ast";
import { message } from "../text/message";
import { fitsSignature, intrinsicSignatures, isDescribed, isOutput, methodSignatures, type BuiltinSignature } from "../types/builtin-signatures";
import { T, typeToString } from "../types/type";
import type { Report, Unit } from "./finding";
import type { Writable } from "./target-rules";

type Call = Extract<Expr, { kind: "Call" }>;

export function callRules({ bound: { symbols, structs, tokenTypes } }: Unit, report: Report, writable: Writable): (call: Call) => void {
  const signaturesOf = ({ callee }: Call): readonly BuiltinSignature[] => {
    if (callee.kind === "Ident") return tokenTypes.has(callee.token) ? intrinsicSignatures(callee.name) : [];
    const object = callee.kind === "Member" ? callee.object.valueType : undefined;
    return callee.kind === "Member" && object && isDescribed(object) ? methodSignatures(object, callee.name) : [];
  };

  return (call) => {
    const { callee, args } = call;
    const symbol = callee.symbolId === undefined ? undefined : symbols.get(callee.symbolId);
    if (symbol) {
      args.forEach((arg, i) => symbol.params?.outputs[i] && writable(arg));
      return;
    }
    const signatures = signaturesOf(call);
    if (!signatures.length || (callee.kind !== "Ident" && callee.kind !== "Member")) return;
    const types = args.map((arg) => arg.valueType ?? T.unknown);
    const taken = signatures.find((signature) => fitsSignature(signature, types, structs));
    if (taken) {
      args.forEach((arg, i) => isOutput(taken.params[i] ?? "") && writable(arg));
      return;
    }
    const { head, params } = signatures.find((signature) => signature.params.length === args.length) ?? signatures[0];
    report({
      code: "HLSL_NO_OVERLOAD", first: callee.token, last: callee.token,
      message: message("hlsl.noSignature", { name: callee.name, args: types.map((type) => (type.k === "unknown" ? "?" : typeToString(type))).join(", "), signature: `${head}(${params.join(", ")})` }),
    });
  };
}
