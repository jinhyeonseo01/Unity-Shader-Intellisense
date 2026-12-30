// Builtin HLSL intrinsics, object methods and swizzles, expressed as
// return-type rules over argument types (data, not heuristics).

import { commonType } from "./conversion";
import { dxrIntrinsics, rayQueryMethods } from "./dxr";
import { indexComponents, objectTraits } from "./objects";
import { T, baseOf, heldBy, isNumeric, withBase, type Type } from "./type";

type Rule = (args: Type[]) => Type;

const first: Rule = (a) => a[0] ?? T.unknown;
const common: Rule = (a) => a.reduce((acc, t) => commonType(acc, t), a[0] ?? T.unknown);
// These work on floating-point values: a whole number becomes a float first.
const floating = (rule: Rule): Rule => (a) => {
  const type = rule(a);
  return isNumeric(type) && /^(?:bool|int|uint)$/.test(type.base) ? withBase(type, "float") : type;
};
const boolShape: Rule = (a) => (a[0] && isNumeric(a[0]) ? withBase(a[0], "bool") : T.scalar("bool"));
const uintShape: Rule = (a) => (a[0] && isNumeric(a[0]) ? withBase(a[0], "uint") : T.scalar("uint"));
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

const RULES: Record<string, Rule> = {};
const define = (names: string, rule: Rule) => { for (const n of names.split(/\s+/).filter(Boolean)) RULES[n] = rule; };

define("modf frexp", floating(first));
define("abs reversebits", first);
define("saturate sin cos tan asin acos atan sinh cosh tanh exp exp2 log log2 log10 sqrt rsqrt rcp frac floor ceil round trunc normalize ddx ddy ddx_coarse ddy_coarse ddx_fine ddy_fine fwidth radians degrees", floating(first));
define("min max clamp mad", common);
define("pow step atan2 fmod ldexp lerp smoothstep fma reflect refract faceforward", floating(common));
define("dot", scalarOfCommon);
define("length distance determinant", floating(scalarOfCommon));
define("cross", (a) => withBase(T.vector("float", 3), baseOf(common(a)) ?? "float"));
define("mul", mulRule);
define("any all", () => T.scalar("bool"));
define("isnan isinf isfinite", boolShape);
define("countbits firstbithigh firstbitlow f32tof16 asuint", uintShape);
define("asfloat f16tof32", (a) => (a[0] && isNumeric(a[0]) ? withBase(a[0], "float") : T.scalar("float")));
define("asint", (a) => (a[0] && isNumeric(a[0]) ? withBase(a[0], "int") : T.scalar("int")));
define("sign", (a) => (a[0] && isNumeric(a[0]) ? withBase(a[0], "int") : T.scalar("int")));
define("transpose", (a) => (a[0]?.k === "matrix" ? T.matrix(a[0].base, a[0].cols, a[0].rows) : first(a)));
define("select", (a) => common(a.slice(1)));
define("clip abort errorf printf GroupMemoryBarrier GroupMemoryBarrierWithGroupSync DeviceMemoryBarrier DeviceMemoryBarrierWithGroupSync AllMemoryBarrier AllMemoryBarrierWithGroupSync InterlockedAdd InterlockedMin InterlockedMax InterlockedOr InterlockedAnd InterlockedXor InterlockedExchange InterlockedCompareExchange InterlockedCompareStore sincos", () => T.void);
define("WaveGetLaneCount WaveGetLaneIndex WaveActiveCountBits WavePrefixCountBits", () => T.scalar("uint"));
define("WaveIsFirstLane WaveActiveAnyTrue WaveActiveAllTrue", () => T.scalar("bool"));
define("WaveActiveSum WaveActiveProduct WaveActiveMin WaveActiveMax WaveActiveBitAnd WaveActiveBitOr WaveActiveBitXor WaveReadLaneAt WaveReadLaneFirst WavePrefixSum WavePrefixProduct QuadReadAcrossX QuadReadAcrossY QuadReadAcrossDiagonal QuadReadLaneAt", first);
define("WaveActiveBallot", () => T.vector("uint", 4));
define("tex1D tex1Dlod tex1Dbias tex1Dgrad tex1Dproj tex2D tex2Dlod tex2Dbias tex2Dgrad tex2Dproj tex3D tex3Dlod tex3Dbias tex3Dgrad tex3Dproj texCUBE texCUBElod texCUBEbias texCUBEgrad texCUBEproj", () => T.vector("float", 4));
define("asdouble", (a) => (a[0] && isNumeric(a[0]) ? withBase(a[0], "double") : T.scalar("double")));
define("D3DCOLORtoUBYTE4", () => T.vector("int", 4));
define("EvaluateAttributeAtSample EvaluateAttributeCentroid EvaluateAttributeSnapped", first);
define("GetRenderTargetSampleCount", () => T.scalar("uint"));
define("GetRenderTargetSamplePosition", () => T.vector("float", 2));
define("CheckAccessFullyMapped", () => T.scalar("bool"));
define("ProcessTriTessFactorsAvg ProcessTriTessFactorsMax ProcessTriTessFactorsMin ProcessQuadTessFactorsAvg ProcessQuadTessFactorsMax ProcessQuadTessFactorsMin Process2DQuadTessFactorsAvg Process2DQuadTessFactorsMax Process2DQuadTessFactorsMin ProcessIsolineTessFactors", () => T.void);
define("noise", () => T.scalar("float"));
define("msad4", () => T.vector("uint", 4));
define("dst lit", () => T.vector("float", 4));

export function intrinsicReturnType(name: string, args: Type[], rayTracing = false): Type | null {
  const rule = RULES[name];
  return rule ? rule(args) : rayTracing ? dxrIntrinsics.get(name)?.result ?? null : null;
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
  return [...Object.keys(RULES), ...(rayTracing ? dxrIntrinsics.keys() : [])].sort();
}

