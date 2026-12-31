// Named signatures of the HLSL intrinsics and object methods, for signature
// help, which shows them while the arguments are typed. The type before the
// name is what a call gives, unless `builtins.ts` has a rule for it.
//
// Facts (names, parameter names, overloads) follow Microsoft's HLSL
// intrinsic and object method reference; no text is taken from it.
// Notation in the type of a parameter or result:
//   T          a scalar, vector or matrix type, the same one wherever it appears
//   floatN     a vector of N (1–4) components; floatNxM a matrix
//   other      the type itself (`float2`, `SamplerState`, ...)

import { conversionCost, takesOutput, type Structs } from "./conversion";
import { dxrIntrinsics, rayQueryMethods } from "./dxr";
import { isObjectName, objectTraits, type ObjectTraits } from "./objects";
import { dims, isNumeric, parseNumericTypeName, T, typeToString, type Type } from "./type";

/** `element`: the type that a parameter names, where that is one of the program (`Append(S value)`). */
export type BuiltinSignature = { head: string; params: string[]; element?: Type };

function parse(text: string): BuiltinSignature {
  const open = text.indexOf("(");
  const inner = text.slice(open + 1, text.lastIndexOf(")")).trim();
  return { head: text.slice(0, open), params: inner ? inner.split(/\s*,\s*/) : [] };
}

const INTRINSICS = new Map<string, BuiltinSignature[]>();

// One signature written once for every name in `names` (`$` stands for the name).
function define(names: string, ...signatures: string[]) {
  for (const name of names.split(/\s+/).filter(Boolean)) {
    const list = INTRINSICS.get(name) ?? [];
    for (const s of signatures) list.push(parse(s.replace("$", name)));
    INTRINSICS.set(name, list);
  }
}

// ---- math ----
define("abs saturate sin cos tan asin acos atan sinh cosh tanh exp exp2 log log2 log10 sqrt rsqrt rcp frac floor ceil round trunc radians degrees", "T $(T x)");
define("ddx ddy ddx_coarse ddy_coarse ddx_fine ddy_fine fwidth", "T $(T x)");
define("min max", "T $(T x, T y)");
define("pow", "T pow(T x, T y)");
define("fmod", "T fmod(T x, T y)");
define("atan2", "T atan2(T y, T x)");
define("step", "T step(T y, T x)");
define("lerp", "T lerp(T x, T y, T s)");
define("clamp", "T clamp(T x, T min, T max)");
define("smoothstep", "T smoothstep(T min, T max, T x)");
define("mad", "T mad(T mvalue, T avalue, T bvalue)");
define("fma", "T fma(T a, T b, T c)");
define("ldexp", "T ldexp(T x, T exp)");
define("frexp", "T frexp(T x, out T exp)");
define("modf", "T modf(T x, out T ip)");
define("sincos", "void sincos(T x, out T s, out T c)");
define("sign", "int sign(T x)");
define("select", "T select(bool cond, T a, T b)");
define("clip", "void clip(T x)");
define("any all", "bool $(T x)");
define("isnan isinf isfinite isnormal", "bool $(T x)");
define("and or", "bool $(T x, T y)");
define("noise", "float noise(floatN x)");

// ---- vectors and matrices ----
define("dot", "float dot(floatN x, floatN y)");
define("cross", "float3 cross(float3 x, float3 y)");
define("length", "float length(floatN x)");
define("distance", "float distance(floatN x, floatN y)");
define("normalize", "floatN normalize(floatN x)");
define("reflect", "floatN reflect(floatN i, floatN n)");
define("refract", "floatN refract(floatN i, floatN n, float eta)");
define("faceforward", "floatN faceforward(floatN n, floatN i, floatN ng)");
define("determinant", "float determinant(floatNxN m)");
define("transpose", "floatMxN transpose(floatNxM x)");
// In the order an overload is picked by the arguments typed so far: a scalar
// first argument, then by the shape of the first, the scalar second last.
define("mul",
  "T mul(float x, T y)",
  "float mul(floatN x, floatN y)",
  "floatM mul(floatN x, floatNxM y)",
  "floatN mul(floatNxM x, floatM y)",
  "floatNxP mul(floatNxM x, floatMxP y)",
  "T mul(T x, float y)");
define("dst", "float4 dst(float4 src0, float4 src1)");
define("lit", "float4 lit(float n_dot_l, float n_dot_h, float m)");

// ---- bits and reinterpretation ----
define("countbits reversebits", "uint $(uint value)");
define("firstbithigh firstbitlow", "int $(int value)");
define("asfloat", "float asfloat(T x)");
define("asint", "int asint(T x)");
define("asuint", "uint asuint(T x)", "void asuint(double value, out uint lowbits, out uint highbits)");
define("asfloat16", "float16_t asfloat16(T x)");
define("asint16", "int16_t asint16(T x)");
define("asuint16", "uint16_t asuint16(T x)");
define("f16tof32", "float f16tof32(uint value)");
define("f32tof16", "uint f32tof16(float value)");
define("asdouble", "double asdouble(uint lowbits, uint highbits)", "double2 asdouble(uint2 lowbits, uint2 highbits)");
define("D3DCOLORtoUBYTE4", "int4 D3DCOLORtoUBYTE4(float4 x)");
define("msad4", "uint4 msad4(uint reference, uint2 source, uint4 accum)");
define("AddUint64", "uint2 AddUint64(uint2 a, uint2 b)", "uint4 AddUint64(uint4 a, uint4 b)");
define("dot2add", "float dot2add(half2 a, half2 b, float acc)");
define("dot4add_i8packed", "int dot4add_i8packed(uint x, uint y, int acc)");
define("dot4add_u8packed", "uint dot4add_u8packed(uint x, uint y, uint acc)");
define("pack_s8 pack_clamp_s8", "int8_t4_packed $(int4 unpackedVal)");
define("pack_u8", "uint8_t4_packed pack_u8(uint4 unpackedVal)");
define("pack_clamp_u8", "uint8_t4_packed pack_clamp_u8(int4 unpackedVal)");
define("unpack_s8s16", "int16_t4 unpack_s8s16(int8_t4_packed packedVal)");
define("unpack_s8s32", "int4 unpack_s8s32(int8_t4_packed packedVal)");
define("unpack_u8u16", "uint16_t4 unpack_u8u16(uint8_t4_packed packedVal)");
define("unpack_u8u32", "uint4 unpack_u8u32(uint8_t4_packed packedVal)");

// ---- legacy samplers (sampler2D and friends) ----
define("tex2D", "float4 tex2D(sampler2D s, float2 t)", "float4 tex2D(sampler2D s, float2 t, float2 ddx, float2 ddy)");
define("tex2Dlod tex2Dbias tex2Dproj", "float4 $(sampler2D s, float4 t)");
define("tex2Dgrad", "float4 tex2Dgrad(sampler2D s, float2 t, float2 ddx, float2 ddy)");
define("tex1D", "float4 tex1D(sampler1D s, float t)", "float4 tex1D(sampler1D s, float t, float ddx, float ddy)");
define("tex1Dlod tex1Dbias tex1Dproj", "float4 $(sampler1D s, float4 t)");
define("tex1Dgrad", "float4 tex1Dgrad(sampler1D s, float t, float ddx, float ddy)");
define("tex3D", "float4 tex3D(sampler3D s, float3 t)", "float4 tex3D(sampler3D s, float3 t, float3 ddx, float3 ddy)");
define("tex3Dlod tex3Dbias tex3Dproj", "float4 $(sampler3D s, float4 t)");
define("tex3Dgrad", "float4 tex3Dgrad(sampler3D s, float3 t, float3 ddx, float3 ddy)");
define("texCUBE", "float4 texCUBE(samplerCUBE s, float3 t)", "float4 texCUBE(samplerCUBE s, float3 t, float3 ddx, float3 ddy)");
define("texCUBElod texCUBEbias texCUBEproj", "float4 $(samplerCUBE s, float4 t)");
define("texCUBEgrad", "float4 texCUBEgrad(samplerCUBE s, float3 t, float3 ddx, float3 ddy)");

// ---- pixel shader: multisampling, attribute evaluation, tiled resources ----
define("EvaluateAttributeAtSample", "T EvaluateAttributeAtSample(T value, uint sampleindex)");
define("EvaluateAttributeCentroid", "T EvaluateAttributeCentroid(T value)");
define("EvaluateAttributeSnapped", "T EvaluateAttributeSnapped(T value, int2 offset)");
define("GetAttributeAtVertex", "T GetAttributeAtVertex(T value, uint VertexID)");
define("IsHelperLane", "bool IsHelperLane()");
define("GetRenderTargetSampleCount", "uint GetRenderTargetSampleCount()");
define("GetRenderTargetSamplePosition", "float2 GetRenderTargetSamplePosition(int index)");
define("CheckAccessFullyMapped", "bool CheckAccessFullyMapped(uint status)");
define("NonUniformResourceIndex", "T NonUniformResourceIndex(T index)");

// ---- hull shader: tessellation factors ----
define("ProcessTriTessFactorsAvg ProcessTriTessFactorsMax ProcessTriTessFactorsMin",
  "void $(float3 RawEdgeFactors, float InsideScale, out float3 RoundedEdgeTessFactors, out float RoundedInsideTessFactor, out float UnroundedInsideTessFactor)");
define("ProcessQuadTessFactorsAvg ProcessQuadTessFactorsMax ProcessQuadTessFactorsMin",
  "void $(float4 RawEdgeFactors, float InsideScale, out float4 RoundedEdgeTessFactors, out float2 RoundedInsideTessFactors, out float2 UnroundedInsideTessFactors)");
define("Process2DQuadTessFactorsAvg Process2DQuadTessFactorsMax Process2DQuadTessFactorsMin",
  "void $(float4 RawEdgeFactors, float2 InsideScale, out float4 RoundedEdgeTessFactors, out float2 RoundedInsideTessFactors, out float2 UnroundedInsideTessFactors)");
define("ProcessIsolineTessFactors",
  "void ProcessIsolineTessFactors(float RawDetailFactor, float RawDensityFactor, out float RoundedDetailFactor, out float RoundedDensityFactor)");

// ---- synchronization and atomics ----
define("GroupMemoryBarrier GroupMemoryBarrierWithGroupSync DeviceMemoryBarrier DeviceMemoryBarrierWithGroupSync AllMemoryBarrier AllMemoryBarrierWithGroupSync abort", "void $()");
define("InterlockedAdd InterlockedMin InterlockedMax InterlockedOr InterlockedAnd InterlockedXor",
  "void $(inout T dest, T value)",
  "void $(inout T dest, T value, out T original_value)");
define("InterlockedExchange", "void InterlockedExchange(inout T dest, T value, out T original_value)");
define("InterlockedCompareExchange", "void InterlockedCompareExchange(inout T dest, T compare_value, T value, out T original_value)");
define("InterlockedCompareStore", "void InterlockedCompareStore(inout T dest, T compare_value, T value)");
define("InterlockedCompareExchangeFloatBitwise", "void InterlockedCompareExchangeFloatBitwise(inout float dest, float compare_value, float value, out float original_value)");
define("InterlockedCompareStoreFloatBitwise", "void InterlockedCompareStoreFloatBitwise(inout float dest, float compare_value, float value)");
define("errorf printf", "void $(string format, ...)");

// ---- wave and quad operations ----
define("WaveGetLaneCount WaveGetLaneIndex", "uint $()");
define("WaveIsFirstLane", "bool WaveIsFirstLane()");
define("WaveActiveAnyTrue WaveActiveAllTrue", "bool $(bool expr)");
define("WaveActiveAllEqual", "bool WaveActiveAllEqual(T expr)");
define("WaveMatch", "uint4 WaveMatch(T value)");
define("WaveMultiPrefixSum WaveMultiPrefixProduct WaveMultiPrefixBitAnd WaveMultiPrefixBitOr WaveMultiPrefixBitXor", "T $(T value, uint4 mask)");
define("WaveMultiPrefixCountBits", "uint WaveMultiPrefixCountBits(bool bit, uint4 mask)");
define("QuadAny QuadAll", "bool $(bool expr)");
define("WaveActiveBallot", "uint4 WaveActiveBallot(bool expr)");
define("WaveActiveCountBits WavePrefixCountBits", "uint $(bool bit)");
define("WaveActiveSum WaveActiveProduct WaveActiveMin WaveActiveMax WaveActiveBitAnd WaveActiveBitOr WaveActiveBitXor WavePrefixSum WavePrefixProduct", "T $(T value)");
define("WaveReadLaneFirst", "T WaveReadLaneFirst(T expr)");
define("WaveReadLaneAt", "T WaveReadLaneAt(T expr, uint laneIndex)");
define("QuadReadAcrossX QuadReadAcrossY QuadReadAcrossDiagonal", "T $(T localValue)");
define("QuadReadLaneAt", "T QuadReadLaneAt(T sourceValue, uint quadLaneID)");

export const isOutput = (param: string): boolean => /^(?:in)?out /.test(param);

/** The type in a parameter: `uint` of `out uint width`. */
const typeOfParam = (param: string): string => param.replace(/^(?:in|out|inout)\s+/, "").split(/\s+/)[0];

/** Whether the compilers take an argument of type `arg` for `param`. */
function takes(param: string, arg: Type, structs: Structs, element: Type = T.unknown): boolean {
  const type = typeOfParam(param);
  if (arg.k === "unknown") return true;
  if (type === "T") return isNumeric(arg);
  if (/^[a-z]+[NM]$/.test(type)) return isNumeric(arg) && arg.k !== "matrix";
  if (/^[a-z]+[NM]x[NMP]$/.test(type)) return isNumeric(arg) && arg.k !== "vector";
  const known = parseNumericTypeName(type) ?? (type === "string" ? T.string : isObjectName(type) ? T.object(type) : element);
  return isOutput(param) ? (isNumeric(arg) || !isNumeric(known)) && takesOutput(known, arg) : conversionCost(arg, known, structs) !== Infinity;
}

/** Whether each `out T` has no more components than a `T` that is given: `sincos(float2, out float4, ...)`. */
function outputsFit(params: readonly string[], args: readonly Type[]): boolean {
  const size = (i: number) => dims(args[i]);
  const isT = (i: number) => typeOfParam(params[i]) === "T";
  const given = params.findIndex((param, i) => isT(i) && !isOutput(param));
  const most = given < 0 ? null : size(given);
  return !most || params.every((param, i) => !isT(i) || !isOutput(param) || (size(i)?.rows ?? 0) <= most.rows && (size(i)?.cols ?? 0) <= most.cols || args[given].k === "scalar");
}

/** Whether a call with these arguments compiles. */
export function fitsSignature({ params, element }: BuiltinSignature, args: readonly Type[], structs: Structs): boolean {
  const variadic = params[params.length - 1] === "...";
  const named = variadic ? params.slice(0, -1) : params;
  return (variadic ? args.length >= named.length : args.length === named.length)
    && named.every((param, i) => takes(param, args[i], structs, element)) && outputsFit(named, args);
}

/** Each intrinsic with the result and name of its first signature. */
export const intrinsicHeads = (): [string, string][] => [...INTRINSICS].map(([name, [{ head }]]) => [name, head]);

export function intrinsicSignatures(name: string, rayTracing = false): BuiltinSignature[] {
  const dxr = rayTracing && dxrIntrinsics.get(name);
  return INTRINSICS.get(name) ?? (dxr ? [dxr.signature] : []);
}

// ---- object methods ----

type TextureShape = {
  location: string; // Sample*/Gather coordinate
  gradient: string; // SampleGrad ddx/ddy, CalculateLevelOfDetail coordinate
  offset: string | null; // texel offset (cube maps have none)
  load: string | null; // Load: texel coordinate with the mip level (or array slice) last
  sizes: string[]; // GetDimensions outputs before numberOfLevels
  gather: boolean;
  compares: boolean; // SampleCmp*
};

const SHAPES: Record<string, TextureShape> = {
  Texture1D: { location: "float", gradient: "float", offset: "int", load: "int2", sizes: ["width"], gather: false, compares: true },
  Texture1DArray: { location: "float2", gradient: "float", offset: "int", load: "int3", sizes: ["width", "elements"], gather: false, compares: true },
  Texture2D: { location: "float2", gradient: "float2", offset: "int2", load: "int3", sizes: ["width", "height"], gather: true, compares: true },
  Texture2DArray: { location: "float3", gradient: "float2", offset: "int2", load: "int4", sizes: ["width", "height", "elements"], gather: true, compares: true },
  Texture3D: { location: "float3", gradient: "float3", offset: "int3", load: "int4", sizes: ["width", "height", "depth"], gather: false, compares: false },
  TextureCube: { location: "float3", gradient: "float3", offset: null, load: null, sizes: ["width", "height"], gather: true, compares: true },
  TextureCubeArray: { location: "float4", gradient: "float3", offset: null, load: null, sizes: ["width", "height", "elements"], gather: true, compares: true },
};

// RW textures: no sampling; Load takes the texel coordinate without a mip level.
const RW_LOAD: Record<string, string> = {
  Texture1D: "int", Texture1DArray: "int2", Texture2D: "int2", Texture2DArray: "int3", Texture3D: "int3",
};

// Every prefix of the optional parameters gives one overload: (a), (a, b), (a, b, c).
function withOptional(head: string, required: string[], optional: string[]): BuiltinSignature[] {
  return Array.from({ length: optional.length + 1 }, (_, k) => ({ head, params: [...required, ...optional.slice(0, k)] }));
}

/** One offset for the four texels or, where a channel is named, one for each. */
function gatherOverloads(head: string, required: string[], offset: string | null, channel: boolean): BuiltinSignature[] {
  const status = "out uint status";
  const four = [1, 2, 3, 4].map((n) => `${offset} offset${n}`);
  return [...withOptional(head, required, offset ? [`${offset} offset`, status] : [status]), ...(offset && channel ? withOptional(head, [...required, ...four], [status]) : [])];
}

function textureMethods(shape: TextureShape, elem: string, base: string, method: string): BuiltinSignature[] {
  const offset = shape.offset ? [`${shape.offset} offset`] : [];
  const clampStatus = ["float clamp", "out uint status"];
  switch (method) {
    case "Sample":
      return withOptional(`${elem} Sample`, ["SamplerState s", `${shape.location} location`], [...offset, ...clampStatus]);
    case "SampleBias":
      return withOptional(`${elem} SampleBias`, ["SamplerState s", `${shape.location} location`, "float bias"], [...offset, ...clampStatus]);
    case "SampleLevel":
      return withOptional(`${elem} SampleLevel`, ["SamplerState s", `${shape.location} location`, "float lod"], [...offset, "out uint status"]);
    case "SampleGrad":
      return withOptional(`${elem} SampleGrad`, ["SamplerState s", `${shape.location} location`, `${shape.gradient} ddx`, `${shape.gradient} ddy`], [...offset, ...clampStatus]);
    case "SampleCmp":
      return !shape.compares ? [] : withOptional("float SampleCmp", ["SamplerComparisonState s", `${shape.location} location`, "float compareValue"], [...offset, ...clampStatus]);
    case "SampleCmpLevelZero":
      return !shape.compares ? [] : withOptional("float SampleCmpLevelZero", ["SamplerComparisonState s", `${shape.location} location`, "float compareValue"], [...offset, "out uint status"]);
    case "Load":
      return shape.load ? withOptional(`${elem} Load`, [`${shape.load} location`], [...offset, "out uint status"]) : [];
    case "CalculateLevelOfDetail": case "CalculateLevelOfDetailUnclamped":
      return [{ head: `float ${method}`, params: ["SamplerState s", `${shape.gradient} location`] }];
    case "Gather": case "GatherRed": case "GatherGreen": case "GatherBlue": case "GatherAlpha":
      return shape.gather ? gatherOverloads(`${base}4 ${method}`, ["SamplerState s", `${shape.location} location`], shape.offset, method !== "Gather") : [];
    case "GatherCmp": case "GatherCmpRed": case "GatherCmpGreen": case "GatherCmpBlue": case "GatherCmpAlpha":
      return shape.gather ? gatherOverloads(`float4 ${method}`, ["SamplerComparisonState s", `${shape.location} location`, "float compareValue"], shape.offset, method !== "GatherCmp") : [];
    case "GetDimensions": {
      const sizes = shape.sizes.map((n) => `out uint ${n}`);
      return [
        { head: "void GetDimensions", params: sizes },
        { head: "void GetDimensions", params: ["uint mipLevel", ...sizes, "out uint numberOfLevels"] },
      ];
    }
  }
  return [];
}

function bufferMethods({ family, access }: ObjectTraits, elem: string, method: string, element: Type | undefined): BuiltinSignature[] {
  const rw = access === "write" || access === "ordered";
  if (family === "bytes") {
    const load = /^Load([234]?)$/.exec(method);
    if (load) return withOptional(`uint${load[1]} ${method}`, ["uint address"], ["out uint status"]);
    const store = /^Store([234]?)$/.exec(method);
    if (store && rw) return [{ head: `void ${method}`, params: ["uint address", `uint${store[1]} values`] }];
    if (method === "GetDimensions") return [{ head: "void GetDimensions", params: ["out uint dim"] }];
    if (rw && /^Interlocked(Add|Min|Max|Or|And|Xor)$/.test(method)) return withOptional(`void ${method}`, ["uint dest", "uint value"], ["out uint original_value"]);
    if (rw && method === "InterlockedExchange") return [{ head: `void ${method}`, params: ["uint dest", "uint value", "out uint original_value"] }];
    if (rw && method === "InterlockedCompareExchange") return [{ head: `void ${method}`, params: ["uint dest", "uint compare_value", "uint value", "out uint original_value"] }];
    if (rw && method === "InterlockedCompareStore") return [{ head: `void ${method}`, params: ["uint dest", "uint compare_value", "uint value"] }];
    return [];
  }
  switch (method) {
    case "Load": return access === "append" || access === "consume" ? [] : withOptional(`${elem} Load`, ["int location"], ["out uint status"]);
    case "GetDimensions":
      return family === "structured"
        ? [{ head: "void GetDimensions", params: ["out uint numStructs", "out uint stride"] }]
        : [{ head: "void GetDimensions", params: ["out uint dim"] }];
    case "Append": return access === "append" ? [{ head: "void Append", params: [`${elem} value`], element }] : [];
    case "Consume": return access === "consume" ? [{ head: `${elem} Consume`, params: [] }] : [];
    case "IncrementCounter": case "DecrementCounter":
      return family === "structured" && access === "write" ? [{ head: `uint ${method}`, params: [] }] : [];
  }
  return [];
}

// Every method name the tables know; `methodNames` keeps those a type has.
export const METHOD_NAMES = [
  "Sample", "SampleBias", "SampleLevel", "SampleGrad", "SampleCmp", "SampleCmpLevelZero", "Load",
  "Gather", "GatherRed", "GatherGreen", "GatherBlue", "GatherAlpha",
  "GatherCmp", "GatherCmpRed", "GatherCmpGreen", "GatherCmpBlue", "GatherCmpAlpha", "GetDimensions", "GetSamplePosition",
  "CalculateLevelOfDetail", "CalculateLevelOfDetailUnclamped",
  "Load2", "Load3", "Load4", "Store", "Store2", "Store3", "Store4", "Append", "Consume", "IncrementCounter", "DecrementCounter",
  "InterlockedAdd", "InterlockedMin", "InterlockedMax", "InterlockedOr", "InterlockedAnd", "InterlockedXor", "InterlockedExchange",
  "InterlockedCompareExchange", "InterlockedCompareStore",
];

// Methods of later shader models, which only DXC has. Their overloads are not described here.
const NEWER_METHOD = /^(?:SampleCmp(?:Level|Bias|Grad)|GatherRaw|WriteSamplerFeedback\w*|Interlocked\w*(?:64|Float\w*))$/;
export const isNewerMethod = (method: string): boolean => NEWER_METHOD.test(method);

/** Whether the methods of this object type are all known here. */
export const isDescribed = (object: Type): boolean => object.k === "object"
  && ["sampler", "texture", "buffer", "structured", "bytes"].includes(objectTraits(object.name)?.family ?? "");

/** Whether an object of the type can have the method. */
export const hasMethod = (object: Type, method: string): boolean => !isDescribed(object) || isNewerMethod(method) || methodSignatures(object, method).length > 0;

/** `mips` and `sample`, which are read by two indices: `t.mips[level][texel]`. */
export function hasIndexedField(object: Type, field: string): boolean {
  const { access, texture } = (object.k === "object" && objectTraits(object.name)) || {};
  return texture !== undefined && access === "read" && !texture.cube && field === (texture.samples ? "sample" : "mips");
}

/** The methods of an object type, each with its first overload (completion lists them). */
export function methodNames(object: Type): Array<{ name: string; first: BuiltinSignature }> {
  if (object.k === "object" && object.name === "RayQuery") {
    return [...rayQueryMethods].map(([name, entry]) => ({ name, first: entry.signature }));
  }
  return METHOD_NAMES.flatMap((name) => {
    const [first] = methodSignatures(object, name);
    return first ? [{ name, first }] : [];
  });
}

/** Overloads of `object.method(...)`, the head without the object (`float4 Sample`). */
export function methodSignatures(object: Type, method: string): BuiltinSignature[] {
  if (object.k !== "object") return [];
  if (object.name === "RayQuery") {
    const operation = rayQueryMethods.get(method);
    return operation ? [operation.signature] : [];
  }
  const elemType = object.args[0];
  const elem = elemType ? typeToString(elemType) : "float4";
  const base = elemType && (elemType.k === "scalar" || elemType.k === "vector") ? elemType.base : "float";
  const traits = objectTraits(object.name);
  if (traits?.family === "buffer" || traits?.family === "structured" || traits?.family === "bytes") return bufferMethods(traits, elem, method, elemType);
  if (traits?.family !== "texture") return [];
  const { plain, access, texture } = traits;
  if (access !== "read") {
    // RW textures: Load and GetDimensions (no mip levels).
    const load = RW_LOAD[plain];
    if (method === "Load" && load) return withOptional(`${elem} Load`, [`${load} location`], ["out uint status"]);
    if (method === "GetDimensions" && SHAPES[plain]) return [{ head: "void GetDimensions", params: SHAPES[plain].sizes.map((n) => `out uint ${n}`) }];
    return [];
  }
  if (texture?.samples) {
    const { array } = texture;
    if (method === "Load") return withOptional(`${elem} Load`, [`${array ? "int3" : "int2"} location`, "int sampleIndex"], ["int2 offset", "out uint status"]);
    if (method === "GetDimensions") return [{ head: "void GetDimensions", params: ["out uint width", "out uint height", ...(array ? ["out uint elements"] : []), "out uint numberOfSamples"] }];
    if (method === "GetSamplePosition") return [{ head: "float2 GetSamplePosition", params: ["int sampleIndex"] }];
    return [];
  }
  const shape = SHAPES[plain];
  return shape ? textureMethods(shape, elem, base, method) : [];
}
