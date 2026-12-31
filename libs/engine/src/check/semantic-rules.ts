// What an entry function takes and gives back: that everything in it has a
// semantic, that the stage has that semantic in that type, that no two outputs
// share one, and that the position is written.

import type { BoundSymbol } from "../bind/binder";
import { isOutput, type Expr, type FunctionDecl, type Stmt } from "../hlsl/ast";
import { eachStatement } from "../hlsl/walk";
import { message, type Message } from "../text/message";
import { ownFields } from "../types/conversion";
import { dims, elementOf, isNumeric, typeToString, type ScalarBase, type Type } from "../types/type";
import type { DataFlow } from "./data-flow";
import type { Entry } from "./entries";
import { tokenSpan, type Unit } from "./finding";
import { interpolationRules } from "./interpolation-rules";
import type { Frame, LiveCode, LiveReport } from "./live-code";

/** Where a value is: in which parameter, through which fields, and what is written before those and itself. */
type Within = { parameter?: BoundSymbol; path: readonly string[]; words: readonly string[] };
/** One value that a stage reads or writes: a parameter, a field or a result. `semantic` is in upper case, `written` as it is in the code. `count`: how many semantics in a row it covers, `elements` of them for the elements of an array. */
export type Value = { token: number; name: string; semantic: string; written: string; index: number; count: number; elements: number; type: Type; field?: BoundSymbol; modifiers: readonly string[]; within: Within };
type Direction = "vertexInput" | "vertexOutput" | "fragmentInput" | "fragmentOutput";
/** `types`: those that a compiler takes, where that is not every one. `last`: the highest number after the name. */
type Accepted = { types?: RegExp; last?: number };

const POSITION = { types: /^(?:float|half|min16float|min10float)4$/, last: 0 };
const NUMBER = { types: /^(?:float|half|min16float|min10float)$/, last: 0 };
const DISTANCES = { types: /^(?:float|half|min16float|min10float)[1-4]?$/ };
const COUNT = { types: /^(?:uint|min16uint|bool)$/, last: 0 };
// Where nothing reads it, one of the compilers takes every type.
const ANY = { types: /./, last: 0 };
const LAYER = { types: /^(?:uint|min16uint)$/ };
/** Names in upper case, as they are compared. `others`: whether a name that is not here compiles, which one of the system never does. */
const STAGE_VALUES: Record<Direction, { values: Record<string, Accepted | undefined>; others: boolean; text: "hlsl.vertexInput" | "hlsl.vertexOutput" | "hlsl.fragmentInput" | "hlsl.fragmentOutput" }> = {
  // The names are those of the streams that Unity has in a mesh.
  vertexInput: {
    values: {
      POSITION: { last: 1 }, NORMAL: { last: 0 }, TANGENT: { last: 0 }, COLOR: { last: 0 }, TEXCOORD: { last: 7 }, BLENDWEIGHTS: { last: 0 }, BLENDINDICES: { last: 0 },
      SV_VERTEXID: COUNT, SV_INSTANCEID: COUNT, SV_POSITION: {}, SV_CLIPDISTANCE: {}, SV_CULLDISTANCE: {}, SV_RENDERTARGETARRAYINDEX: {}, SV_VIEWPORTARRAYINDEX: {},
    },
    others: false, text: "hlsl.vertexInput",
  },
  vertexOutput: {
    values: { SV_POSITION: POSITION, SV_CLIPDISTANCE: DISTANCES, SV_CULLDISTANCE: DISTANCES, SV_RENDERTARGETARRAYINDEX: LAYER, SV_VIEWPORTARRAYINDEX: LAYER, SV_INSTANCEID: {} },
    others: true, text: "hlsl.vertexOutput",
  },
  fragmentInput: {
    values: {
      SV_POSITION: POSITION, SV_ISFRONTFACE: { types: /^(?:bool|int|uint|min16uint)$/, last: 0 }, SV_PRIMITIVEID: COUNT, SV_SAMPLEINDEX: { ...LAYER, last: 0 }, SV_RENDERTARGETARRAYINDEX: LAYER,
      SV_VIEWPORTARRAYINDEX: LAYER, SV_CLIPDISTANCE: DISTANCES, SV_CULLDISTANCE: DISTANCES, SV_COVERAGE: ANY, SV_INNERCOVERAGE: ANY, SV_INSTANCEID: {},
    },
    others: true, text: "hlsl.fragmentInput",
  },
  fragmentOutput: {
    values: { SV_TARGET: { last: 7 }, SV_DEPTH: NUMBER, SV_DEPTHGREATEREQUAL: NUMBER, SV_DEPTHLESSEQUAL: NUMBER, SV_COVERAGE: COUNT, SV_STENCILREF: COUNT, COLOR: {}, DEPTH: NUMBER },
    others: false, text: "hlsl.fragmentOutput",
  },
};
// The types that were asked for: `int16_t` and such are left out.
const ASKED = new Set<ScalarBase>(["double", "float", "half", "min16float", "min10float", "int", "uint", "min16uint", "bool"]);

const isInput = (modifiers: readonly string[]) => !modifiers.includes("out") && !modifiers.includes("uniform");
const nameOf = ({ written, index }: Pick<Value, "written" | "index">) => `${written}${index}`;

function split(text: string): Pick<Value, "semantic" | "written" | "index"> {
  const [, written, index] = /^(.*?)(\d*)$/.exec(text)!;
  return { semantic: written.toUpperCase(), written, index: Number(index) };
}

/** How many registers a value is in. A matrix has one for each column, or for each row where it says so. */
function registersOf(type: Type, rowMajor: boolean): number {
  if (type.k === "array") return (type.size ?? 1) * registersOf(type.elem, rowMajor);
  return type.k === "matrix" ? (rowMajor ? Math.min(type.rows, type.cols) : type.cols) : 1;
}

export function semanticRules(unit: Unit, live: LiveCode, flow: DataFlow, at: LiveReport): (entry: Entry, frame: Frame) => void {
  const { tokens, bound: { structs, tokenTypes } } = unit;
  const positionInterpolated = interpolationRules(unit, flow, at);
  const fieldsOf = (type: Type): BoundSymbol[] => {
    const struct = type.k === "struct" ? structs.get(type.symbolId) : undefined;
    return struct ? ownFields(struct) : [];
  };

  /** The first field that has no semantic, neither its own nor one of the fields in it. */
  const withoutSemantic = (type: Type): BoundSymbol | null => {
    for (const field of fieldsOf(type)) {
      if (field.semantic) continue;
      if (field.type.k !== "struct") return field.type.k === "object" || field.type.k === "unknown" ? null : field;
      const inner = withoutSemantic(field.type);
      if (inner) return inner;
    }
    return null;
  };

  const missing = (entry: Entry, fn: FunctionDecl) => {
    const check = (token: number, type: Type | undefined, semantic: string | null, texts: { itself: Message; field: (field: BoundSymbol) => Message }) => {
      if (semantic || !type || ["void", "unknown", "object"].includes(type.k) || live.hasUnlikeFields(entry, type)) return;
      const name = tokenSpan(token);
      if (type.k !== "struct") at(entry, "HLSL_SEMANTIC", name, texts.itself);
      else {
        const field = structs.get(type.symbolId)?.partial ? null : withoutSemantic(type);
        if (field) at(entry, "HLSL_SEMANTIC", name, texts.field(field), field);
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

  /** Adds the values in one of the type. The semantic of a struct numbers its fields. */
  const collect = (type: Type | undefined, semantic: string | null | undefined, token: number, name: string, modifiers: readonly string[], values: Value[], { parameter, path, words }: Within, field?: BoundSymbol): void => {
    if (!type) return;
    const given = semantic ? split(semantic) : null;
    const within = { parameter, path, words: [...words, ...modifiers] };
    if (type.k !== "struct") {
      if (given && isNumeric(elementOf(type))) values.push({ ...given, token, name, type: elementOf(type), count: registersOf(type, modifiers.includes("row_major")), elements: type.k === "array" ? type.size ?? 1 : 1, field, modifiers, within });
      return;
    }
    let index = given?.index ?? 0;
    for (const inner of fieldsOf(type)) {
      // What the struct is in is shown where the struct is in another file.
      const near = tokens[inner.declToken].fileId === tokens[token].fileId ? inner.declToken : token;
      const before = values.length;
      collect(inner.type, given ? `${given.written}${index}` : inner.semantic, near, inner.name, inner.modifiers ?? [], values, { ...within, path: [...path, inner.name] }, inner);
      index += values.slice(before).reduce((sum, { count }) => sum + count, 0);
    }
  };

  const inStage = (entry: Entry, direction: Direction, values: readonly Value[]) => {
    const { values: accepted, others, text } = STAGE_VALUES[direction];
    for (const value of values) {
      const { semantic, written, index, elements, type, token, field } = value;
      const place = tokenSpan(token);
      const known = Object.hasOwn(accepted, semantic) ? accepted[semantic] : undefined;
      if (!known ? !others || semantic.startsWith("SV_") : index + elements - 1 > (known.last ?? Infinity)) {
        at(entry, "HLSL_SEMANTIC", place, message(text, { semantic: index ? nameOf(value) : written }), field);
      } else if (isNumeric(type) && (known?.types ? ASKED.has(type.base) && !known.types.test(type.key) : type.base === "double")) {
        at(entry, "HLSL_SEMANTIC", place, message("hlsl.semanticType", { semantic: written, type: typeToString(type) }), field);
      } else if (direction === "fragmentInput" && value.modifiers.includes("centroid") && isNumeric(type) && /^(?:int|uint)$/.test(type.base)) {
        at(entry, "HLSL_SEMANTIC", place, message("hlsl.centroidWhole", { name: value.name }), field);
      }
    }
  };

  // The compilers do not tell `half` from `float` where they compare what lies in one place.
  const layout = ({ type }: Value) => {
    const { rows, cols } = dims(type)!;
    return `${isNumeric(type) && /float|half/.test(type.base) ? "float" : isNumeric(type) ? type.base : ""}${rows}x${cols}`;
  };
  // One of the compilers takes a field that repeats another one of the struct as it is written, but for the values of the system.
  const isRepeated = ({ field: a, ...first }: Value, { field: b, ...second }: Value) =>
    a !== undefined && b !== undefined && !first.semantic.startsWith("SV_") && a.container === b.container && a.semantic === b.semantic && layout(first) === layout(second);
  const shared = (entry: Entry, values: readonly Value[], input: boolean) => values.forEach((later, i) => {
    const earlier = values.slice(0, i).find((other) => other.semantic === later.semantic && (input
      // One of the compilers takes an input twice in the same type.
      ? other.index === later.index && other.count === 1 && later.count === 1 && layout(other) !== layout(later)
      : other.index < later.index + later.count && later.index < other.index + other.count && !isRepeated(other, later)));
    if (earlier) at(entry, "HLSL_SEMANTIC", tokenSpan(later.token), message("hlsl.semanticTwice", { semantic: nameOf({ ...later, index: Math.max(earlier.index, later.index) }), name: later.name, other: earlier.name }), earlier.field);
  });

  /** Where a semantic is in a struct: the fields to go through. */
  const pathTo = (type: Type, wanted: RegExp): { path: string[]; type: Type } | null => {
    for (const field of fieldsOf(type)) {
      if (field.semantic) {
        if (wanted.test(field.semantic)) return { path: [field.name], type: field.type };
        continue;
      }
      const inner = pathTo(field.type, wanted);
      if (inner) return { path: [field.name, ...inner.path], type: inner.type };
    }
    return null;
  };

  /** Whether the variable that `fn` gives back has no value for all of the place. Any doubt answers no. */
  const isUnset = (expr: Expr | null, frame: Frame, path: readonly string[], size: number): boolean => {
    if (expr?.kind === "Call") {
      const callee = frame.calls.get(expr);
      return callee !== undefined && returnsUnset(callee, path, size);
    }
    const symbol = expr?.kind === "Ident" ? live.symbolOf(expr) : undefined;
    return symbol?.kind === "variable" && symbol.container !== null && !symbol.modifiers?.includes("static") && leavesUnset(symbol, frame, path, size);
  };
  const leavesUnset = (symbol: BoundSymbol, { fn }: Frame, path: readonly string[], size: number): boolean => {
    if (symbol.init) return false;
    const written = flow.writtenParts(symbol, fn, path);
    return written !== null && written.size < size;
  };
  const returnsUnset = (frame: Frame, path: readonly string[], size: number): boolean => {
    const returns: Array<Extract<Stmt, { kind: "Return" }>> = [];
    eachStatement(frame.fn.body, (stmt) => { if (stmt.kind === "Return") returns.push(stmt); });
    return returns.length > 0 && returns.every(({ value }) => isUnset(value, frame, path, size));
  };
  const unset = (entry: Entry, frame: Frame) => {
    const { fn } = frame;
    const wanted = entry.stage === "vertex" ? /^SV_Position0?$/i : /^SV_Depth0?$/i;
    const report = (type: Type | undefined, token: number, isLeft: (path: readonly string[], size: number) => boolean) => {
      const found = type && !live.hasUnlikeFields(entry, type) ? pathTo(type, wanted) : null;
      const shape = found && (found.type.k === "vector" || found.type.k === "scalar") ? dims(found.type) : null;
      if (found && shape && isLeft(found.path, shape.cols)) {
        at(entry, "HLSL_SEMANTIC", tokenSpan(token), message("hlsl.outputUnset", { entry: entry.symbol.name, semantic: entry.stage === "vertex" ? "SV_Position" : "SV_Depth", name: found.path.join(".") }));
      }
    };
    report(tokenTypes.get(fn.nameToken), fn.nameToken, (path, size) => returnsUnset(frame, path, size));
    for (const param of fn.params) {
      const symbol = param.modifiers.includes("out") ? live.declared(param) : undefined;
      if (symbol) report(symbol.type, symbol.declToken, (path, size) => leavesUnset(symbol, frame, path, size));
    }
  };

  return (entry, frame) => {
    const { fn } = frame;
    if (/^(?:vertex|fragment|kernel)$/.test(entry.stage)) missing(entry, fn);
    if (entry.stage !== "vertex" && entry.stage !== "fragment") return;
    const inputs: Value[] = [];
    const outputs: Value[] = [];
    const result = tokenTypes.get(fn.nameToken);
    if (!live.hasUnlikeFields(entry, result)) collect(result, fn.semantic, fn.nameToken, fn.name, fn.modifiers, outputs, { path: [], words: [] });
    for (const param of fn.params) {
      const { name, nameToken, semantic, modifiers } = param;
      if (name === null || nameToken === null) continue;
      const type = tokenTypes.get(nameToken);
      if (live.hasUnlikeFields(entry, type)) continue;
      const within = { parameter: live.declared(param), path: [], words: [] };
      if (isInput(modifiers)) collect(type, semantic, nameToken, name, modifiers, inputs, within);
      if (isOutput(param)) collect(type, semantic, nameToken, name, modifiers, outputs, within);
    }
    inStage(entry, `${entry.stage}Input`, inputs);
    inStage(entry, `${entry.stage}Output`, outputs);
    shared(entry, inputs, true);
    shared(entry, outputs, false);
    unset(entry, frame);
    if (entry.stage === "fragment") positionInterpolated(entry, frame, inputs, outputs);
  };
}
