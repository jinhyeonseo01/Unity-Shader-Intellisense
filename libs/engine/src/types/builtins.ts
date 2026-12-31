// Builtin HLSL intrinsics, object methods and swizzles, expressed as
// return-type rules over argument types (data, not heuristics).

import { commonType } from "./conversion";
import { intrinsicHeads } from "./builtin-signatures";
import { dxrIntrinsics, rayQueryMethods } from "./dxr";
import { indexComponents, objectTraits } from "./objects";
import { T, baseOf, heldBy, isFloatBase, isNumeric, parseNumericTypeName, withBase, type ScalarBase, type Type } from "./type";

type Rule = (args: Type[]) => Type;

const first: Rule = (a) => a[0] ?? T.unknown;
const common: Rule = (a) => a.reduce((acc, t) => commonType(acc, t), a[0] ?? T.unknown);
// These work on floating-point values: a whole number becomes a float first.
const floating = (rule: Rule): Rule => (a) => {
  const type = rule(a);
  return isNumeric(type) && /^(?:bool|int|uint)$/.test(type.base) ? withBase(type, "float") : type;
};
/** The shape of the first argument, of another base. */
const shapeOf = (base: ScalarBase): Rule => (a) => (a[0] && isNumeric(a[0]) ? withBase(a[0], base) : T.scalar(base));
// Bits are of whole numbers: a float becomes an int first.
const whole = (rule: Rule): Rule => (a) => {
  const type = rule(a);
  return isNumeric(type) && (type.base === "bool" || isFloatBase(type.base)) ? withBase(type, "int") : type;
};
const scalarOfCommon: Rule = (a) => { const b = baseOf(common(a)); return b ? T.scalar(b) : T.scalar("float"); };

function mulRule(a: Type[]): Type {
  const [x, y] = a;
  if (!x || !y || !isNumeric(x) || !isNumeric(y)) return T.unknown;
  const base = baseOf(commonType(T.scalar(x.base), T.scalar(y.base)))!;
  if (x.k === "scalar") return withBase(y, base);
  if (y.k === "scalar") return withBase(x, base);
  if (x.k === "vector" && y.k === "vector") return T.scalar(base);
  if (x.k === "vector" && y.k === "matrix") return T.vector(base, y.cols);
  if (x.k === "matrix" && y.k === "vector") return T.vector(base, x.rows);
  if (x.k === "matrix" && y.k === "matrix") return T.matrix(base, x.rows, y.cols);
  return T.unknown;
}

/** The functions whose result follows from the arguments. Of the others the signature names it. */
const RULES = new Map<string, Rule>();
const define = (names: string, rule: Rule) => { for (const n of names.split(/\s+/).filter(Boolean)) RULES.set(n, rule); };

define("modf frexp", floating(first));
define("abs reversebits NonUniformResourceIndex", first);
define("saturate sin cos tan asin acos atan sinh cosh tanh exp exp2 log log2 log10 sqrt rsqrt rcp frac floor ceil round trunc normalize ddx ddy ddx_coarse ddy_coarse ddx_fine ddy_fine fwidth radians degrees", floating(first));
define("min max clamp mad", common);
define("pow step atan2 fmod ldexp lerp smoothstep fma reflect refract faceforward", floating(common));
define("dot", scalarOfCommon);
define("length distance determinant", floating(scalarOfCommon));
define("cross", (a) => withBase(T.vector("float", 3), baseOf(common(a)) ?? "float"));
define("mul", mulRule);
define("isnan isinf isfinite isnormal WaveActiveAllEqual", shapeOf("bool"));
define("and or", (a) => shapeOf("bool")([common(a)]));
define("countbits firstbithigh firstbitlow f32tof16 asuint", shapeOf("uint"));
define("asfloat f16tof32", shapeOf("float"));
define("asint sign", shapeOf("int"));
define("asfloat16", shapeOf("float16_t"));
define("asint16", shapeOf("int16_t"));
define("asuint16", shapeOf("uint16_t"));
define("transpose", (a) => (a[0]?.k === "matrix" ? T.matrix(a[0].base, a[0].cols, a[0].rows) : first(a)));
define("select", (a) => common(a.slice(1)));
define("WaveActiveSum WaveActiveProduct WaveActiveMin WaveActiveMax WaveActiveBitAnd WaveActiveBitOr WaveActiveBitXor WaveReadLaneAt WaveReadLaneFirst WavePrefixSum WavePrefixProduct QuadReadAcrossX QuadReadAcrossY QuadReadAcrossDiagonal QuadReadLaneAt WaveMultiPrefixSum WaveMultiPrefixProduct GetAttributeAtVertex", first);
define("WaveMultiPrefixBitAnd WaveMultiPrefixBitOr WaveMultiPrefixBitXor", whole(first));
define("asdouble", shapeOf("double"));
define("EvaluateAttributeAtSample EvaluateAttributeCentroid EvaluateAttributeSnapped", first);
define("AddUint64", (a) => shapeOf("uint")([common(a)]));

/** What the signatures name before the function. `T` and such are no type by themselves, and have a rule. */
const NAMED = new Map(intrinsicHeads().map(([name, head]): [string, Type] => {
  const [result] = head.split(" ");
  return [name, result === "void" ? T.void : parseNumericTypeName(result) ?? T.unknown];
}));

export function intrinsicReturnType(name: string, args: Type[], rayTracing = false): Type | null {
  return RULES.get(name)?.(args) ?? NAMED.get(name) ?? (rayTracing ? dxrIntrinsics.get(name)?.result ?? null : null);
}

// ---- object methods ----
export function methodReturnType(object: Type, method: string): Type | null {
  if (object.k !== "object") return null;
  if (object.name === "RayQuery") return rayQueryMethods.get(method)?.result ?? null;
  const family = objectTraits(object.name)?.family;
  const elem = heldBy(object);
  if (family === "texture" || family === "feedback" || family === "untyped") {
    switch (method) {
      case "Sample": case "SampleLevel": case "SampleBias": case "SampleGrad": case "Load": case "mips": case "sample":
        return elem;
      case "SampleCmp": case "SampleCmpLevelZero": case "SampleCmpLevel": case "SampleCmpBias": case "SampleCmpGrad": case "CalculateLevelOfDetail": case "CalculateLevelOfDetailUnclamped":
        return T.scalar("float");
      case "Gather": case "GatherRed": case "GatherGreen": case "GatherBlue": case "GatherAlpha":
        return T.vector(baseOf(elem) ?? "float", 4);
      case "GatherCmp": case "GatherCmpRed": case "GatherCmpGreen": case "GatherCmpBlue": case "GatherCmpAlpha":
        return T.vector("float", 4);
      case "GetDimensions": case "GetSamplePosition":
        return method === "GetDimensions" ? T.void : T.vector("float", 2);
    }
  }
  if (family === "buffer" || family === "structured" || family === "bytes") {
    if (/^Interlocked/.test(method)) return T.void;
    switch (method) {
      case "Load": case "Consume": return family === "bytes" ? T.scalar("uint") : elem;
      case "Load2": return T.vector("uint", 2);
      case "Load3": return T.vector("uint", 3);
      case "Load4": return T.vector("uint", 4);
      case "Store": case "Store2": case "Store3": case "Store4": case "Append": case "GetDimensions":
        return T.void;
      case "IncrementCounter": case "DecrementCounter": return T.scalar("uint");
    }
  }
  return null;
}

// `obj[i]` on objects (textures, buffers).
export function objectIndexType(object: Type): Type | null {
  const traits = object.k === "object" ? objectTraits(object.name) : undefined;
  return object.k === "object" && traits && indexComponents(traits) ? heldBy(object) : null;
}

// ---- swizzles ----
const SWIZZLE_XYZW = /^[xyzw]{1,4}$/;
const SWIZZLE_RGBA = /^[rgba]{1,4}$/;
const MATRIX_SWIZZLE = /^(?:(?:_m[0-3][0-3]){1,4}|(?:_[1-4][1-4]){1,4})$/;
// Letters or places that no type has together, or this one does not.
const LIKE_SWIZZLE = /^[xyzwrgba]{1,4}$/;
const LIKE_MATRIX_SWIZZLE = /^(?:_m?[0-9][0-9])+$/;

/** Which component `x`, `r` and such name. */
export const componentIndex = (letter: string): number => "xyzwrgba".indexOf(letter) % 4;

/** Whether the member is written as a swizzle, be it one of this type or not. */
export const isLikeSwizzle = (object: Type, member: string): boolean =>
  object.k === "matrix" ? LIKE_MATRIX_SWIZZLE.test(member) : isNumeric(object) && LIKE_SWIZZLE.test(member);

export function swizzleType(base: Type, member: string): Type | null {
  if (base.k === "scalar" || base.k === "vector") {
    if (!SWIZZLE_XYZW.test(member) && !SWIZZLE_RGBA.test(member)) return null;
    const n = base.k === "vector" ? base.n : 1;
    if ([...member].some((letter) => componentIndex(letter) >= n)) return null;
    return T.vector(base.base, member.length);
  }
  if (base.k === "matrix" && MATRIX_SWIZZLE.test(member)) {
    const elements = member.match(/\d\d/g)!;
    const start = member.startsWith("_m") ? 0 : 1;
    if (elements.some(([row, col]) => Number(row) - start >= base.rows || Number(col) - start >= base.cols)) return null;
    return T.vector(base.base, elements.length);
  }
  return null;
}

export function intrinsicNames(rayTracing = false): string[] {
  return [...NAMED.keys(), ...(rayTracing ? dxrIntrinsics.keys() : [])].sort();
}

