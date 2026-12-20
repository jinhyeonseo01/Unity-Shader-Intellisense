// HLSL type model. Types are plain objects with a canonical `key`; `intern`
// returns one shared instance per key, so equality is identity.

export type ScalarBase =
  | "bool" | "int" | "uint" | "half" | "float" | "double"
  | "min16float" | "min10float" | "min16int" | "min12int" | "min16uint"
  | "int16_t" | "uint16_t" | "int64_t" | "uint64_t" | "float16_t" | "float64_t";

export type Type =
  | { k: "scalar"; key: string; base: ScalarBase }
  | { k: "vector"; key: string; base: ScalarBase; n: number }
  | { k: "matrix"; key: string; base: ScalarBase; rows: number; cols: number }
  | { k: "struct"; key: string; name: string; symbolId: string }
  | { k: "object"; key: string; name: string; args: Type[]; valueArg?: string }
  | { k: "array"; key: string; elem: Type; size: number | null }
  | { k: "void"; key: string }
  | { k: "string"; key: string }
  | { k: "unknown"; key: string };

const table = new Map<string, Type>();
function intern<T extends Type>(t: T): T {
  const found = table.get(t.key);
  if (found) return found as T;
  table.set(t.key, t);
  return t;
}

const BASE_ALIASES: Record<string, ScalarBase> = { dword: "uint", int32_t: "int", uint32_t: "uint", float32_t: "float" };

export const T = {
  scalar: (base: ScalarBase) => intern({ k: "scalar", key: base, base }),
  vector: (base: ScalarBase, n: number) => (n === 1 ? T.scalar(base) : intern({ k: "vector", key: `${base}${n}`, base, n })),
  matrix: (base: ScalarBase, rows: number, cols: number) => intern({ k: "matrix", key: `${base}${rows}x${cols}`, base, rows, cols }),
  struct: (name: string, symbolId: string) => intern({ k: "struct", key: `struct ${symbolId}`, name, symbolId }),
  object: (name: string, args: Type[] = [], valueArg?: string) => {
    const parameters = valueArg ?? args.map((arg) => arg.key).join(",");
    return intern({ k: "object", key: parameters ? name + "<" + parameters + ">" : name, name, args, valueArg });
  },
  array: (elem: Type, size: number | null) => intern({ k: "array", key: `${elem.key}[${size ?? ""}]`, elem, size }),
  void: intern({ k: "void", key: "void" }),
  string: intern({ k: "string", key: "string" }),
  unknown: intern({ k: "unknown", key: "?" }),
};

const SCALAR_NAMES = /^(bool|int|uint|dword|half|float|double|min16float|min10float|min16int|min12int|min16uint|int16_t|uint16_t|int32_t|uint32_t|int64_t|uint64_t|float16_t|float32_t|float64_t)([1-4])?(?:x([1-4]))?$/;

export function normalizeBase(name: string): ScalarBase {
  return (BASE_ALIASES[name] ?? name) as ScalarBase;
}

// Builtin numeric type names: float, half3, float4x4, uint2 ...
export function parseNumericTypeName(name: string): Type | null {
  const m = SCALAR_NAMES.exec(name);
  if (!m) return null;
  const base = normalizeBase(m[1]);
  if (m[3]) return T.matrix(base, Number(m[2]), Number(m[3]));
  if (m[2]) return T.vector(base, Number(m[2]));
  return T.scalar(base);
}

export const OBJECT_TYPE_RE = /^((RW|RasterizerOrdered)?(Texture(1D|2D|3D|Cube)(Array)?|Texture2DMS(Array)?|Buffer|StructuredBuffer|ByteAddressBuffer)|AppendStructuredBuffer|ConsumeStructuredBuffer|SamplerState|SamplerComparisonState|sampler|sampler1D|sampler2D|sampler3D|samplerCUBE|texture|Texture|ConstantBuffer|RaytracingAccelerationStructure|FeedbackTexture2D(Array)?)$/;

export const DXR_TYPES = ["RaytracingAccelerationStructure", "RayQuery", "RayDesc", "BuiltInTriangleIntersectionAttributes"];

export function isNumeric(t: Type): t is Extract<Type, { k: "scalar" | "vector" | "matrix" }> {
  return t.k === "scalar" || t.k === "vector" || t.k === "matrix";
}

export function baseOf(t: Type): ScalarBase | null {
  return isNumeric(t) ? t.base : null;
}

export function dims(t: Type): { rows: number; cols: number } | null {
  if (t.k === "scalar") return { rows: 1, cols: 1 };
  if (t.k === "vector") return { rows: 1, cols: t.n };
  if (t.k === "matrix") return { rows: t.rows, cols: t.cols };
  return null;
}

export function withBase(t: Type, base: ScalarBase): Type {
  if (t.k === "scalar") return T.scalar(base);
  if (t.k === "vector") return T.vector(base, t.n);
  if (t.k === "matrix") return T.matrix(base, t.rows, t.cols);
  return t;
}

export function typeToString(t: Type): string {
  if (t.k === "object" && t.valueArg !== undefined) return t.key;
  if (t.k === "struct") return t.name;
  if (t.k === "array") return `${typeToString(t.elem)}[${t.size ?? ""}]`;
  if (t.k === "object") return t.args.length ? `${t.name}<${t.args.map(typeToString).join(", ")}>` : t.name;
  return t.key === "?" ? "unknown" : t.key;
}

// ---- conversions (lower is better; Infinity = not convertible) ----
const FLOAT_RANK: Partial<Record<ScalarBase, number>> = { min10float: 0, min16float: 1, half: 2, float16_t: 2, float: 3, double: 4, float64_t: 4 };
const INT_BASES = new Set<ScalarBase>(["int", "uint", "min16int", "min12int", "min16uint", "int16_t", "uint16_t", "int64_t", "uint64_t"]);

function baseCost(from: ScalarBase, to: ScalarBase): number {
  if (from === to) return 0;
  const f = FLOAT_RANK[from];
  const g = FLOAT_RANK[to];
  if (f !== undefined && g !== undefined) return g > f ? 1 : 2; // promotion vs. narrowing
  if (INT_BASES.has(from) && INT_BASES.has(to)) return 2;
  return 2; // int <-> float, bool <-> numeric
}

export const CONVERSION = { exact: 0, promotion: 1, conversion: 2, splat: 3, truncation: 4, none: Infinity };

export function conversionCost(from: Type, to: Type): number {
  if (from === to) return CONVERSION.exact;
  if (from.k === "unknown" || to.k === "unknown") return CONVERSION.conversion;
  if (isNumeric(from) && isNumeric(to)) {
    const a = dims(from)!;
    const b = dims(to)!;
    const bc = baseCost(from.base, to.base);
    if (a.rows === b.rows && a.cols === b.cols) return bc === 0 ? CONVERSION.exact : bc === 1 ? CONVERSION.promotion : CONVERSION.conversion;
    if (from.k === "scalar") return CONVERSION.splat + bc * 0.1;
    // vector <-> 1xN / Nx1 matrix equivalence and implicit truncation
    if (a.rows * a.cols === b.rows * b.cols && (from.k === "vector" || to.k === "vector")) return CONVERSION.conversion;
    if (a.rows >= b.rows && a.cols >= b.cols) return CONVERSION.truncation + bc * 0.1;
    return CONVERSION.none;
  }
  if (from.k === "struct" && to.k === "struct") return from.symbolId === to.symbolId || from.name === to.name ? CONVERSION.exact : CONVERSION.none;
  if (from.k === "object" && to.k === "object") return from.name === to.name ? CONVERSION.exact : CONVERSION.none;
  if (from.k === "array" && to.k === "array") return conversionCost(from.elem, to.elem);
  return CONVERSION.none;
}

// Common type for componentwise operators: widest float base, largest shape.
export function commonType(a: Type, b: Type): Type {
  if (!isNumeric(a)) return isNumeric(b) ? b : a;
  if (!isNumeric(b)) return a;
  const base = pickBase(a.base, b.base);
  const da = dims(a)!;
  const db = dims(b)!;
  if (a.k === "scalar") return withBase(b, base);
  if (b.k === "scalar") return withBase(a, base);
  // HLSL truncates to the smaller shape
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
