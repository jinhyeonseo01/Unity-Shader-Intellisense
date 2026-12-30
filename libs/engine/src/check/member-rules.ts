// How the members of a struct are reached: those of its objects through an
// object, and the static ones through the type.

import type { BoundSymbol } from "../bind/binder";
import type { Expr, FunctionDecl } from "../hlsl/ast";
import { message } from "../text/message";
import type { Report, Unit } from "./finding";
import { eachExpression, eachStatement, expressionsOf, functionsOf } from "./walk";

/** `inStruct`: the function is written in its struct. */
export function memberRules({ ast, bound: { symbols, structs } }: Unit, report: Report): (fn: FunctionDecl, inStruct: boolean) => void {
  const staticMethods = new Set(functionsOf(ast.decls).filter(({ modifiers }) => modifiers.includes("static")).map(({ nameToken }) => nameToken));
  const symbolOf = ({ symbolId }: Expr) => (symbolId === undefined ? undefined : symbols.get(symbolId));
  /** Whether each object has the member for itself. */
  const ofObject = (symbol: BoundSymbol | undefined) => symbol !== undefined && symbol.container !== null && structs.has(symbol.container)
    && (symbol.kind === "field" ? !symbol.modifiers?.includes("static") : symbol.kind === "function" && !staticMethods.has(symbol.declToken));

  return (fn, inStruct) => {
    // Whether a method outside its struct is static is written in the struct.
    const withoutObject = inStruct ? fn.modifiers.includes("static") : fn.owner === null;
    const check = (expr: Expr) => {
      if (expr.kind === "Member") {
        const field = symbolOf(expr);
        // One of the compilers calls a static method on an object.
        if (field?.kind === "field" && field.modifiers?.includes("static") && !(expr.object.kind === "Ident" && expr.object.name === "this")) {
          report({ code: "HLSL_MEMBER", first: expr.token, last: expr.token, message: message("hlsl.staticOfObject", { name: expr.name }) });
        }
      } else if (expr.kind === "Call" && expr.callee.kind === "Ident") check(expr.callee);
      else if (expr.kind === "Ident" && withoutObject && (expr.name === "this" ? inStruct : ofObject(symbolOf(expr)))) {
        report({ code: "HLSL_MEMBER", first: expr.first, last: expr.last, message: message("hlsl.memberOfObject", { name: expr.name }) });
      }
    };
    eachStatement(fn.body, (stmt) => expressionsOf(stmt).forEach((expr) => eachExpression(expr, check)));
  };
}
