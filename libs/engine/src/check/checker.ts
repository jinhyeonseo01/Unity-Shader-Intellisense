// The rules of HLSL that a program breaks although it parses and its names are
// known. The binder says what names and expressions mean; this says whether the
// compilers take them, and changes nothing. What they take is measured: an error
// is what both of Unity's compilers reject (tests/hlsl-rules.unity.json), and an
// unknown type or name is never one.

import type { Decl, Declarator, Expr, FunctionDecl, Span, Stmt, StructDecl, VarDecl } from "../hlsl/ast";
import { eachExpression, eachStatement } from "../hlsl/walk";
import { message } from "../text/message";
import { typeToString, type Type } from "../types/type";
import { checkAttributes } from "./attribute-rules";
import { callRules } from "./call-rules";
import { declarationRules } from "./declaration-rules";
import type { Entry } from "./entries";
import type { Finding, Report, Unit } from "./finding";
import { memberRules } from "./member-rules";
import { modifierRules } from "./modifier-rules";
import { programRules } from "./program-rules";
import { registerRules } from "./register-rules";
import { scopeRules } from "./scope-rules";
import { targetRules } from "./target-rules";
import { typeRules } from "./type-rules";
import { valueRules } from "./value-rules";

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
  const modifiers = modifierRules(unit, report);
  const type = typeRules(unit, report, declared.constant, modifiers);
  const registers = registerRules(unit, report);
  const members = memberRules(unit, report);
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
    if ("attributes" in stmt && parsed(stmt)) checkAttributes(stmt, report);
    switch (stmt.kind) {
      case "DeclStmt":
        if (stmt.decl.kind === "VarDecl") {
          declared.local(stmt.decl);
          variable(stmt.decl, "local");
        }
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
        const returned = typeAt(fn.nameToken);
        if (!returned || !parsed(stmt)) return;
        if (returned.k === "void" ? stmt.value && !["void", "unknown"].includes(stmt.value.valueType?.k ?? "unknown") : !stmt.value) {
          report({ code: "HLSL_RETURN", first: stmt.first, last: stmt.last, message: message(stmt.value ? "hlsl.returnInVoid" : "hlsl.returnEmpty", { name: fn.name, type: typeToString(returned) }) });
        } else convert(stmt.value, returned);
        return;
      }
    }
  };

  /** What the place of the declaration does not allow. */
  const variable = (decl: VarDecl, place: "global" | "local" | "field") => {
    if (!parsed(decl)) return;
    modifiers.variable(decl, place);
    registers.variable(decl);
  };

  const declareFunction = (fn: FunctionDecl, inStruct = false) => {
    type(fn.returnType);
    if (parsed({ first: fn.first, last: fn.nameToken })) modifiers.function(fn);
    if (parsed({ first: fn.first, last: fn.body?.first ?? fn.last })) declared.parameters(fn);
    for (const param of fn.params) {
      const { nameToken, init } = param;
      type(param.type);
      if (parsed(param)) modifiers.parameter(param);
      expression(init);
      convert(init, nameToken === null ? undefined : typeAt(nameToken));
    }
    if (fn.body && parsed(fn.body)) members(fn, inStruct);
    eachStatement(fn.body, (stmt) => statement(stmt, fn));
  };

  const struct = (decl: StructDecl) => {
    const { fields, methods, nested, trailing } = decl;
    if (parsed(decl)) declared.struct(decl);
    for (const field of fields) {
      type(field.type);
      variable(field, "field");
      declarators(field.declarators, "field");
    }
    nested.forEach(struct);
    methods.forEach((method) => declareFunction(method, true));
    declarators(trailing);
  };

  const declaration = (decl: Decl) => {
    switch (decl.kind) {
      case "VarDecl":
        type(decl.type);
        declarators(decl.declarators);
        return;
      case "CBufferDecl":
        if (parsed(decl)) registers.buffer(decl);
        for (const member of decl.members) {
          if (member.kind === "VarDecl" && parsed(member)) registers.variable(member, true);
          declaration(member);
        }
        return;
      case "StructDecl": struct(decl); return;
      case "TypedefDecl": if (decl.type.kind === "StructDecl") struct(decl.type); else type(decl.type); return;
      case "EnumDecl": decl.members.forEach(({ value }) => expression(value)); return;
      case "FunctionDecl": declareFunction(decl); return;
    }
  };

  for (const decl of declarations) {
    if (decl.kind === "VarDecl") variable(decl, "global");
    declaration(decl);
  }
  scopeRules(unit, { parsed, whole: entries !== null }, report);
  if (entries?.length) programRules(unit, entries, declared.constant, report);
  return findings;
}
