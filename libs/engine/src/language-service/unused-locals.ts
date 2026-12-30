// Local variables nothing reads or writes. Only what is certain in every
// variant is reported: another pass, a skipped branch, an argument a macro
// drops and the other `#define`s of a macro the function uses can all name
// the variable without the unit at hand having a use of it.

import { eachStatement } from "../check/walk";
import type { Expr, Stmt } from "../hlsl/ast";
import type { UnitServices } from "../services/services";
import type { SourceFile } from "../text/source-file";
import { message } from "../text/message";
import { intrinsicSignatures, methodSignatures, type BuiltinSignature } from "../types/builtin-signatures";
import { diagnosticSpan, type Diagnostic } from "./diagnostics";
import { bodyMentions, directLocation, functionDeclarations, sourceTokens } from "./source-structure";

type Range = { start: number; end: number };

// Object methods that only read.
const READING_METHOD = /^(?:Sample|Load|Gather|CalculateLevelOfDetail)/;

export function addUnusedLocals(units: readonly UnitServices[], fileId: string, out: Diagnostic[]): void {
  const unused = new Map<number, Range & { name: string; removal: Range | null }>();
  const used = new Set<number>();
  for (const services of units) {
    const { bound, result, ast } = services.unit;
    const file = result.files.get(fileId);
    if (!file) continue;
    const removals = new Map<number, Range>();
    const found = [...bound.symbols.values()].flatMap(({ id, kind, name, container, declToken }) => {
      const at = kind === "variable" && container !== null ? directLocation(services, declToken) : null;
      if (at?.fileId !== fileId) return [];
      if (!services.isUsed(id)) return [{ ...at, name, declToken }];
      used.add(at.start);
      return [];
    });
    if (!found.length) continue;
    for (const { body } of functionDeclarations(services)) if (body) findRemovals(services, file, body, removals);
    // `if (float a = f())` reads it.
    const tested = new Set<number>();
    for (const { body } of functionDeclarations(services)) eachStatement(body, (stmt) => {
      if ((stmt.kind === "If" || stmt.kind === "While") && stmt.init) tested.add(stmt.cond.first);
    });
    const macros = result.macroUses.filter(({ inDirective }) => !inDirective).map(({ name, location, expansion }) => ({ name, ...(expansion ?? location) }));
    const bodies = functionDeclarations(services).flatMap(({ body }): Range[] => {
      const first = body && directLocation(services, body.first);
      const last = body && directLocation(services, body.last);
      return first?.fileId === fileId && last?.fileId === fileId ? [{ start: first.start, end: last.end }] : [];
    });
    const errors = ast.errors.flatMap(({ token }) => directLocation(services, token) ?? []);
    const compiled = new Set(result.tokens.flatMap((token) => (token.fileId === fileId ? [token.start] : [])));
    for (const local of found) {
      const body = bodies.find(({ start, end }) => start <= local.start && local.start < end);
      const inside = (at: { fileId: string; start: number }) => !!body && at.fileId === fileId && body.start <= at.start && at.start < body.end;
      // What the parser skipped after an error can hold the use.
      const certain = body && !tested.has(local.declToken) && !errors.some(inside)
        // A use out of its block is an error of its own.
        && !bound.unresolved.some((token) => result.tokens[token].text === local.name && inside(result.tokens[token]))
        && !sourceTokens(file).some((token) => token.text === local.name && inside({ fileId, start: token.start }) && !compiled.has(token.start))
        && !bodyMentions([...result.files.values()], new Set(macros.filter(inside).map(({ name }) => name)), local.name);
      const removal = removals.get(local.declToken) ?? null;
      const before = unused.get(local.start);
      // Every program that compiles the line has to agree on what goes.
      const agreed = !before || (before.removal?.start === removal?.start && before.removal?.end === removal?.end);
      if (certain) unused.set(local.start, { start: local.start, end: local.end, name: local.name, removal: agreed ? removal : null });
      else used.add(local.start);
    }
  }
  const file = units.find(({ unit }) => unit.result.files.has(fileId))?.unit.result.files.get(fileId);
  for (const [start, { end, name, removal }] of file ? unused : []) {
    if (used.has(start)) continue;
    out.push({ code: "HLSL_UNUSED_LOCAL", severity: "warning", message: message("hlsl.unusedLocal", { name }), ...diagnosticSpan(file!, { start, end }),
      ...(removal ? { fixes: [{ title: message("fix.remove", { name }), edits: [{ ...diagnosticSpan(file!, removal), text: "" }] }] } : {}) });
  }
}

/** By the token of its name, what to delete of each local variable whose value has no other effect. */
function findRemovals(services: UnitServices, file: SourceFile, statement: Stmt, out: Map<number, Range>): void {
  const written = (first: number, last: number): Range | null => {
    const [a, b] = [directLocation(services, first), directLocation(services, last)];
    return a?.fileId === file.fileId && b?.fileId === file.fileId ? { start: a.start, end: b.end } : null;
  };
  switch (statement.kind) {
    case "If":
      findRemovals(services, file, statement.then, out);
      if (statement.else) findRemovals(services, file, statement.else, out);
      return;
    case "For": case "While": case "DoWhile": case "Switch":
      return findRemovals(services, file, statement.body, out);
    case "Block": break;
    default: return;
  }
  for (const inner of statement.statements) {
    if (inner.kind !== "DeclStmt" || inner.decl.kind !== "VarDecl") {
      findRemovals(services, file, inner, out);
      continue;
    }
    const whole = written(inner.first, inner.last);
    // A directive in it belongs to more than one variant.
    if (!whole || file.text[whole.end - 1] !== ";" || /^[ \t]*#/m.test(file.text.slice(whole.start, whole.end))) continue;
    const { declarators } = inner.decl;
    for (const [i, { nameToken, first, last, init }] of declarators.entries()) {
      if (init && !onlyReads(services, init)) continue;
      if (declarators.length === 1) {
        out.set(nameToken, withItsLine(file, whole));
        continue;
      }
      // With the comma before it, or the one after the first.
      const [own, beside] = [written(first, last), i ? written(declarators[i - 1].first, declarators[i - 1].last) : written(declarators[1].first, declarators[1].last)];
      if (own && beside) out.set(nameToken, i ? { start: beside.end, end: own.end } : { start: own.start, end: beside.start });
    }
  }
}

/** The whole lines when nothing else but a comment is on them; otherwise the statement and the space beside it. */
function withItsLine({ text }: SourceFile, { start, end }: Range): Range {
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  const lineEnd = text.indexOf("\n", end);
  const before = /[ \t]*$/.exec(text.slice(lineStart, start))![0].length;
  const after = text.slice(end, lineEnd < 0 ? text.length : lineEnd);
  if (/^\s*(?:\/\/.*)?$/.test(after)) {
    if (start - before === lineStart) return { start: lineStart, end: lineEnd < 0 ? text.length : lineEnd + 1 };
    if (!after.trim()) return { start: start - before, end };
  }
  return { start, end: end + /^[ \t]*/.exec(after)![0].length };
}

/** Whether evaluating the expression changes nothing: a function of the shader can write to a buffer or an `out` argument. */
function onlyReads(services: UnitServices, expr: Expr): boolean {
  const all = (...items: Expr[]) => items.every((item) => onlyReads(services, item));
  switch (expr.kind) {
    case "Ident": case "Literal": return true;
    case "Unary": return expr.op !== "++" && expr.op !== "--" && all(expr.operand);
    case "Binary": return all(expr.left, expr.right);
    case "Ternary": return all(expr.cond, expr.then, expr.else);
    case "Constructor": return all(...expr.args);
    case "Member": return all(expr.object);
    case "Index": return all(expr.object, expr.index);
    case "Cast": return all(expr.operand);
    case "InitList": return all(...expr.items);
    case "Call": {
      const { callee, args } = expr;
      const { calls, memberObjects } = services.unit.bound;
      const writes = ({ params }: BuiltinSignature) => params.length === args.length && params.some((param) => /^(?:in)?out\b/.test(param));
      if (callee.kind === "Member") {
        const object = memberObjects.get(callee.dotToken);
        // `Sample` and `Load` can write a status.
        return READING_METHOD.test(callee.name) && !!object && !methodSignatures(object, callee.name).some(writes) && all(callee.object, ...args);
      }
      return callee.kind === "Ident" && calls.some(({ token, intrinsic }) => token === callee.token && intrinsic)
        && !intrinsicSignatures(callee.name).some(writes) && all(...args);
    }
    case "Comma": case "Assign": case "Error": return false; // what a comma drops was written for its effect
  }
}
