// What a whole program gets wrong, from its entry functions on: indices that
// are out of range, jumps, recursion, functions without a body, what the stage
// of an entry does not have, and with the modules that it asks, resources,
// semantics and how entry functions are declared. FXC checks most of these only
// in code that runs, so an error of both compilers is in such code (live-code.ts).

import type { BoundSymbol } from "../bind/binder";
import type { Declarator, Expr, Span, Stmt } from "../hlsl/ast";
import { message, type Message } from "../text/message";
import { baseOf, T, typeToString } from "../types/type";
import { unrollRule } from "./attribute-rules";
import { DataFlow, isNumber } from "./data-flow";
import { entryRules } from "./entry-rules";
import type { Report, Unit } from "./finding";
import { LiveCode, type Entry, type Frame, type LiveReport } from "./live-code";
import { primitiveRules } from "./primitive-rules";
import { resourceRules } from "./resource-rules";
import { semanticRules } from "./semantic-rules";
import { hasFragments, isRayStage, stageTitle, worksOnlyIn } from "./stage-rules";

const DERIVATIVES = /^(?:dd[xy](?:_coarse|_fine)?|fwidth)$/;
// What takes differences between neighboring fragments, and what to call instead of it.
const GRADIENTS: Record<string, string | undefined> = {
  ddx: "", ddx_coarse: "", ddx_fine: "", ddy: "", ddy_coarse: "", ddy_fine: "", fwidth: "",
  tex2D: "tex2Dlod", tex2Dbias: "tex2Dlod", tex2Dproj: "tex2Dlod", texCUBE: "texCUBElod",
  Sample: "SampleLevel", SampleBias: "SampleLevel", SampleCmp: "SampleCmpLevelZero", CalculateLevelOfDetail: "",
};

const isNegative = (expr: Expr): boolean => (expr.constant ?? 0) < 0 || (expr.kind === "Unary" && expr.op === "-" && isNumber(expr.operand));

/** `constant`: reports a value that is not one. */
export function programRules(unit: Unit, entries: readonly Entry[], constant: (expr: Expr, what: Message) => void, report: Report): void {
  const { bound: { globals, structs, symbols } } = unit;
  const at: LiveReport = (entry, code, { first, last }, text, related) => {
    if (live.isUnlike(entry, first)) return;
    report({
      code, first, last, message: text,
      ...(related && { related: [{ token: related.declToken, message: message("hlsl.declaredHere", { name: related.name }) }] }),
    });
  };
  const nameOf = (token: number): Span => ({ first: token, last: token });

  // Reported where the value reaches the output, which is known when all of the code has been followed.
  const whereUsed: Array<{ expr: Expr; frame: Frame; report: () => void }> = [];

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
      if (callee.prototype && !isRayStage(frame.entry.stage) && !hasBody(callee)) at(frame.entry, "HLSL_NO_BODY", nameOf(token), message("hlsl.noBody", { name }), callee);
      return;
    }
    const stages = expr.callee.kind === "Ident" ? worksOnlyIn(name, frame.entry.stage) : null;
    if (stages) at(frame.entry, "HLSL_STAGE", nameOf(token), message("hlsl.stageOnly", { name, stages: stages.map(stageTitle).join(", "), entry: frame.entry.symbol.name }), frame.entry.symbol);
    resources.call(expr, frame);
    if (resources.samplesWhole(expr)) whereUsed.push({ expr, frame, report: () => at(frame.entry, "HLSL_SAMPLE", nameOf(token), message("hlsl.sampleWhole", { name })) });
    if (!hasFragments(frame.entry.stage)) {
      if (name === "clip" && expr.args.length === 1 && (isNegative(expr.args[0]) || live.varies(expr.args[0], frame))) fragmentOnly(expr, name, frame);
      else if (Object.hasOwn(GRADIENTS, name) && (expr.callee.kind === "Ident" || expr.callee.object.valueType?.k === "object")
        && !frame.entry.derivatives && (frame.entry.stage !== "kernel" || !DERIVATIVES.test(name) || expr.args.some((arg) => perThread(arg, frame)))) whereUsed.push({ expr, frame, report: () => fragmentOnly(nameOf(token), name, frame) });
    }
  };

  // FXC computes what a kernel's derivatives of the same value for all threads are.
  const locals = new Map<string, Declarator>();
  const perThread = (expr: Expr, frame: Frame): boolean => {
    switch (expr.kind) {
      case "Ident": {
        const symbol = live.symbolOf(expr);
        if (!symbol || live.isWritten(symbol, frame.fn)) return false;
        const param = frame.callers.length ? undefined : frame.fn.params.find((other) => live.declared(other) === symbol);
        if (param) return /^SV_DispatchThreadID$/i.test(param.semantic ?? "");
        const init = locals.get(symbol.id)?.init;
        return init ? perThread(init, frame) : false;
      }
      case "Member": return perThread(expr.object, frame);
      case "Cast": return perThread(expr.operand, frame);
      case "Constructor": return expr.args.some((arg) => perThread(arg, frame));
      case "Index": return expr.object.valueType?.k === "object" && perThread(expr.index, frame);
      case "Binary": {
        const sides = [[expr.left, expr.right], ...(expr.op === "/" ? [] : [[expr.right, expr.left]])];
        return sides.some(([value, other]) => perThread(value, frame) && !perThread(other, frame)
          && (/^[+-]$/.test(expr.op) || (/^[*/]$/.test(expr.op) && (isNumber(other) || live.varies(other, frame)))));
      }
      default: return false;
    }
  };

  // What defines a method of an interface is the struct that is passed for it.
  const interfaces = new Set(unit.ast.decls.flatMap((decl) => (decl.kind === "StructDecl" && decl.keyword === "interface" ? decl.nameToken ?? [] : [])));
  const hasBody = ({ name, params, container }: BoundSymbol) => {
    const struct = container === null ? null : structs.get(container);
    if (container !== null && interfaces.has(symbols.get(container)?.declToken ?? -1)) return true;
    return struct?.partial || (struct ? struct.methods : globals.get(name))?.some((other) => !other.prototype && other.name === name && other.params?.types.length === params?.types.length);
  };

  const fragmentOnly = (place: Span, name: string, { entry }: Frame) => {
    const instead = GRADIENTS[name];
    at(entry, "HLSL_STAGE", place, message(instead ? "hlsl.fragmentOnlySample" : "hlsl.fragmentOnly", { name, entry: entry.symbol.name, instead: instead ?? "" }), entry.symbol);
  };

  const statement = (stmt: Stmt, frame: Frame, around: { loop: boolean; switch: boolean }) => {
    if (stmt.kind === "DeclStmt" && stmt.decl.kind === "VarDecl") {
      for (const declarator of stmt.decl.declarators) {
        const symbol = live.declared(declarator);
        if (symbol) locals.set(symbol.id, declarator);
      }
    }
    if ((stmt.kind === "For" || stmt.kind === "While" || stmt.kind === "DoWhile") && !isRayStage(frame.entry.stage)) unrolled(stmt, frame);
    if (stmt.kind === "Jump") {
      if (stmt.keyword === "discard") {
        if (!hasFragments(frame.entry.stage)) fragmentOnly(nameOf(stmt.first), "discard", frame);
      } else if (!around.loop && !(around.switch && stmt.keyword === "break")) {
        at(frame.entry, "HLSL_JUMP", nameOf(stmt.first), message(stmt.keyword === "break" ? "hlsl.breakOutside" : "hlsl.continueOutside"));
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
      if (callee.kind === "Ident" || callee.kind === "Member") at(entry, "HLSL_RECURSION", nameOf(callee.token), message("hlsl.recursion", { name: symbol.name }), symbol);
    },
  });

  const flow = new DataFlow(live);
  const resources = resourceRules(unit, live, at);
  const unrolled = unrollRule(live, at);
  const declared = entryRules(unit, constant, report);
  const primitives = primitiveRules(unit, live, constant, at);
  const semantics = semanticRules(unit, live, flow, at);
  for (const entry of entries) {
    const frame = live.follow(entry);
    // Of overloads, which one is the entry is not known.
    if (!frame || entries.some((other) => other !== entry && other.stage === entry.stage && other.symbol.name === entry.symbol.name && live.functions.has(other.symbol.declToken))) continue;
    semantics(entry, frame);
    declared(entry, frame.fn);
    primitives(entry, frame);
  }
  for (const { expr, frame, report: say } of whereUsed) if (flow.reachesOutput(expr, frame)) say();
}
