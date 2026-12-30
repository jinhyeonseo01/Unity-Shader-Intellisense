// The attributes before a statement: `[unroll]`, `[branch]` and such.

import type { Attribute, Expr, Stmt } from "../hlsl/ast";
import { message } from "../text/message";
import type { Report } from "./finding";
import type { Frame, LiveCode, LiveReport } from "./live-code";
import { eachStatement } from "./walk";

const EXCLUSIVE: ReadonlyArray<readonly [string, string]> = [["branch", "flatten"], ["loop", "unroll"]];
type Loop = Extract<Stmt, { kind: "For" | "While" | "DoWhile" }>;

const named = (attributes: readonly Attribute[], name: string) => attributes.find((attribute) => attribute.name.toLowerCase() === name);

/** What the attributes say on their own, whether the statement runs or not. */
export function checkAttributes({ kind, attributes }: Extract<Stmt, { attributes: unknown }>, report: Report): void {
  for (const [a, b] of EXCLUSIVE) {
    const [first, second] = [named(attributes, a), named(attributes, b)];
    if (!first || !second) continue;
    const token = Math.max(first.nameToken, second.nameToken);
    report({ code: "HLSL_ATTRIBUTE", first: token, last: token, message: message("hlsl.attributePair", { name: a, other: b }) });
  }
  if (kind === "If" || kind === "Switch") return;
  const [times] = named(attributes, "unroll")?.args ?? [];
  if (times?.kind === "Unary" && times.op === "-") report({ code: "HLSL_ATTRIBUTE", first: times.first, last: times.last, message: message("hlsl.unrollCount") });
}

/** Reports a loop to unroll whose number of rounds an input decides. */
export function unrollRule(live: LiveCode, at: LiveReport): (loop: Loop, frame: Frame) => void {
  // `min(n, 8)`, `n & 7` and `a ? n : 1` have a most, which FXC finds.
  const isPlain = (expr: Expr): boolean => {
    switch (expr.kind) {
      case "Literal": return true;
      case "Ident": {
        const symbol = live.symbolOf(expr);
        return symbol?.kind !== "variable" || symbol.container === null || (symbol.init !== undefined && isPlain(symbol.init));
      }
      case "Member": return isPlain(expr.object);
      case "Cast": return isPlain(expr.operand);
      case "Binary": return /^[+-]$/.test(expr.op) && isPlain(expr.left) && isPlain(expr.right);
      default: return false;
    }
  };
  const varies = (expr: Expr, frame: Frame): boolean => isPlain(expr) && live.varies(expr, frame);

  return (loop, frame) => {
    const unroll = named(loop.attributes, "unroll");
    if (!unroll || unroll.args.length || !loop.cond || leavesLoop(loop.body)) return;
    const { cond } = loop;
    const comparison = cond.kind === "Binary" && /^[<>]=?$/.test(cond.op);
    const start = loop.kind === "For" && loop.init?.kind === "DeclStmt" && loop.init.decl.kind === "VarDecl" ? loop.init.decl.declarators[0].init : null;
    const step = loop.kind === "For" && loop.step?.kind === "Assign" ? loop.step.value : null;
    const decides = comparison ? [cond.left, cond.right, start, step] : cond.kind === "Ident" ? [cond] : [];
    if (decides.some((expr) => expr && varies(expr, frame))) at(frame.entry, "HLSL_ATTRIBUTE", { first: unroll.nameToken, last: unroll.nameToken }, message("hlsl.unrollUnbounded"));
  };
}

function leavesLoop(body: Stmt): boolean {
  let found = false;
  eachStatement(body, (stmt) => { found ||= stmt.kind === "Return" || (stmt.kind === "Jump" && stmt.keyword !== "discard"); });
  return found;
}
