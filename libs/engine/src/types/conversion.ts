// Which values HLSL converts to which types, and how good a match that is.
// Measured with Unity's two compilers (tests/hlsl-rules.unity.json, `tables`):
// a rule says no only where both do, and an unknown type always converts.

import { dims, isNumeric, T, withBase, type ScalarBase, type Type } from "./type";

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

const FLOAT_RANK: Partial<Record<ScalarBase, number>> = { min10float: 0, min16float: 1, half: 2, float16_t: 2, float: 3, double: 4, float64_t: 4 };

function baseCost(from: ScalarBase, to: ScalarBase): number {
  if (from === to) return 0;
  const f = FLOAT_RANK[from];
  const g = FLOAT_RANK[to];
  return f !== undefined && g !== undefined && g > f ? 1 : 2; // promotion, else narrowing or another kind of number
}

// ---- how good a match (lower is better; Infinity = not convertible) ----
const CONVERSION = { exact: 0, promotion: 1, conversion: 2, splat: 3, truncation: 4, none: Infinity };

/** What an argument costs where a parameter of type `to` is, or a value where a `to` is assigned. */
export function conversionCost(from: Type, to: Type, structs: Structs = NO_STRUCTS): number {
  if (from === to) return CONVERSION.exact;
  if (from.k === "unknown" || to.k === "unknown") return CONVERSION.conversion;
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

type Numeric = Extract<Type, { k: "scalar" | "vector" | "matrix" }>;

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

const elementOf = (object: Extract<Type, { k: "object" }>) => object.args[0] ?? T.vector("float", 4);

function sameObject(from: Extract<Type, { k: "object" }>, to: Extract<Type, { k: "object" }>): boolean {
  // `sampler` is any sampler state.
  if (from.name !== to.name) return [from, to].some(({ name }) => name === "sampler") && [from, to].every(({ name }) => /^sampler/i.test(name));
  const [a, b] = [elementOf(from), elementOf(to)];
  return a === b || a.k === "unknown" || b.k === "unknown" || (a.k === "struct" && b.k === "struct" && a.name === b.name);
}

// ---- structs and arrays: what their parts are, one after another ----
type Layout = Array<{ part: string; count: number }>;

const isAggregate = (type: Type) => type.k === "struct" || type.k === "array";

/** The parts of a value in order, neighbors of one kind counted together. Null: not all are known. */
export function layoutOf(type: Type, structs: Structs): Layout | null {
  if (isNumeric(type)) {
    const { rows, cols } = dims(type)!;
    return [{ part: FLOAT_RANK[type.base] === undefined ? type.base : "float", count: rows * cols }];
  }
  if (type.k === "object") return [{ part: type.key, count: 1 }];
  if (type.k === "struct") {
    const struct = structs.get(type.symbolId);
    if (!struct || struct.partial) return null;
    return joined([...struct.fields.values()].filter(({ modifiers }) => !modifiers?.includes("static")).map((field) => layoutOf(field.type, structs)));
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

const sameLayout = (a: Layout, b: Layout) => a.length === b.length && a.every(({ part, count }, i) => part === b[i].part && count === b[i].count);

// ---- operators ----

/** The type both operands of a componentwise operator become: the widest float base, the smaller shape. */
export function commonType(a: Type, b: Type): Type {
  if (!isNumeric(a)) return isNumeric(b) ? b : a;
  if (!isNumeric(b)) return a;
  const base = pickBase(a.base, b.base);
  const da = dims(a)!;
  const db = dims(b)!;
  if (a.k === "scalar") return withBase(b, base);
  if (b.k === "scalar") return withBase(a, base);
  if (a.k === "vector" && b.k === "vector") return T.vector(base, Math.min(a.n, b.n));
  return T.matrix(base, Math.min(da.rows, db.rows), Math.min(da.cols, db.cols));
}

function pickBase(a: ScalarBase, b: ScalarBase): ScalarBase {
  if (a === b) return a;
  const fa = FLOAT_RANK[a];
  const fb = FLOAT_RANK[b];
  if (fa !== undefined && fb !== undefined) return fa >= fb ? a : b;
  if (fa !== undefined) return a;
  if (fb !== undefined) return b;
  if (a === "uint" || b === "uint") return "uint";
  return a === "bool" ? b : a;
}
