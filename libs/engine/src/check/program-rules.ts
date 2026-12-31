// What a whole program gets wrong, from its entry functions on: indices that
// are out of range, jumps, recursion, functions without a body or for another
// stage, and what the modules that it asks find. FXC checks most of these only
// in code that runs, so an error of both compilers is in such code (live-code.ts).

import type { BoundSymbol } from "../bind/binder";
import type { Expr, Stmt } from "../hlsl/ast";
import { message } from "../text/message";
import { baseOf, T, typeToString } from "../types/type";
import { unrollRule } from "./attribute-rules";
import { DataFlow } from "./data-flow";
import type { Constant } from "./declaration-rules";
import type { Entry } from "./entries";
import { entryRules } from "./entry-rules";
import { declaredHere, tokenSpan, type Report, type Unit } from "./finding";
import { fragmentRules } from "./fragment-rules";
import { LiveCode, type Around, type Frame, type LiveReport } from "./live-code";
import { primitiveRules } from "./primitive-rules";
import { resourceRules } from "./resource-rules";
import { semanticRules } from "./semantic-rules";
import { isRayStage, stageTitle, worksOnlyIn } from "./stage-rules";

export function programRules(unit: Unit, entries: readonly Entry[], constant: Constant, report: Report): void {
  const { bound: { globals, structs, symbols } } = unit;
  const at: LiveReport = (entry, code, { first, last }, text, related, more) => {
    if (!live.isUnlike(entry, first)) report({ code, first, last, message: text, ...more, ...(related && { related: declaredHere(related.name, related.declToken) }) });
  };

  // Reported where the value reaches the output, which is known when all of the code has been followed.
  const used: Array<{ expr: Expr; frame: Frame; say: () => void }> = [];

  const expression = (expr: Expr, frame: Frame) => {
    if (expr.kind === "Index") {
      const [type, index] = [expr.object.valueType, expr.index.constant];
      // FXC alone says it of an array of textures.
      const size = type?.k === "array" && type.elem.k !== "object" ? type.size : type?.k === "vector" ? type.n : null;
      if (type && size !== null && index !== undefined && (index < 0 || index >= size)) at(frame.entry, "HLSL_INDEX_RANGE", expr.index, message("hlsl.indexRange", { type: typeToString(type), index }));
    }
    if (expr.kind === "Binary" && expr.op === "%" && [expr.left, expr.right].some(({ valueType }) => baseOf(valueType ?? T.unknown) === "double")) {
      at(frame.entry, "HLSL_OPERAND", expr, message("hlsl.operands", { operator: "%", left: typeToString(expr.left.valueType!), right: typeToString(expr.right.valueType!) }));
    }
    if (expr.kind === "Ident") resources.name(expr, frame);
    if (expr.kind !== "Call" || (expr.callee.kind !== "Ident" && expr.callee.kind !== "Member")) return;
    const { name, token } = expr.callee;
    const callee = live.symbolOf(expr.callee);
    if (callee) {
      if (callee.prototype && !isRayStage(frame.entry.stage) && !hasBody(callee)) at(frame.entry, "HLSL_NO_BODY", tokenSpan(token), message("hlsl.noBody", { name }), callee);
      return;
    }
    const stages = expr.callee.kind === "Ident" ? worksOnlyIn(name, frame.entry.stage) : null;
    if (stages) at(frame.entry, "HLSL_STAGE", tokenSpan(token), message("hlsl.stageOnly", { name, stages: stages.map(stageTitle).join(", "), entry: frame.entry.symbol.name }), frame.entry.symbol);
    resources.call(expr, frame);
    const whereUsed = (say: () => void) => used.push({ expr, frame, say });
    if (resources.samplesWhole(expr)) whereUsed(() => at(frame.entry, "HLSL_SAMPLE", tokenSpan(token), message("hlsl.sampleWhole", { name })));
    fragments.call(expr, frame, whereUsed);
  };

  // What defines a method of an interface is the struct that is passed for it.
  const interfaces = new Set(unit.ast.decls.flatMap((decl) => (decl.kind === "StructDecl" && decl.keyword === "interface" ? decl.nameToken ?? [] : [])));
  const hasBody = ({ name, params, container }: BoundSymbol) => {
    const struct = container === null ? null : structs.get(container);
    if (container !== null && interfaces.has(symbols.get(container)?.declToken ?? -1)) return true;
    return struct?.partial || (struct ? struct.methods : globals.get(name))?.some((other) => !other.prototype && other.name === name && other.params?.types.length === params?.types.length);
  };

  const statement = (stmt: Stmt, frame: Frame, around: Around) => {
    if ((stmt.kind === "For" || stmt.kind === "While" || stmt.kind === "DoWhile") && !isRayStage(frame.entry.stage)) unrolled(stmt, frame);
    if (stmt.kind === "Jump") {
      if (stmt.keyword === "discard") {
        fragments.discard(stmt.first, frame);
      } else if (!around.loop && !(around.switch && stmt.keyword === "break")) {
        at(frame.entry, "HLSL_JUMP", tokenSpan(stmt.first), message(stmt.keyword === "break" ? "hlsl.breakOutside" : "hlsl.continueOutside"));
      }
    } else if (stmt.kind === "Switch" && stmt.body.kind === "Block") {
      const seen = new Set<number | "default">();
      for (const label of stmt.body.statements) {
        if (label.kind !== "Case") continue;
        const value = label.value ? label.value.constant : "default";
        if (value === undefined) continue;
        if (seen.has(value)) at(frame.entry, "HLSL_REDEFINITION", label, value === "default" ? message("hlsl.defaultTwice") : message("hlsl.caseTwice", { value }));
        seen.add(value);
      }
    }
  };

  const live = new LiveCode(unit, {
    expression, statement,
    recursion: ({ callee }, symbol, { entry }) => {
      if (callee.kind === "Ident" || callee.kind === "Member") at(entry, "HLSL_RECURSION", tokenSpan(callee.token), message("hlsl.recursion", { name: symbol.name }), symbol);
    },
  });

  const flow = new DataFlow(live);
  const resources = resourceRules(unit, live, at);
  const fragments = fragmentRules(live, at);
  const unrolled = unrollRule(live, at);
  const declared = entryRules(unit, constant, at);
  const primitives = primitiveRules(unit, live, constant, at);
  const semantics = semanticRules(unit, live, flow, at);
  for (const entry of entries) {
    const frame = live.follow(entry);
    // Of overloads, which one is the entry is not known.
    if (!frame || entries.some((other) => other !== entry && other.stage === entry.stage && other.symbol.name === entry.symbol.name && live.functions.has(other.symbol.declToken))) continue;
    semantics(entry, frame);
    declared(entry, frame);
    primitives(entry, frame);
  }
  for (const { expr, frame, say } of used) if (flow.reachesOutput(expr, frame)) say();
}
