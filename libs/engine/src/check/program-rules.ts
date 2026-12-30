// What a whole program gets wrong, from its entry functions on: indices that
// are out of range, jumps, recursion, functions without a body, what only the
// fragment stage has, semantics, and how entry functions are declared. FXC checks these only in code that runs,
// so an error of both compilers is in such code (live-code.ts).

import type { BoundSymbol } from "../bind/binder";
import type { Declarator, Expr, FunctionDecl, Span, Stmt } from "../hlsl/ast";
import { message, type Message } from "../text/message";
import { typeToString, type Type } from "../types/type";
import { DataFlow, isNumber } from "./data-flow";
import { entryRules } from "./entry-rules";
import type { Report, Unit } from "./finding";
import { LiveCode, type Entry, type Frame } from "./live-code";

// The stages that were asked for what only the fragment stage has, and have none of it.
const NO_FRAGMENTS = new Set(["vertex", "kernel", "raygeneration", "miss"]);
// Ray tracing shaders are libraries: only DXC compiles them, and it takes a call of what a library does not define.
const RAY_STAGES = new Set(["raygeneration", "miss", "closesthit", "anyhit", "intersection", "callable"]);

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
  const { bound: { symbols, structs, globals, tokenTypes } } = unit;
  const at = (entry: Entry, code: string, { first, last }: Span, text: Message, related?: BoundSymbol) => {
    if (live.isUnlike(entry, first)) return;
    report({
      code, first, last, message: text,
      ...(related && { related: [{ token: related.declToken, message: message("hlsl.declaredHere", { name: related.name }) }] }),
    });
  };
  const nameOf = (token: number): Span => ({ first: token, last: token });

  // Whether these reach the output is known when all of the code has been followed.
  const gradients: Array<{ expr: Extract<Expr, { kind: "Call" }>; token: number; name: string; frame: Frame }> = [];

  const expression = (expr: Expr, frame: Frame) => {
    if (expr.kind === "Index") {
      const [type, index] = [expr.object.valueType, expr.index.constant];
      // FXC alone says it of an array of textures.
      const size = type?.k === "array" && type.elem.k !== "object" ? type.size : type?.k === "vector" ? type.n : null;
      if (type && size !== null && index !== undefined && (index < 0 || index >= size)) at(frame.entry, "HLSL_INDEX_RANGE", expr.index, message("hlsl.indexRange", { type: typeToString(type), index }));
    }
    if (expr.kind !== "Call" || (expr.callee.kind !== "Ident" && expr.callee.kind !== "Member")) return;
    const { name, token } = expr.callee;
    const callee = live.symbolOf(expr.callee);
    if (callee) {
      if (callee.prototype && !callee.container && !RAY_STAGES.has(frame.entry.stage) && !hasBody(callee)) at(frame.entry, "HLSL_NO_BODY", nameOf(token), message("hlsl.noBody", { name }), callee);
    } else if (NO_FRAGMENTS.has(frame.entry.stage)) {
      if (name === "clip" && expr.args.length === 1 && (isNegative(expr.args[0]) || live.varies(expr.args[0], frame))) fragmentOnly(expr, name, frame);
      else if (Object.hasOwn(GRADIENTS, name) && (expr.callee.kind === "Ident" || expr.callee.object.valueType?.k === "object")
        && !frame.entry.derivatives && (frame.entry.stage !== "kernel" || !DERIVATIVES.test(name) || expr.args.some((arg) => perThread(arg, frame)))) gradients.push({ expr, token, name, frame });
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

  const hasBody = ({ name, params }: BoundSymbol) => globals.get(name)?.some((other) => !other.prototype && other.params?.types.length === params?.types.length);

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
    if (stmt.kind === "Jump") {
      if (stmt.keyword === "discard") {
        if (NO_FRAGMENTS.has(frame.entry.stage)) fragmentOnly(nameOf(stmt.first), "discard", frame);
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

  /** The first field that has no semantic, neither its own nor one of the fields in it. */
  const withoutSemantic = (type: Type): BoundSymbol | null => {
    const fields = type.k === "struct" ? structs.get(type.symbolId) : undefined;
    for (const field of fields?.fields.values() ?? []) {
      if (field.semantic || field.modifiers?.includes("static")) continue;
      if (field.type.k !== "struct") return field.type.k === "object" || field.type.k === "unknown" ? null : field;
      const inner = withoutSemantic(field.type);
      if (inner) return inner;
    }
    return null;
  };

  const semantics = (entry: Entry, fn: FunctionDecl) => {
    const check = (token: number, type: Type | undefined, semantic: string | null, texts: { itself: Message; field: (field: BoundSymbol) => Message }) => {
      if (semantic || !type || ["void", "unknown", "object"].includes(type.k)) return;
      if (type.k !== "struct") at(entry, "HLSL_SEMANTIC", nameOf(token), texts.itself);
      else {
        const field = structs.get(type.symbolId)?.partial ? null : withoutSemantic(type);
        if (field) at(entry, "HLSL_SEMANTIC", nameOf(token), texts.field(field), field);
      }
    };
    const names = { entry: entry.symbol.name };
    if (entry.stage !== "kernel") check(fn.nameToken, tokenTypes.get(fn.nameToken), fn.semantic, {
      itself: message("hlsl.returnSemantic", names),
      field: ({ name }) => message("hlsl.returnFieldSemantic", { ...names, field: name }),
    });
    for (const { name, nameToken, semantic, modifiers } of fn.params) {
      // One of the compilers takes a uniform.
      if (name === null || nameToken === null || modifiers.includes("uniform")) continue;
      check(nameToken, tokenTypes.get(nameToken), semantic, {
        itself: message("hlsl.parameterSemantic", { ...names, name }),
        field: (field) => message("hlsl.parameterFieldSemantic", { ...names, name, field: field.name }),
      });
    }
  };

  const declared = entryRules(unit, constant, report);
  for (const entry of entries) {
    const frame = live.follow(entry);
    if (!frame) continue;
    if (/^(?:vertex|fragment|kernel)$/.test(entry.stage)) semantics(entry, frame.fn);
    declared(entry, frame.fn);
  }
  if (!gradients.length) return;
  const flow = new DataFlow(live);
  for (const { expr, token, name, frame } of gradients) if (flow.reachesOutput(expr, frame)) fragmentOnly(nameOf(token), name, frame);
}
