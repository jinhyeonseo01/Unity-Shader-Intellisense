// Goes through statements and expressions, for the rules.

import type { Expr, Stmt } from "../hlsl/ast";

export function childrenOf(expr: Expr): readonly Expr[] {
  switch (expr.kind) {
    case "Unary": case "Cast": return [expr.operand];
    case "Binary": return [expr.left, expr.right];
    case "Assign": return [expr.target, expr.value];
    case "Ternary": return [expr.cond, expr.then, expr.else];
    case "Call": return [...(expr.callee.kind === "Member" ? [expr.callee.object] : expr.callee.kind === "Ident" ? [] : [expr.callee]), ...expr.args];
    case "Constructor": return expr.args;
    case "Member": return [expr.object];
    case "Index": return [expr.object, expr.index];
    case "InitList": case "Comma": return expr.items;
    default: return [];
  }
}

/** Visits the expression and what is in it, the inner ones first. */
export function eachExpression(expr: Expr | null, visit: (expr: Expr) => void): void {
  if (!expr) return;
  for (const child of childrenOf(expr)) eachExpression(child, visit);
  visit(expr);
}

/** Visits the statement and what is in it, the outer ones first. */
export function eachStatement(stmt: Stmt | null, visit: (stmt: Stmt) => void): void {
  if (!stmt) return;
  visit(stmt);
  switch (stmt.kind) {
    case "Block": stmt.statements.forEach((inner) => eachStatement(inner, visit)); return;
    case "If": eachStatement(stmt.then, visit); eachStatement(stmt.else, visit); return;
    case "For": eachStatement(stmt.init, visit); eachStatement(stmt.body, visit); return;
    case "While": case "DoWhile": case "Switch": eachStatement(stmt.body, visit); return;
  }
}
