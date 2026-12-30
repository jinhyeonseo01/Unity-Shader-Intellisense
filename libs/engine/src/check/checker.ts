// The rules of HLSL that a program breaks although it parses and its names are
// known. The binder says what names and expressions mean; this says whether the
// compilers take them, and changes nothing. What they take is measured: an error
// is what both of Unity's compilers reject (tests/hlsl-rules.unity.json), and an
// unknown type or name is never one.

import type { Decl, Declarator, Expr, FunctionDecl, Span, Stmt, StructDecl } from "../hlsl/ast";
import { message } from "../text/message";
import { typeToString, type Type } from "../types/type";
import type { Finding, Report, Unit } from "./finding";
import { callRules } from "./call-rules";
import { declarationRules } from "./declaration-rules";
import type { Entry } from "./live-code";
import { programRules } from "./program-rules";
import { scopeRules } from "./scope-rules";
import { targetRules } from "./target-rules";
import { valueRules } from "./value-rules";
import { eachExpression, eachStatement } from "./walk";

/** `entries`: the functions that the unit compiles for a stage. Null where its code is not all known. */
export type Scope = { declarations: readonly Decl[]; entries: readonly Entry[] | null };

/** What the unit gets wrong: in some of its declarations, in its names, and in what its entries run. */
export function checkUnit(unit: Unit, { declarations, entries }: Scope): Finding[] {
  const findings: Finding[] = [];
  const report: Report = (finding) => findings.push(finding);
  const writable = targetRules(unit, report);
  const values = valueRules(unit, report, writable);
  const call = callRules(unit, report, writable);
  const declared = declarationRules(unit, report);
  const typeAt = (token: number) => unit.bound.tokenTypes.get(token);
  // Code that did not parse has been read as something else, up to the token after it.
  const errors = unit.ast.errors.map(({ token }) => token).sort((a, b) => a - b);
  const parsed = ({ first, last }: Span): boolean => {
    let [low, high] = [0, errors.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if (errors[middle] < first) low = middle + 1;
      else high = middle;
    }
    return !(errors[low] <= last + 1);
  };
  const expression = (expr: Expr | null) => {
    if (expr && parsed(expr)) eachExpression(expr, (inner) => (inner.kind === "Call" ? call(inner) : values.expression(inner)));
  };
  const convert = (value: Expr | null, to: Type | undefined) => {
    if (value && to && parsed(value)) values.convert(value, to);
  };
  const condition = (value: Expr | null) => {
    expression(value);
    if (value && parsed(value)) values.condition(value);
  };

  const declarators = (list: readonly Declarator[], place: "variable" | "field" = "variable") => {
    for (const declarator of list) {
      const { nameToken, arrayDims, init } = declarator;
      arrayDims.forEach(expression);
      if (parsed(declarator)) declared.array(declarator, place);
      expression(init);
      convert(init, typeAt(nameToken));
    }
  };

  const statement = (stmt: Stmt, fn: FunctionDecl) => {
    switch (stmt.kind) {
      case "DeclStmt":
        if (stmt.decl.kind === "VarDecl") declared.local(stmt.decl);
        declaration(stmt.decl);
        return;
      case "Case":
        expression(stmt.value);
        if (stmt.value && parsed(stmt)) declared.constant(stmt.value, message("hlsl.caseLabel"));
        return;
      case "ExprStmt":
        expression(stmt.expr);
        return;
      case "If": case "While": case "DoWhile":
        condition(stmt.cond);
        return;
      case "For":
        condition(stmt.cond);
        expression(stmt.step);
        return;
      case "Switch":
        condition(stmt.value);
        return;
      case "Return": {
        expression(stmt.value);
        const type = typeAt(fn.nameToken);
        if (!type || !parsed(stmt)) return;
        if (type.k === "void" ? stmt.value && !["void", "unknown"].includes(stmt.value.valueType?.k ?? "unknown") : !stmt.value) {
          report({ code: "HLSL_RETURN", first: stmt.first, last: stmt.last, message: message(stmt.value ? "hlsl.returnInVoid" : "hlsl.returnEmpty", { name: fn.name, type: typeToString(type) }) });
        } else convert(stmt.value, type);
        return;
      }
    }
  };

  const declareFunction = (fn: FunctionDecl) => {
    declared.type(fn.returnType);
    if (parsed({ first: fn.first, last: fn.body?.first ?? fn.last })) declared.parameters(fn);
    for (const { nameToken, init, type } of fn.params) {
      declared.type(type);
      expression(init);
      convert(init, nameToken === null ? undefined : typeAt(nameToken));
    }
    eachStatement(fn.body, (stmt) => statement(stmt, fn));
  };

  const struct = (decl: StructDecl) => {
    const { fields, methods, nested, trailing } = decl;
    if (parsed(decl)) declared.struct(decl);
    for (const field of fields) {
      declared.type(field.type);
      declarators(field.declarators, "field");
    }
    nested.forEach(struct);
    methods.forEach(declareFunction);
    declarators(trailing);
  };

  const declaration = (decl: Decl) => {
    switch (decl.kind) {
      case "VarDecl":
        declared.type(decl.type);
        declarators(decl.declarators);
        return;
      case "CBufferDecl": decl.members.forEach(declaration); return;
      case "StructDecl": struct(decl); return;
      case "TypedefDecl": if (decl.type.kind === "StructDecl") struct(decl.type); return;
      case "EnumDecl": decl.members.forEach(({ value }) => expression(value)); return;
      case "FunctionDecl": declareFunction(decl); return;
    }
  };

  for (const decl of declarations) {
    if (decl.kind === "VarDecl") declared.global(decl);
    declaration(decl);
  }
  scopeRules(unit, { parsed, whole: entries !== null }, report);
  if (entries?.length) programRules(unit, entries, declared.constant, report);
  return findings;
}
