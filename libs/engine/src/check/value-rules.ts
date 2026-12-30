// Whether values fit where they are used: assignments, initializers, casts,
// constructors, operators, conditions and indices.

import { listComponents } from "../bind/expression-facts";
import type { Expr } from "../hlsl/ast";
import { message } from "../text/message";
import { objectIndexType } from "../types/builtins";
import { castable, componentCount, conversionCost, takesBranches, takesOperand, takesOperands } from "../types/conversion";
import { isNumeric, T, typeToString, type Type } from "../types/type";
import type { Finding, Report, Unit } from "./finding";
import type { Writable } from "./target-rules";

// What a swizzle or a cast can follow without parentheses.
const POSTFIX_KINDS: ReadonlySet<Expr["kind"]> = new Set<Expr["kind"]>(["Ident", "Literal", "Member", "Call", "Index", "Constructor"]);
const typeOf = (expr: Expr): Type => expr.valueType ?? T.unknown;

export type ValueRules = {
  expression(expr: Expr): void;
  /** `value` becomes a `to`: an initializer, an argument, a returned value. */
  convert(value: Expr, to: Type): void;
  /** What `if`, a loop or `switch` decides by. */
  condition(value: Expr): void;
};

export function valueRules({ bound: { structs } }: Unit, report: Report, writable: Writable): ValueRules {
  const add = (code: string, { first, last }: Expr, text: Finding["message"], extra: Partial<Finding> = {}) => report({ code, first, last, message: text, ...extra });
  /** Writes `after` behind the value, with parentheses around it where they are needed. */
  const following = (value: Expr, before: string, after: string): Finding["fixes"] => {
    const [open, close] = POSTFIX_KINDS.has(value.kind) ? ["", ""] : ["(", ")"];
    return [{
      title: message("fix.write", { text: `${before}${after}` }),
      edits: [...(before || open ? [{ token: value.first, at: "before" as const, text: before + open }] : []), { token: value.last, at: "after" as const, text: close + after }],
    }];
  };

  const convert = (value: Expr, to: Type) => {
    if (value.kind === "InitList") {
      initialize(value, to);
      return;
    }
    const from = typeOf(value);
    if (conversionCost(from, to, structs) === Infinity) {
      add("HLSL_NO_CONVERSION", value, message("hlsl.noConversion", { from: typeToString(from), to: typeToString(to) }));
    } else if (from.k === "vector" && ((to.k === "vector" && to.n < from.n) || to.k === "scalar")) {
      add("HLSL_IMPLICIT_TRUNCATION", value, message("hlsl.truncation", { from: typeToString(from), to: typeToString(to) }),
        { severity: "warning", fixes: following(value, "", `.${"xyzw".slice(0, to.k === "vector" ? to.n : 1)}`) });
    }
  };

  const initialize = (list: Extract<Expr, { kind: "InitList" }>, to: Type) => {
    const given = listComponents(list, structs);
    const expected = componentCount(to, structs);
    if (given === null) return;
    if (expected !== null) {
      if (given !== expected) add("HLSL_INITIALIZER", list, message("hlsl.initializer", { type: typeToString(to), expected, given }));
      return;
    }
    const each = to.k === "array" && to.size === null ? componentCount(to.elem, structs) : null;
    if (to.k === "array" && each && (given === 0 || given % each !== 0)) {
      add("HLSL_INITIALIZER", list, message("hlsl.initializerElements", { type: typeToString(to.elem), expected: each, given }));
    }
  };

  const construct = (expr: Extract<Expr, { kind: "Constructor" }>) => {
    const type = typeOf(expr);
    if (!isNumeric(type) || conversionCost(type, T.unknown) === Infinity) return;
    const counts = expr.args.map((arg) => componentCount(typeOf(arg), structs));
    const wrong = expr.args.find((arg) => ["object", "void", "string"].includes(typeOf(arg).k) && conversionCost(typeOf(arg), type) === Infinity);
    if (wrong) {
      add("HLSL_NO_CONVERSION", wrong, message("hlsl.noConversion", { from: typeToString(typeOf(wrong)), to: typeToString(type) }));
      return;
    }
    if (!counts.every((count) => count !== null)) return;
    const expected = componentCount(type, structs)!;
    const given = counts.reduce((sum, count) => sum + count, 0);
    if (given === expected) return;
    const [only] = expr.args;
    const missing = expected - given;
    // `float3(x)` is what `(float3)x` does in HLSL.
    const fixes: Finding["fixes"] = expr.args.length === 1 && castable(typeOf(only), type, structs)
      ? [{ title: message("fix.write", { text: `(${typeToString(type)})` }), edits: [{ token: expr.first, at: "before", text: "(" }, { token: expr.type.last, at: "after", text: ")" }] }]
      : missing > 0 && given > 0 ? [{ title: message(missing === 1 ? "fix.fillComponent" : "fix.fillComponents"), edits: [{ token: expr.last, at: "before", text: ", 0".repeat(missing) }] }] : undefined;
    add("HLSL_CONSTRUCTOR_ARITY", expr, message("hlsl.constructorArity", { type: typeToString(type), expected, given }), { fixes });
  };

  const operand = (expr: Expr, operator: string, value: Expr) => {
    const type = typeOf(value);
    const refused = operator === "++" || operator === "--" ? isNumeric(type) && type.base === "bool" : !takesOperand(operator, type);
    if (refused) add("HLSL_OPERAND", expr, message("hlsl.operand", { operator, type: typeToString(type) }));
  };

  const operands = (expr: Expr, operator: string, left: Type, right: Type): boolean => {
    const taken = takesOperands(operator, left, right);
    if (!taken) add("HLSL_OPERAND", expr, message("hlsl.operands", { operator, left: typeToString(left), right: typeToString(right) }));
    return taken;
  };

  const index = (expr: Extract<Expr, { kind: "Index" }>) => {
    const [object, at] = [typeOf(expr.object), typeOf(expr.index)];
    if (object.k === "unknown") return;
    const elements = object.k === "array" || object.k === "vector" || object.k === "matrix";
    if (!elements && object.k !== "object" || object.k === "object" && objectIndexType(object) === null && /Texture|Buffer|^sampler/i.test(object.name)) {
      add("HLSL_OPERAND", expr, message("hlsl.notIndexable", { type: typeToString(object) }));
      return;
    }
    const expected = elements ? 1 : object.k === "object" ? indexComponents(object.name) : null;
    if (at.k === "unknown" || expected === null) return;
    const given = isNumeric(at) ? componentCount(at, structs) : null;
    if (given !== expected) add("HLSL_OPERAND", expr.index, message("hlsl.index", { type: typeToString(object), expected, given: typeToString(at) }));
  };

  return {
    convert,
    condition(value) {
      const type = typeOf(value);
      if (type.k === "unknown" || type.k === "scalar") return;
      const each = type.k === "vector" || type.k === "matrix";
      add("HLSL_OPERAND", value, message("hlsl.condition", { type: typeToString(type) }),
        each && type.base === "bool" ? { fixes: ["any", "all"].map((name) => ({ title: message("fix.write", { text: `${name}(...)` }), edits: [{ token: value.first, at: "before", text: `${name}(` }, { token: value.last, at: "after", text: ")" }] })) } : {});
    },
    expression(expr) {
      switch (expr.kind) {
        case "Cast": {
          const [from, to] = [typeOf(expr.operand), typeOf(expr)];
          // One of the compilers drops a value by `(void)value`.
          if (to.k !== "void" && !castable(from, to, structs)) add("HLSL_NO_CONVERSION", expr, message("hlsl.noConversion", { from: typeToString(from), to: typeToString(to) }));
          return;
        }
        case "Constructor":
          construct(expr);
          return;
        case "Unary":
          if ((expr.op === "++" || expr.op === "--") && !writable(expr.operand)) return;
          operand(expr, expr.op, expr.operand);
          return;
        case "Binary":
          operands(expr, expr.op, typeOf(expr.left), typeOf(expr.right));
          return;
        case "Assign": {
          if (!writable(expr.target, expr.op !== "=")) return;
          const target = typeOf(expr.target);
          const operator = expr.op.slice(0, -1);
          if (!operator) convert(expr.value, target);
          else if (isNumeric(target) && target.base === "bool" && !["&", "|", "^"].includes(operator)) operand(expr, "++", expr.target);
          else if (operands(expr, operator, target, typeOf(expr.value)) && conversionCost(typeOf(expr.value), target, structs) === Infinity) convert(expr.value, target);
          return;
        }
        case "Ternary": {
          const [condition, left, right] = [typeOf(expr.cond), typeOf(expr.then), typeOf(expr.else)];
          if (!takesBranches(condition, left, right)) {
            add("HLSL_OPERAND", expr, message("hlsl.branches", { condition: typeToString(condition), left: typeToString(left), right: typeToString(right) }));
          }
          return;
        }
        case "Index":
          index(expr);
          return;
      }
    },
  };
}

/** How many components an index into an object has. Null: not described here. */
function indexComponents(name: string): number | null {
  if (/Buffer$/.test(name)) return 1;
  const shape = /^(?:RW|RasterizerOrdered)?Texture(1D|2D|3D)(?:MS)?(Array)?$/.exec(name);
  return shape && Number(shape[1][0]) + (shape[2] ? 1 : 0);
}
