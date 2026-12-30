// The rules of HLSL that a program breaks although it parses and its names are
// known. The binder says what names and expressions mean; this says whether the
// compilers take them, and changes nothing. What they take is measured: an error
// is what both of Unity's compilers reject (tests/hlsl-rules.unity.json), and an
// unknown type or name is never one.

import type { Decl, Declarator, FunctionDecl, Stmt, StructDecl } from "../hlsl/ast";
import { message } from "../text/message";
import { typeToString } from "../types/type";
import type { Finding, Report, Unit } from "./finding";
import { valueRules } from "./value-rules";
import { eachExpression, eachStatement } from "./walk";

/** What `decls`, some of the unit's declarations, get wrong. */
export function checkDeclarations(unit: Unit, decls: readonly Decl[]): Finding[] {
  const findings: Finding[] = [];
  const report: Report = (finding) => findings.push(finding);
  const values = valueRules(unit, report);
  const typeAt = (token: number) => unit.bound.tokenTypes.get(token);
  const expression = (expr: Parameters<typeof eachExpression>[0]) => eachExpression(expr, values.expression);

  const declarators = (list: readonly Declarator[]) => {
    for (const { nameToken, arrayDims, init } of list) {
      arrayDims.forEach(expression);
      expression(init);
      const type = typeAt(nameToken);
      if (init && type) values.convert(init, type);
    }
  };

  const statement = (stmt: Stmt, fn: FunctionDecl) => {
    switch (stmt.kind) {
      case "DeclStmt":
        declaration(stmt.decl);
        return;
      case "ExprStmt":
        expression(stmt.expr);
        return;
      case "If": case "While": case "DoWhile":
        expression(stmt.cond);
        values.condition(stmt.cond);
        return;
      case "For":
        expression(stmt.cond);
        expression(stmt.step);
        if (stmt.cond) values.condition(stmt.cond);
        return;
      case "Switch":
        expression(stmt.value);
        values.condition(stmt.value);
        return;
      case "Return": {
        expression(stmt.value);
        const type = typeAt(fn.nameToken);
        if (!type) return;
        if (type.k === "void" ? stmt.value && !["void", "unknown"].includes(stmt.value.valueType?.k ?? "unknown") : !stmt.value) {
          report({ code: "HLSL_RETURN", first: stmt.first, last: stmt.last, message: message(stmt.value ? "hlsl.returnInVoid" : "hlsl.returnEmpty", { name: fn.name, type: typeToString(type) }) });
        } else if (stmt.value) values.convert(stmt.value, type);
        return;
      }
    }
  };

  const declareFunction = (fn: FunctionDecl) => {
    for (const { nameToken, init } of fn.params) {
      expression(init);
      const type = nameToken === null ? undefined : typeAt(nameToken);
      if (init && type) values.convert(init, type);
    }
    eachStatement(fn.body, (stmt) => statement(stmt, fn));
  };

  const struct = ({ fields, methods, nested, trailing }: StructDecl) => {
    fields.forEach((field) => declarators(field.declarators));
    nested.forEach(struct);
    methods.forEach(declareFunction);
    declarators(trailing);
  };

  const declaration = (decl: Decl) => {
    switch (decl.kind) {
      case "VarDecl": declarators(decl.declarators); return;
      case "CBufferDecl": decl.members.forEach(declaration); return;
      case "StructDecl": struct(decl); return;
      case "TypedefDecl": if (decl.type.kind === "StructDecl") struct(decl.type); return;
      case "EnumDecl": decl.members.forEach(({ value }) => expression(value)); return;
      case "FunctionDecl": declareFunction(decl); return;
    }
  };

  decls.forEach(declaration);
  return findings;
}
