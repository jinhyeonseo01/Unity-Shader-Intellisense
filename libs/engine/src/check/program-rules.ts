// What a whole program gets wrong, from its entry functions on: indices that
// are out of range, jumps, recursion, functions without a body, what only the
// fragment stage has, and semantics. FXC checks these only in code that runs,
// so an error of both compilers is in such code (live-code.ts).

import type { BoundSymbol } from "../bind/binder";
import type { Expr, FunctionDecl, Span, Stmt } from "../hlsl/ast";
import { message, type Message } from "../text/message";
import { typeToString, type Type } from "../types/type";
import { DataFlow } from "./data-flow";
import type { Report, Unit } from "./finding";
import { LiveCode, type Entry, type Frame } from "./live-code";

// What takes differences between neighboring fragments, and what to call instead of it.
const GRADIENTS: Record<string, string | undefined> = {
  ddx: "", ddx_coarse: "", ddx_fine: "", ddy: "", ddy_coarse: "", ddy_fine: "", fwidth: "",
  tex2D: "tex2Dlod", tex2Dbias: "tex2Dlod", tex2Dproj: "tex2Dlod", texCUBE: "texCUBElod",
  Sample: "SampleLevel", SampleBias: "SampleLevel", SampleCmp: "SampleCmpLevelZero", CalculateLevelOfDetail: "",
};

export function programRules(unit: Unit, entries: readonly Entry[], report: Report): void {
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
      if (callee.prototype && !callee.container && !hasBody(callee)) at(frame.entry, "HLSL_NO_BODY", nameOf(token), message("hlsl.noBody", { name }), callee);
    } else if (frame.entry.stage === "vertex") {
      if (name === "clip" && expr.args.length === 1 && ((expr.args[0].constant ?? 0) < 0 || live.varies(expr.args[0], frame))) fragmentOnly(expr, name, frame);
      else if (Object.hasOwn(GRADIENTS, name) && (expr.callee.kind === "Ident" || expr.callee.object.valueType?.k === "object")) gradients.push({ expr, token, name, frame });
    }
  };

  const hasBody = ({ name, params }: BoundSymbol) => globals.get(name)?.some((other) => !other.prototype && other.params?.types.length === params?.types.length);

  const fragmentOnly = (place: Span, name: string, { entry }: Frame) => {
    const instead = GRADIENTS[name];
    at(entry, "HLSL_STAGE", place, message(instead ? "hlsl.fragmentOnlySample" : "hlsl.fragmentOnly", { name, entry: entry.symbol.name, instead: instead ?? "" }), entry.symbol);
  };

  const statement = (stmt: Stmt, frame: Frame, around: { loop: boolean; switch: boolean }) => {
    if (stmt.kind === "Jump") {
      if (stmt.keyword === "discard") {
        if (frame.entry.stage === "vertex") fragmentOnly(nameOf(stmt.first), "discard", frame);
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
    check(fn.nameToken, tokenTypes.get(fn.nameToken), fn.semantic, {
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

  for (const entry of entries) {
    const frame = live.follow(entry);
    if (frame && /^(?:vertex|fragment)$/.test(entry.stage)) semantics(entry, frame.fn);
  }
  if (!gradients.length) return;
  const flow = new DataFlow(live);
  for (const { expr, token, name, frame } of gradients) if (flow.reachesOutput(expr, frame)) fragmentOnly(nameOf(token), name, frame);
}
