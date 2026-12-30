// The code of a program that certainly runs. FXC drops the code that a constant
// condition excludes before it checks what is in it, and it follows constants
// through locals and arguments, so what is wrong there may still compile. A
// condition that depends on an input of the program excludes nothing. Any other
// may be constant: what it decides on is left out here.

import type { BoundSymbol } from "../bind/binder";
import type { Declarator, Expr, FunctionDecl, Param, Span, Stmt } from "../hlsl/ast";
import type { Message } from "../text/message";
import type { Type } from "../types/type";
import { writtenArguments, type Call } from "./call-rules";
import type { Unit } from "./finding";
import { childrenOf, eachExpression, eachStatement, expressionsOf, functionsOf } from "./walk";

/** A function that Unity compiles for a stage. `unlike`: the files with code that this stage may not read as it is here. `derivatives`: the stage has them, as only the fragment stage does in most programs. */
export type Entry = { stage: string; symbol: BoundSymbol; unlike: ReadonlySet<string>; derivatives?: true };

/** A function as calls from an entry reach it. Calls whose arguments vary alike share one. */
export type Frame = {
  entry: Entry;
  fn: FunctionDecl;
  callers: Array<{ frame: Frame; call: Call }>; // none for the entry itself
  calls: Map<Expr, Frame>;
  varying: Set<string>; // the locals and parameters that depend on an input
  live: Set<Expr>; // what certainly runs
};

export type Around = { loop: boolean; switch: boolean };
/** Reports what an entry runs or declares, unless its stage may not read the code as it is here. */
export type LiveReport = (entry: Entry, code: string, place: Span, text: Message, related?: BoundSymbol) => void;
export type Visitor = {
  expression: (expr: Expr, frame: Frame) => void;
  statement: (stmt: Stmt, frame: Frame, around: Around) => void;
  /** A call of a function that is running already. */
  recursion: (call: Call, callee: BoundSymbol, frame: Frame) => void;
};

export class LiveCode {
  readonly functions: ReadonlyMap<number, FunctionDecl>; // those with a body, by the token of the name
  private readonly byToken: ReadonlyMap<number, BoundSymbol>;
  private readonly written = new Map<FunctionDecl, ReadonlyMap<string, number>>();
  private readonly frames = new Map<string, Frame>();
  private readonly running: FunctionDecl[] = [];
  private readonly unit: Unit;
  private readonly visitor: Visitor;

  constructor(unit: Unit, visitor: Visitor) {
    this.unit = unit;
    this.visitor = visitor;
    this.byToken = new Map([...unit.bound.symbols.values()].map((symbol) => [symbol.declToken, symbol]));
    this.functions = new Map(functionsOf(unit.ast.decls).filter(({ body }) => body).map((fn) => [fn.nameToken, fn]));
  }

  follow(entry: Entry): Frame | null {
    const fn = this.functions.get(entry.symbol.declToken);
    return fn && !this.isUnlike(entry, fn.nameToken) ? this.enter(entry, fn, fn.params, null) : null;
  }

  isUnlike(entry: Entry, token: number): boolean {
    return entry.unlike.has(this.unit.tokens[token].fileId);
  }

  /** Whether the stage may have other fields in the struct than those here. */
  hasUnlikeFields(entry: Entry, type: Type | undefined): boolean {
    if (type?.k === "array") return this.hasUnlikeFields(entry, type.elem);
    const fields = type?.k === "struct" ? this.unit.bound.structs.get(type.symbolId)?.fields.values() : undefined;
    return [...fields ?? []].some((field) => this.isUnlike(entry, field.declToken) || this.hasUnlikeFields(entry, field.type));
  }

  symbolOf(expr: Expr): BoundSymbol | undefined {
    return expr.symbolId === undefined ? undefined : this.unit.bound.symbols.get(expr.symbolId);
  }

  /** The definition that a prototype stands for, if there is one. */
  definitionOf(symbol: BoundSymbol): BoundSymbol {
    if (!symbol.prototype) return symbol;
    const keys = (types?: readonly Type[]) => types?.map(({ key }) => key).join(",");
    const same = symbol.container ? this.unit.bound.structs.get(symbol.container)?.methods : this.unit.bound.globals.get(symbol.name);
    return same?.find((other) => !other.prototype && other.name === symbol.name && other.namespace === symbol.namespace && keys(other.params?.types) === keys(symbol.params?.types)) ?? symbol;
  }

  /** The symbol that a declarator or a parameter declares. */
  declared({ nameToken }: Declarator | Param): BoundSymbol | undefined {
    return nameToken === null ? undefined : this.byToken.get(nameToken);
  }

  /** Whether the value depends on an input: a uniform, a resource, or what the program passes to its entry. */
  varies(expr: Expr, frame: Frame): boolean {
    if (expr.constant !== undefined) return false;
    if (expr.kind !== "Ident") return childrenOf(expr).some((child) => this.varies(child, frame));
    const symbol = this.symbolOf(expr);
    if (!symbol) return false;
    if (frame.varying.has(symbol.id)) return expr.first <= (this.writtenIn(frame.fn).get(symbol.id) ?? Infinity);
    return symbol.kind === "variable" && symbol.container === null && !symbol.modifiers?.some((word) => word === "static" || word === "groupshared");
  }

  /** Whether the function writes the variable after its initializer. */
  isWritten(symbol: BoundSymbol, fn: FunctionDecl): boolean {
    return this.writtenIn(fn).has(symbol.id);
  }

  writtenBy(call: Call): Expr[] {
    return writtenArguments(this.unit, call);
  }

  private enter(entry: Entry, fn: FunctionDecl, inputs: readonly Param[], from: { frame: Frame; call: Call } | null): Frame {
    const varying = new Set(inputs.flatMap((param) => this.declared(param)?.id ?? []));
    const key = [entry.stage, entry.symbol.id, fn.nameToken, ...varying].join(" ");
    const known = this.frames.get(key);
    if (known) {
      if (from) known.callers.push(from);
      return known;
    }
    const frame: Frame = { entry, fn, callers: from ? [from] : [], calls: new Map(), varying, live: new Set() };
    this.frames.set(key, frame);
    this.running.push(fn);
    this.statement(fn.body!, frame, { loop: false, switch: false });
    this.running.pop();
    return frame;
  }

  /** The last token of the first write to each variable, not counting its initializer. */
  private writtenIn(fn: FunctionDecl): ReadonlyMap<string, number> {
    const known = this.written.get(fn);
    if (known) return known;
    const written = new Map<string, number>();
    const add = (target: Expr, { last }: Expr) => {
      while (target.kind === "Member" || target.kind === "Index") target = target.object;
      if (target.symbolId !== undefined) written.set(target.symbolId, Math.min(last, written.get(target.symbolId) ?? last));
    };
    eachStatement(fn.body, (stmt) => expressionsOf(stmt).forEach((root) => eachExpression(root, (expr) => {
      if (expr.kind === "Assign") add(expr.target, expr);
      else if (expr.kind === "Unary" && /^(?:\+\+|--)$/.test(expr.op)) add(expr.operand, expr);
      else if (expr.kind === "Call") this.writtenBy(expr).forEach((arg) => add(arg, expr));
    })));
    this.written.set(fn, written);
    return written;
  }

  private expression(expr: Expr | null, frame: Frame): void {
    if (!expr) return;
    if (expr.kind === "Ternary" && expr.cond.constant !== undefined) {
      this.expression(expr.cond.constant ? expr.then : expr.else, frame);
    } else if (expr.kind === "Binary" && /^(?:&&|\|\|)$/.test(expr.op) && expr.left.constant !== undefined) {
      if (Boolean(expr.left.constant) === (expr.op === "&&")) this.expression(expr.right, frame);
    } else for (const child of childrenOf(expr)) this.expression(child, frame);
    frame.live.add(expr);
    this.visitor.expression(expr, frame);
    if (expr.kind === "Call") this.call(expr, frame);
  }

  private call(call: Call, frame: Frame): void {
    const named = this.symbolOf(call.callee);
    const callee = named && this.definitionOf(named);
    const fn = callee && this.functions.get(callee.declToken);
    if (fn && this.isUnlike(frame.entry, fn.nameToken)) return;
    if (!callee || !fn) return;
    if (this.running.includes(fn)) {
      this.visitor.recursion(call, callee, frame);
      return;
    }
    frame.calls.set(call, this.enter(frame.entry, fn, fn.params.filter((_, i) => call.args[i] && this.varies(call.args[i], frame)), { frame, call }));
  }

  /** Goes through a statement that certainly runs. Whether what follows it certainly does too. */
  private statement(stmt: Stmt | null, frame: Frame, around: Around): boolean {
    if (!stmt) return true;
    this.visitor.statement(stmt, frame, around);
    switch (stmt.kind) {
      case "Block":
        return stmt.statements.every((inner) => this.statement(inner, frame, around));
      case "DeclStmt":
        if (stmt.decl.kind !== "VarDecl") return true;
        for (const declarator of stmt.decl.declarators) {
          this.expression(declarator.init, frame);
          const symbol = this.declared(declarator);
          if (symbol && declarator.init && this.varies(declarator.init, frame)) frame.varying.add(symbol.id);
        }
        return true;
      case "If": {
        this.statement(stmt.init, frame, around);
        this.expression(stmt.cond, frame);
        if (stmt.cond.constant !== undefined) return this.statement(stmt.cond.constant ? stmt.then : stmt.else, frame, around);
        if (!this.varies(stmt.cond, frame)) return !leaves(stmt);
        const then = this.statement(stmt.then, frame, around);
        return this.statement(stmt.else, frame, around) || then;
      }
      case "For": {
        this.statement(stmt.init, frame, around);
        if (this.runsOnce(stmt)) {
          this.expression(stmt.cond, frame);
          if (this.statement(stmt.body, frame, { loop: true, switch: false })) this.expression(stmt.step, frame);
        }
        return !leaves(stmt.body, ["Return"]);
      }
      case "While": case "DoWhile":
        return !leaves(stmt.body, ["Return"]);
      case "Switch":
        this.expression(stmt.value, frame);
        if (stmt.body.kind === "Block" && this.varies(stmt.value, frame)) {
          let runs = false;
          for (const inner of stmt.body.statements) {
            if (inner.kind === "Case") runs = true;
            if (runs) runs = this.statement(inner, frame, { ...around, switch: true });
          }
        }
        return !leaves(stmt.body, ["Return"]);
      case "Return":
        this.expression(stmt.value, frame);
        return false;
      case "Jump":
        return stmt.keyword === "discard";
      case "ExprStmt":
        this.expression(stmt.expr, frame);
        return true;
      default:
        return true;
    }
  }

  /** Whether the first test of `for (int i = 0; i < 4; ...)` holds. */
  private runsOnce({ init, cond }: Extract<Stmt, { kind: "For" }>): boolean {
    if (cond?.kind !== "Binary" || cond.left.kind !== "Ident" || cond.right.constant === undefined) return false;
    const variable = init?.kind === "DeclStmt" && init.decl.kind === "VarDecl" ? this.declared(init.decl.declarators[0]) : undefined;
    if (!variable || variable.id !== cond.left.symbolId || variable.value === undefined) return false;
    const [from, to] = [variable.value, cond.right.constant];
    return cond.op === "<" ? from < to : cond.op === "<=" ? from <= to : cond.op === ">" ? from > to : cond.op === ">=" && from >= to;
  }
}

/** Whether something in the statement can end what runs after it. */
function leaves(stmt: Stmt, kinds: ReadonlyArray<Stmt["kind"]> = ["Return", "Jump"]): boolean {
  let found = false;
  eachStatement(stmt, (inner) => { found ||= kinds.includes(inner.kind) && !(inner.kind === "Jump" && inner.keyword === "discard"); });
  return found;
}
