// The arguments of a call: what an intrinsic or a method of an object takes,
// and that something can be written to where the parameter is `out`. Whether a
// function of the program takes them is known since the binder chose an overload.

import type { Expr } from "../hlsl/ast";
import { message } from "../text/message";
import { fitsSignature } from "../types/builtin-signatures";
import { baseOf, T, typeToString } from "../types/type";
import { signaturesOf, writtenArguments, type Call } from "./calls";
import { tokenSpan, type Report, type Unit } from "./finding";
import type { Writable } from "./target-rules";

/** What an intrinsic does not take, although its description says any number. */
function refusedArgument({ callee, args }: Call): Expr | undefined {
  if (callee.kind !== "Ident") return undefined;
  const base = ({ valueType }: Expr) => (valueType && baseOf(valueType)) ?? undefined;
  // A double has its own `asuint(value, low, high)`.
  if (/^as(?:float|int|uint)$/.test(callee.name) && args.length === 1) return args.find((arg) => /^(?:double|bool)$/.test(base(arg) ?? ""));
  if (callee.name === "fma") return args.every((arg) => /^(?:float|half|int)$/.test(base(arg) ?? "")) ? args[0] : undefined;
  // The payload and the parameters of a call are passed on in memory.
  if (callee.name === "TraceRay" || callee.name === "CallShader") return args.slice(-1).find((arg) => base(arg) !== undefined);
  return undefined;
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
    if (signatures.some((signature) => fitsSignature(signature, types, structs))) {
      const refused = refusedArgument(call);
      if (refused) report({ code: "HLSL_NO_OVERLOAD", first: refused.first, last: refused.last, message: message("hlsl.operand", { operator: callee.name, type: typeToString(refused.valueType!) }) });
      return;
    }
    const { head, params } = signatures.find((signature) => signature.params.length === args.length) ?? signatures[0];
    report({
      code: "HLSL_NO_OVERLOAD", ...tokenSpan(callee.token),
      message: message("hlsl.noSignature", { name: callee.name, args: types.map((type) => (type.k === "unknown" ? "?" : typeToString(type))).join(", "), signature: `${head}(${params.join(", ")})` }),
    });
  };
}
