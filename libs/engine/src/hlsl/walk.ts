// Goes through the statements and the expressions of the AST.

import type { Decl, Expr, FunctionDecl, Stmt, StructDecl } from "./ast";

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
    case "If": eachStatement(stmt.init, visit); eachStatement(stmt.then, visit); eachStatement(stmt.else, visit); return;
    case "For": eachStatement(stmt.init, visit); eachStatement(stmt.body, visit); return;
    case "While": eachStatement(stmt.init, visit); eachStatement(stmt.body, visit); return;
    case "DoWhile": case "Switch": eachStatement(stmt.body, visit); return;
  }
}

/** What the statement itself computes, not the statements in it. */
export function expressionsOf(stmt: Stmt): readonly Expr[] {
  const written = (() => {
    switch (stmt.kind) {
      case "DeclStmt": return stmt.decl.kind === "VarDecl" ? stmt.decl.declarators.map(({ init }) => init) : [];
      case "ExprStmt": return [stmt.expr];
      case "If": case "While": case "DoWhile": return [stmt.cond];
      case "For": return [stmt.cond, stmt.step];
      case "Switch": case "Case": case "Return": return [stmt.value];
      default: return [];
    }
  })();
  return written.filter((expr) => expr !== null);
}

/** Visits every expression in the statement, with those of the statements in it. */
export function eachExpressionIn(stmt: Stmt | null, visit: (expr: Expr) => void): void {
  eachStatement(stmt, (inner) => expressionsOf(inner).forEach((expr) => eachExpression(expr, visit)));
}

/** The functions of the declarations, those of structs too. */
export function functionsOf(decls: readonly Decl[]): FunctionDecl[] {
  const methodsOf = ({ methods, nested }: StructDecl): FunctionDecl[] => [...methods, ...nested.flatMap(methodsOf)];
  return decls.flatMap((decl) => {
    if (decl.kind === "FunctionDecl") return [decl];
    if (decl.kind === "CBufferDecl") return functionsOf(decl.members);
    const struct = decl.kind === "TypedefDecl" ? decl.type : decl;
    return struct.kind === "StructDecl" ? methodsOf(struct) : [];
  });
}
