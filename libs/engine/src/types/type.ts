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
/** Four numbers in one of 32 bits, which have no vectors of their own. */
const PACKED_NAMES = /^u?int8_t4_packed$/;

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

const SCALAR_NAMES = /^(bool|int|uint|dword|half|float|double|min16float|min10float|min16int|min12int|min16uint|int16_t|uint16_t|int32_t|uint32_t|int64_t|uint64_t|float16_t|float32_t|float64_t)(?:([1-4])(?:x([1-4]))?)?$/;

export function normalizeBase(name: string): ScalarBase {
  return (BASE_ALIASES[name] ?? name) as ScalarBase;
}

// Builtin numeric type names: float, half3, float4x4, uint2 ...
export function parseNumericTypeName(name: string): Type | null {
  if (PACKED_NAMES.test(name)) return T.scalar("uint");
  const m = SCALAR_NAMES.exec(name);
  if (!m) return null;
  const base = normalizeBase(m[1]);
  if (m[3]) return T.matrix(base, Number(m[2]), Number(m[3]));
  if (m[2]) return T.vector(base, Number(m[2]));
  return T.scalar(base);
}
export const isNumericTypeName = (name: string): boolean => parseNumericTypeName(name) !== null;

// How precise each float is, from the least on.
const FLOAT_RANK: Partial<Record<ScalarBase, number>> = { min10float: 0, min16float: 1, half: 2, float16_t: 2, float: 3, double: 4, float64_t: 4 };
export const floatRank = (base: ScalarBase): number | undefined => FLOAT_RANK[base];
export const isFloatBase = (base: ScalarBase): boolean => FLOAT_RANK[base] !== undefined;
/** Whether a value of it takes two numbers of 32 bits. */
export const isWide = (base: ScalarBase): boolean => base === "double" || base.endsWith("64_t");

/** Whether every part of the type is known, so that another key is another type. */
export function isKnown(t: Type): boolean {
  return t.k === "array" ? t.size !== null && isKnown(t.elem) : t.k === "object" ? t.args.every(isKnown) : t.k !== "unknown";
}

/** What an array holds, in all its dimensions; another type is its own. */
export function elementOf(type: Type): Type;
export function elementOf(type: Type | undefined): Type | undefined;
export function elementOf(type: Type | undefined): Type | undefined {
  return type?.k === "array" ? elementOf(type.elem) : type;
}

/** What a texture or a buffer holds: `Texture2D t;` has float4. */
export const heldBy = (object: Extract<Type, { k: "object" }>): Type => object.args[0] ?? T.vector("float", 4);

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
