// Which values HLSL converts to which types, and how good a match that is.
// Measured with Unity's two compilers (tests/hlsl-rules.unity.json, `tables`):
// a rule says no only where both do, and an unknown type always converts.

import { objectTraits, type ObjectFamily } from "./objects";
import { dims, floatRank, heldBy, isFloatBase, isNumeric, T, withBase, type ScalarBase, type Type } from "./type";

/** The structs of a unit by symbol id: a struct's type is only its name and its symbol. */
export type Structs = ReadonlyMap<string, StructShape>;
export type StructShape = {
  /** With the inherited ones, which come first. */
  fields: ReadonlyMap<string, { type: Type; modifiers?: readonly string[] }>;
  /** The structs it derives from, directly or not. */
  bases: readonly string[];
  /** Whether a base or the body was not found, so that fields can be missing here. */
  partial: boolean;
};
const NO_STRUCTS: Structs = new Map();

/** The fields that each object of the struct has. A `static` one is a variable of its own. */
export const ownFields = <Field extends { modifiers?: readonly string[] }>({ fields }: { fields: ReadonlyMap<string, Field> }): Field[] =>
  [...fields.values()].filter(({ modifiers }) => !modifiers?.includes("static"));

type Numeric = Extract<Type, { k: "scalar" | "vector" | "matrix" }>;
type ObjectType = Extract<Type, { k: "object" }>;

function baseCost(from: ScalarBase, to: ScalarBase): number {
  if (from === to) return 0;
  const f = floatRank(from);
  const g = floatRank(to);
  return f !== undefined && g !== undefined && g > f ? 1 : 2; // promotion, else narrowing or another kind of number
}

// ---- how good a match (lower is better; Infinity = not convertible) ----
const CONVERSION = { exact: 0, promotion: 1, conversion: 2, splat: 3, truncation: 4, none: Infinity };

// Objects whose parts are not described here: `RayDesc` is a struct, `ConstantBuffer<S>` gives an `S`,
// and `texture` stands for a texture of any kind.
const OPAQUE: ReadonlySet<ObjectFamily | undefined> = new Set<ObjectFamily | undefined>(["rayTracing", "constants", "untyped"]);
const isOpaque = (type: Type) => type.k === "unknown" || (type.k === "object" && OPAQUE.has(objectTraits(type.name)?.family));

/** What an argument costs where a parameter of type `to` is, or a value where a `to` is assigned. */
export function conversionCost(from: Type, to: Type, structs: Structs = NO_STRUCTS): number {
  if (from === to) return CONVERSION.exact;
  if (isOpaque(from) || isOpaque(to)) return CONVERSION.conversion;
  if (isNumeric(from) && isNumeric(to)) {
    const cost = baseCost(from.base, to.base);
    const a = dims(from)!;
    const b = dims(to)!;
    if (a.rows === b.rows && a.cols === b.cols) return cost;
    if (from.k === "scalar") return CONVERSION.splat + cost * 0.1;
    const kept = shapeKept(from, to);
    return kept === null ? CONVERSION.none : kept ? CONVERSION.conversion : CONVERSION.truncation + cost * 0.1;
  }
  if (from.k === "object" && to.k === "object") return sameObject(from, to) ? CONVERSION.exact : CONVERSION.none;
  if (from.k === "struct" && to.k === "struct" && (from.name === to.name || structs.get(from.symbolId)?.bases.includes(to.symbolId))) return CONVERSION.exact;
  if (isAggregate(from) && isAggregate(to)) {
    const [a, b] = [layoutOf(from, structs), layoutOf(to, structs)];
    return !a || !b || sameLayout(a, b) ? CONVERSION.conversion : CONVERSION.none;
  }
  return CONVERSION.none;
}

/** Whether a variable of type `arg` can receive what an `out` or `inout` parameter of type `param` gives. */
export function takesOutput(param: Type, arg: Type): boolean {
  if (!isNumeric(param) || !isNumeric(arg) || arg.k === "scalar") return true;
  // One compiler gives a scalar of another kind to a whole vector.
  if (param.k === "scalar") return param.base !== arg.base;
  return withBase(param, arg.base) === arg || shapeKept(param, arg) === true;
}

/** The components of a vector, or of a matrix with one row or one column. */
function lengthOf(type: Numeric): number | null {
  const { rows, cols } = dims(type)!;
  return rows === 1 || cols === 1 ? rows * cols : null;
}

/** Whether a value that is not a scalar keeps all its components as `to`. Null: it does not convert. */
function shapeKept(from: Numeric, to: Numeric): boolean | null {
  if (to.k === "scalar") return false;
  const a = dims(from)!;
  const b = dims(to)!;
  if (from.k === "matrix" && to.k === "matrix") return a.rows >= b.rows && a.cols >= b.cols ? false : null;
  const [length, wanted] = [lengthOf(from), lengthOf(to)];
  // float4 and float2x2
  if (length === null || wanted === null) return a.rows * a.cols === b.rows * b.cols ? true : null;
  return length === wanted ? true : length > wanted ? false : null;
}

function sameObject(from: ObjectType, to: ObjectType): boolean {
  if (from.name !== to.name) {
    // `sampler` is any sampler state, and one compiler takes a sampler state for `sampler2D`.
    return [from, to].every(({ name }) => objectTraits(name)?.family === "sampler")
      && (from.name === "sampler" || to.name === "sampler" || (from.name === "SamplerState" && to.name !== "SamplerComparisonState"));
  }
  const [a, b] = [heldBy(from), heldBy(to)];
  return a === b || isOpaque(a) || isOpaque(b) || (a.k === "struct" && b.k === "struct" && a.name === b.name);
}

/** Whether `(to)value` compiles. */
export function castable(from: Type, to: Type, structs: Structs): boolean {
  if (conversionCost(from, to, structs) !== CONVERSION.none) return true;
  if (from.k === "scalar" && to.k !== "object") return true;
  const [given, wanted] = [componentCount(from, structs), componentCount(to, structs)];
  const parts = (type: Type) => isNumeric(type) || isAggregate(type);
  if (!parts(from) || !parts(to) || (isNumeric(from) && isNumeric(to))) return false;
  // One compiler makes no struct or array of a matrix.
  return given === null || wanted === null || given >= wanted;
}

// ---- structs and arrays: what their parts are, one after another ----
type Layout = Array<{ part: string; count: number }>;

const isAggregate = (type: Type) => type.k === "struct" || type.k === "array";
// Precisions count as one kind: how precise a `half` is depends on the platform.
const partOf = (type: Numeric) => (isFloatBase(type.base) ? "float" : type.base);

/** The parts of a value in order, neighbors of one kind counted together. Null: not all are known. */
export function layoutOf(type: Type, structs: Structs): Layout | null {
  if (isNumeric(type)) {
    const { rows, cols } = dims(type)!;
    return [{ part: partOf(type), count: rows * cols }];
  }
  if (type.k === "object") return isOpaque(type) ? null : [{ part: type.key, count: 1 }];
  if (type.k === "struct") {
    const struct = structs.get(type.symbolId);
    if (!struct || struct.partial) return null;
    return joined(ownFields(struct).map((field) => layoutOf(field.type, structs)));
  }
  if (type.k !== "array" || type.size === null) return null;
  const element = layoutOf(type.elem, structs);
  return element?.length === 1 ? [{ part: element[0].part, count: element[0].count * type.size }] : joined(Array(type.size).fill(element));
}

function joined(parts: Array<Layout | null>): Layout | null {
  const out: Layout = [];
  for (const layout of parts) {
    if (!layout) return null;
    for (const { part, count } of layout) {
      const last = out[out.length - 1];
      if (last?.part === part) last.count += count;
      else out.push({ part, count });
    }
  }
  return out;
}

/** The numbers a value is made of. Null: not only of numbers, or not known. */
export function componentCount(type: Type, structs: Structs): number | null {
  if (type.k === "object") return null;
  const layout = layoutOf(type, structs);
  return layout && layout.every(({ part }) => PARTS.has(part)) ? layout.reduce((sum, { count }) => sum + count, 0) : null;
}
const PARTS: ReadonlySet<string> = new Set<ScalarBase>(["bool", "int", "uint", "float", "min16int", "min12int", "min16uint", "int16_t", "uint16_t", "int64_t", "uint64_t"]);

const sameLayout = (a: Layout, b: Layout) => a.length === b.length && a.every(({ part, count }, i) => part === b[i].part && count === b[i].count);

// ---- operators ----

/** The type both operands of a componentwise operator become: the widest float base, the smaller shape. Unknown where they have none in common. */
export function commonType(a: Type, b: Type): Type {
  if (!isNumeric(a) || !isNumeric(b)) return T.unknown;
  const base = pickBase(a.base, b.base);
  if (a.k === "scalar") return withBase(b, base);
  if (b.k === "scalar") return withBase(a, base);
  const [first, second] = [dims(a)!, dims(b)!];
  if (a.k === "matrix" && b.k === "matrix") {
    const [rows, cols] = [Math.min(first.rows, second.rows), Math.min(first.cols, second.cols)];
    const contained = [first, second].some((shape) => shape.rows === rows && shape.cols === cols);
    return contained ? T.matrix(base, rows, cols) : T.unknown;
  }
  const [length, other] = [lengthOf(a), lengthOf(b)];
  if (length !== null && other !== null) return T.vector(base, Math.min(length, other));
  // float4 and float2x2
  return first.rows * first.cols === second.rows * second.cols ? T.vector(base, 4) : T.unknown;
}

const isWhole = (type: Type) => isNumeric(type) && !isFloatBase(type.base);
const NEEDS_WHOLE = new Set(["&", "|", "^", "<<", ">>", "~"]);

/** Whether `operator` takes a value of this type. */
export function takesOperand(operator: string, type: Type): boolean {
  return isOpaque(type) || (NEEDS_WHOLE.has(operator) ? isWhole(type) : isNumeric(type));
}

/** Whether `left operator right` compiles. */
export function takesOperands(operator: string, left: Type, right: Type): boolean {
  if (isOpaque(left) || isOpaque(right)) return true;
  // One compiler compares objects.
  if (left.k === "object" && left === right && (operator === "==" || operator === "!=")) return true;
  return takesOperand(operator, left) && takesOperand(operator, right) && commonType(left, right) !== T.unknown;
}

/** Whether `condition ? left : right` compiles. */
export function takesBranches(condition: Type, left: Type, right: Type): boolean {
  if ([condition, left, right].some(isOpaque)) return true;
  if (!isNumeric(condition)) return false;
  if (left.k === "object" && left === right) return condition.k === "scalar";
  const common = commonType(left, right);
  return common !== T.unknown && (condition.k === "scalar" || common.k === "scalar" || withBase(condition, "float") === withBase(common, "float"));
}

function pickBase(a: ScalarBase, b: ScalarBase): ScalarBase {
  if (a === b) return a;
  const fa = floatRank(a);
  const fb = floatRank(b);
  if (fa !== undefined && fb !== undefined) return fa >= fb ? a : b;
  if (fa !== undefined) return a;
  if (fb !== undefined) return b;
  if (a === "uint" || b === "uint") return "uint";
  return a === "bool" ? b : a;
}
