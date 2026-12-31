// What can be written to: the target of an assignment and of `++`, and what is
// passed to an `out` or `inout` parameter.

import type { Expr } from "../hlsl/ast";
import { message } from "../text/message";
import { indexComponents, objectTraits } from "../types/objects";
import { typeToString } from "../types/type";
import { isStep } from "./calls";
import { declaredHere, type Finding, type Report, type Unit } from "./finding";

/** Why something cannot be written to. */
type Obstacle = Pick<Finding, "message" | "related">;

/** Says whether something can be written to `target`, and reports it if not. `compound`: by `+=` and such. */
export type Writable = (target: Expr, compound?: boolean) => boolean;

export function targetRules({ bound: { symbols } }: Unit, report: Report): Writable {
  // One of the compilers takes a uniform, a cast, and `+=` on a constant that is not a parameter.
  const constant = (id: string | undefined, compound: boolean): Obstacle | null => {
    const symbol = id === undefined ? undefined : symbols.get(id);
    if (!symbol?.modifiers?.includes("const") || (compound && symbol.kind !== "parameter")) return null;
    return { message: message("hlsl.assignConstant", { name: symbol.name }), related: declaredHere(symbol.name, symbol.declToken) };
  };

  const obstacle = (expr: Expr, compound: boolean): Obstacle | null => {
    switch (expr.kind) {
      case "Ident":
        return constant(expr.symbolId, compound);
      case "Member": {
        const type = expr.object.valueType;
        const parts = type?.k === "vector" || type?.k === "scalar" ? [...expr.name] : type?.k === "matrix" ? expr.name.match(/_m?\d\d/g) ?? [] : [];
        if (new Set(parts).size < parts.length) return { message: message("hlsl.assignRepeated", { name: expr.name }) };
        return constant(expr.symbolId, compound) ?? obstacle(expr.object, compound);
      }
      case "Index": {
        const type = expr.object.valueType;
        if (type?.k !== "object") return obstacle(expr.object, compound);
        const traits = objectTraits(type.name);
        return traits?.access === "read" && indexComponents(traits) && traits.family !== "constants" ? { message: message("hlsl.assignReadOnly", { type: typeToString(type) }) } : null;
      }
      case "Call":
        return expr.valueType && expr.valueType.k !== "unknown" ? { message: message("hlsl.assignValue") } : null;
      case "Unary":
        return isStep(expr.op) && !expr.postfix ? null : { message: message("hlsl.assignValue") };
      case "Literal":
        return compound ? null : { message: message("hlsl.assignValue") };
      case "Constructor": case "Binary": case "Ternary": case "Comma":
        return { message: message("hlsl.assignValue") };
      default:
        return null;
    }
  };

  return (target, compound = false) => {
    const found = obstacle(target, compound);
    if (found) report({ code: "HLSL_NOT_ASSIGNABLE", first: target.first, last: target.last, ...found });
    return !found;
  };
}
