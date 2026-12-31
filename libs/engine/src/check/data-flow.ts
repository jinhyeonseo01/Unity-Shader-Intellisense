// Whether a value certainly ends up in what an entry function gives back or
// writes to a resource. The compilers drop a value that does not, with the
// instruction that made it. Any doubt answers no: a variable written again, an
// element of an array, a factor that may be zero.

import type { BoundSymbol } from "../bind/binder";
import { isOutput, type Declarator, type Expr, type FunctionDecl, type Stmt } from "../hlsl/ast";
import { childrenOf, eachExpression, eachExpressionIn, eachStatement, expressionsOf } from "../hlsl/walk";
import { componentIndex } from "../types/builtins";
import type { Call } from "./calls";
import type { Frame, LiveCode } from "./live-code";

/** A variable or a part of it: `o.uv.xy` is `o` with the path `uv`, `~01`. */
type Place = { symbol: BoundSymbol; path: readonly string[] };
type Holder = Expr | Stmt | Declarator;
type Facts = { holders: Map<Expr, Holder>; writes: Array<{ place: Place; from: number }>; reads: Array<{ place: Place; expr: Expr }> };
/** The call whose argument is followed through the function it calls. */
type Through = { frame: Frame; call: Call; through: Through | null };

export class DataFlow {
  private readonly facts = new Map<FunctionDecl, Facts>();
  private readonly following = new Set<Expr>();

  private readonly code: LiveCode;

  constructor(code: LiveCode) {
    this.code = code;
  }

  /** Whether the value of `expr` reaches the output of the frame's entry. `part`: of a struct, the fields that lead to what is asked about. */
  reachesOutput(expr: Expr, frame: Frame, through: Through | null = null, part: readonly string[] = []): boolean {
    if (this.following.has(expr)) return false;
    this.following.add(expr);
    try {
      return this.reaches(expr, frame, through, part);
    } finally {
      this.following.delete(expr);
    }
  }

  /** Whether what an entry is given in the part of its parameter reaches its output. */
  inputReachesOutput(symbol: BoundSymbol, part: readonly string[], frame: Frame): boolean {
    return this.survives({ symbol, path: part }, frame.fn.body!.first, frame, null);
  }

  /** The components that the function writes of one part of a variable. Null: all of them, or nobody knows which. */
  writtenParts(symbol: BoundSymbol, fn: FunctionDecl, path: readonly string[]): ReadonlySet<string> | null {
    const parts = new Set<string>();
    let whole = false;
    const write = (target: Expr) => {
      const place = this.placeOf(target, true);
      if (place?.symbol !== symbol || !overlap(place.path, path)) return;
      const components = place.path[path.length];
      if (components?.startsWith("~")) for (const component of components.slice(1)) parts.add(component);
      else whole = true;
    };
    eachExpressionIn(fn.body, (expr) => {
      for (const { target } of this.code.writes(expr)) write(target);
      // A method can write the fields of its struct.
      if (expr.kind === "Call" && expr.callee.kind === "Member") write(expr.callee.object);
    });
    return whole ? null : parts;
  }

  private reaches(expr: Expr, frame: Frame, through: Through | null, part: readonly string[]): boolean {
    const holder = this.factsOf(frame.fn).holders.get(expr);
    if (!holder) return false;
    const onward = (rest: readonly string[] = []) => this.reachesOutput(holder as Expr, frame, through, rest);
    if (!("kind" in holder)) {
      const symbol = this.code.declared(holder);
      return symbol !== undefined && this.survives({ symbol, path: part }, holder.last, frame, through);
    }
    // Only these keep a struct as it is.
    if (part.some(isField) && !["Return", "Assign", "Member", "Ternary", "Comma", "Call"].includes(holder.kind)) return false;
    switch (holder.kind) {
      case "Return":
        if (through) return this.reachesOutput(through.call, through.frame, through.through, part);
        return frame.callers.length ? frame.callers.some((caller) => this.reachesOutput(caller.call, caller.frame, null, part)) : true;
      case "If":
        return [holder.then, holder.else].some((branch) => branch && this.decides(branch, frame, through));
      case "Assign": {
        // The old value of `a += b` is in the new one.
        if (expr === holder.target && holder.op === "=") return false;
        if (this.isStored(holder.target)) return true;
        const place = this.placeOf(holder.target);
        return place !== null && this.survives({ symbol: place.symbol, path: [...place.path, ...part] }, holder.last, frame, through);
      }
      case "Member":
        // Another field of the struct is not the part.
        return overlap(memberPath(holder), part) && onward(part.slice(1));
      case "Unary": case "Cast": case "Constructor": case "Index": case "InitList":
        return onward();
      case "Binary": {
        const other = expr === holder.left ? holder.right : holder.left;
        if (/^(?:&&|\|\|)$/.test(holder.op)) return expr === holder.left ? onward() : this.code.varies(other, frame) && onward();
        if (/^[*/&%]$|<<|>>/.test(holder.op)) return (this.code.varies(other, frame) || isNumber(other)) && onward();
        const [a, b] = [this.placeOf(expr), this.placeOf(other)];
        return !(a && b && a.symbol === b.symbol) && onward();
      }
      case "Ternary":
        return this.code.varies(holder.cond, frame) && onward(part);
      case "Comma":
        return holder.items.at(-1) === expr && onward(part);
      case "Call": {
        const at = holder.args.indexOf(expr);
        if (at >= 0 && this.stores(holder)) return true;
        const callee = frame.calls.get(holder);
        if (callee && at >= 0) {
          const symbol = this.code.declared(callee.fn.params[at]);
          return symbol !== undefined && this.survives({ symbol, path: part }, callee.fn.body!.first, callee, { frame, call: holder, through });
        }
        // `lerp(a, b, 0)` drops one of them.
        return holder.callee.kind === "Ident" && holder.callee.symbolId === undefined && !part.some(isField)
          && holder.args.every((arg) => arg === expr || this.code.varies(arg, frame) || holder.args.length === 1) && onward();
      }
      default:
        return false;
    }
  }

  /** Whether what is in the place after the token `last` reaches the output. */
  private survives(place: Place, last: number, frame: Frame, through: Through | null): boolean {
    const { symbol, path } = place;
    if (symbol.container === null || symbol.kind === "field") return false;
    const { reads, writes } = this.factsOf(frame.fn);
    const same = (other: Place) => other.symbol === symbol && overlap(other.path, path);
    if (writes.some((write) => write.from > last && same(write.place))) return false;
    if (reads.some(({ place: read, expr }) => expr.first > last && same(read) && frame.live.has(expr) && this.reachesOutput(expr, frame, through, path.slice(read.path.length)))) return true;
    const at = frame.fn.params.findIndex((param) => this.code.declared(param) === symbol && isOutput(param));
    if (at < 0) return false;
    if (!frame.callers.length) return true;
    return (through ? [through] : frame.callers.map((caller) => ({ ...caller, through: null }))).some((caller) => {
      const target = caller.call.args[at] && this.placeOf(caller.call.args[at]);
      return target ? this.survives({ symbol: target.symbol, path: [...target.path, ...path] }, caller.call.last, caller.frame, caller.through) : false;
    });
  }

  /** Whether the output depends on whether the statement runs. */
  private decides(stmt: Stmt, frame: Frame, through: Through | null): boolean {
    let found = false;
    eachStatement(stmt, (inner) => {
      if (inner.kind !== "ExprStmt" || found || !frame.live.has(inner.expr)) return;
      if (inner.expr.kind === "Call") found = this.stores(inner.expr);
      if (inner.expr.kind !== "Assign") return;
      const place = this.placeOf(inner.expr.target);
      found = this.isStored(inner.expr.target) || place !== null && this.survives(place, inner.last, frame, through);
    });
    return found;
  }

  /** Whether a write to the target is one to an element of a resource. */
  private isStored(target: Expr): boolean {
    if (target.kind !== "Member" && target.kind !== "Index") return false;
    return (target.kind === "Index" && target.object.valueType?.k === "object") || this.isStored(target.object);
  }

  /** `b.Store(0, x)`, `p.Append(x)`, `InterlockedAdd(r[0], x)`. */
  private stores({ callee, args }: Call): boolean {
    if (callee.kind === "Member") return callee.object.valueType?.k === "object" && /^(?:Store\d?|Append)$/.test(callee.name);
    return callee.kind === "Ident" && callee.symbolId === undefined && /^Interlocked[A-Z]/.test(callee.name) && args.length > 1 && this.isStored(args[0]);
  }

  /** `around`: of an element of an array, the array. Without it, an element is no place: which one is not known. */
  private placeOf(expr: Expr, around = false): Place | null {
    if (around && expr.kind === "Index") return this.placeOf(expr.object, true);
    if (expr.kind === "Ident") {
      const symbol = this.code.symbolOf(expr);
      return symbol && (symbol.kind === "variable" || symbol.kind === "parameter") ? { symbol, path: [] } : null;
    }
    if (expr.kind !== "Member") return null;
    const object = this.placeOf(expr.object, around);
    if (!object) return null;
    return { symbol: object.symbol, path: [...object.path, ...memberPath(expr)] };
  }

  private factsOf(fn: FunctionDecl): Facts {
    const known = this.facts.get(fn);
    if (known) return known;
    const facts: Facts = { holders: new Map(), writes: [], reads: [] };
    const hold = (root: Expr, holder: Holder) => {
      facts.holders.set(root, holder);
      eachExpression(root, (expr) => {
        for (const child of childrenOf(expr)) facts.holders.set(child, expr);
        for (const { target, replaced } of this.code.writes(expr)) {
          const place = replaced ? this.placeOf(target, true) : null;
          if (place) facts.writes.push({ place, from: expr.first });
        }
      });
    };
    eachStatement(fn.body, (stmt) => {
      if (stmt.kind === "DeclStmt" && stmt.decl.kind === "VarDecl") {
        for (const declarator of stmt.decl.declarators) if (declarator.init) hold(declarator.init, declarator);
      } else expressionsOf(stmt).forEach((expr) => hold(expr, stmt));
    });
    // The longest part that is read: of `o.uv.x`, neither `o` nor `o.uv`.
    for (const [expr, holder] of facts.holders) {
      const place = "kind" in holder && holder.kind === "Member" ? null : this.placeOf(expr);
      if (place && !("kind" in holder && holder.kind === "Assign" && holder.target === expr && holder.op === "=")) facts.reads.push({ place, expr });
    }
    this.facts.set(fn, facts);
    return facts;
  }
}

/** A member as a part of a place: the name of a field, or `~` and the numbers of the components. */
const memberPath = ({ name, symbolId }: Extract<Expr, { kind: "Member" }>): string[] =>
  [symbolId === undefined ? `~${name.replace(/[xyzwrgba]/g, (letter) => String(componentIndex(letter)))}` : name];
const isField = (part: string): boolean => !part.startsWith("~");

/** Whether a write to one of the places changes the other. */
function overlap(a: readonly string[], b: readonly string[]): boolean {
  return a.slice(0, b.length).every((part, i) => part === b[i] || (part.startsWith("~") && b[i].startsWith("~") && [...part.slice(1)].some((component) => b[i].includes(component))));
}

/** Whether the expression is written as a number other than zero. */
export const isNumber = (expr: Expr): boolean => expr.kind === "Literal" && expr.literalKind === "number" && Number.parseFloat(expr.text) !== 0;
