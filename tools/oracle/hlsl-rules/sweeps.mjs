// Rules that hold for every pair of some words, as small shaders of the shape
// of cases.mjs: which system value a stage reads or writes in which type, which
// register an object takes, what a texture or a buffer holds, where a modifier
// and an attribute may stand.

import { declared } from "./cases.mjs";

const STAGE_VALUES = `SV_Position SV_Target SV_Target7 SV_Target8 SV_Depth SV_DepthGreaterEqual SV_DepthLessEqual SV_Coverage SV_StencilRef SV_VertexID SV_InstanceID
  SV_PrimitiveID SV_IsFrontFace SV_SampleIndex SV_ClipDistance SV_CullDistance SV_RenderTargetArrayIndex SV_ViewportArrayIndex SV_ViewID SV_InnerCoverage SV_Barycentrics
  SV_DispatchThreadID SV_GroupIndex SV_OutputControlPointID SV_DomainLocation SV_TessFactor SV_Other POSITION COLOR DEPTH VFACE VPOS TEXCOORD1`.split(/\s+/);
const VALUE_TYPES = ["float", "float2", "float3", "float4", "int", "uint", "uint4", "bool"];

// Other types of those that a program uses most, and other names.
const MORE_VALUES = ["SV_Position", "SV_Target", "SV_VertexID", "SV_InstanceID", "SV_IsFrontFace", "SV_PrimitiveID", "SV_ClipDistance", "SV_RenderTargetArrayIndex", "SV_SampleIndex", "SV_Coverage", "SV_Depth", "TEXCOORD1", "VFACE", "VPOS"];
const MORE_TYPES = ["half", "half4", "fixed4", "min16float4", "min16uint", "uint2", "uint1", "int4", "float1", "double", "float4x4", "float4[2]"];
const MORE_NAMES = { float4: `SV_Position0 SV_Position1 SV_Target1 SV_Target7 SV_Target01 POSITION0 POSITION1 POSITION2 NORMAL0 TANGENT0 BLENDWEIGHTS0 BLENDINDICES0 NORMAL NORMAL1 TANGENT TANGENT1 BINORMAL COLOR0 COLOR1 COLOR2 TEXCOORD TEXCOORD0
  TEXCOORD7 TEXCOORD8 TEXCOORD31 BLENDWEIGHT BLENDWEIGHTS BLENDINDICES PSIZE FOG INTERNALTESSPOS FOO FOO1 WPOS sv_position texcoord1 SV_POSITION`, uint: "SV_VertexID0 SV_VertexID1 SV_InstanceID1 SV_PrimitiveID1 sv_vertexid", bool: "SV_IsFrontFace1", float: "SV_Depth0 SV_Depth1 PSIZE SV_ClipDistance0 SV_ClipDistance1 SV_ClipDistance2 SV_CullDistance3" };

const REGISTER_OBJECTS = ["Texture2D", "Texture2DArray", "TextureCube", "Texture2DMS<float4>", "RaytracingAccelerationStructure", "Buffer<float4>", "StructuredBuffer<float4>", "ByteAddressBuffer", "RWTexture2D<float4>",
  "RWStructuredBuffer<float4>", "RWByteAddressBuffer", "AppendStructuredBuffer<float4>", "SamplerState", "SamplerComparisonState", "sampler2D", "float4", "ConstantBuffer<S>", "cbuffer", "tbuffer"];
const REGISTERS = ["b1", "t1", "s1", "u1", "c1", "x1", "t"];

const CONTAINERS = ["Texture2D", "Texture2DArray", "Texture3D", "TextureCube", "Texture2DMS", "RWTexture2D", "Buffer", "RWBuffer", "StructuredBuffer", "RWStructuredBuffer", "AppendStructuredBuffer", "ConstantBuffer"];
const ELEMENTS = ["float", "float4", "half3", "int4", "uint", "bool", "double", "double2", "double3", "double4", "float2x2", "float4x4", "S", "Big", "Texture2D", "SamplerState", "void", "vector<float, 2>"];

const MODIFIERS = `static const uniform extern volatile precise groupshared nointerpolation linear centroid noperspective sample row_major column_major snorm unorm
  globallycoherent in out inout inline shared`.split(/\s+/);
const MODIFIED = ["float4", "float4x4", "int", "Texture2D", "RWTexture2D<float4>"];
const MODIFIED_PLACES = {
  global: (word, type) => [`${word} ${type} x;`, "return 1;"],
  local: (word, type) => ["", `${word} ${type} x; return 1;`],
  field: (word, type) => [`struct S { ${word} ${type} x; };`, "return 1;"],
  parameter: (word, type) => [`void f(${word} ${type} x) { }`, "return 1;"],
  function: (word, type) => [`${type} other; ${word} ${type} f() { return other; }`, "return 1;"],
};

// How the position is interpolated where the fragment stage writes a depth on one side of it.
const DEPTHS = ["SV_Depth", "SV_DepthGreaterEqual", "SV_DepthLessEqual"];
const INTERPOLATIONS = ["", "linear", "noperspective", "centroid", "sample", "nointerpolation", "linear noperspective", "linear centroid", "linear sample", "noperspective centroid", "noperspective sample", "linear noperspective centroid", "linear noperspective sample"];
const POSITION_USES = { read: ["V i", "i.p.z"], unread: ["V i", "i.uv.x"], absent: ["float2 uv : TEXCOORD0", "uv.x"] };

const ATTRIBUTES = ["unroll", "unroll(4)", "unroll(0)", "unroll(-1)", "unroll(1.5)", "unroll(n)", "loop", "loop(1)", "branch", "branch(1)", "flatten", "fastopt", "allow_uav_condition",
  "forcecase", "call", "numthreads(1, 1, 1)", "earlydepthstencil", "maxvertexcount(3)", "domain(\"tri\")", "noinline"];
const ATTRIBUTE_PLACES = {
  if: "if (i.uv.x > 0) s = 1;", for: "for (int k = 0; k < 4; k++) s += i.uv.x;", while: "while (s < 4) s += 1;", do: "do { s += 1; } while (s < 4);",
  switch: "switch ((int)i.uv.x) { case 0: s = 1; break; default: s = 2; break; }", block: "{ s = 1; }", declaration: "float a = 1;", expression: "s = 1;",
};

/** name of a sweep's entry -> its case. */
export function ruleSweeps() {
  const sweeps = {};
  const semantics = (value, type) => {
    sweeps[`semantic ${value} vertexIn ${type}`] = ["", "return 1;", { vertParams: `float4 p : POSITION1, ${declared(type, "x")} : ${value}`, vert: type.endsWith("]") ? "p.x += (float)x[1];" : "p.x += (float)x;" }];
    sweeps[`semantic ${value} vertexOut ${type}`] = ["", "return 1;", { vertWhole: `void vert(float4 p : POSITION, out ${declared(type, "x")} : ${value}) { x = (${type})p.x; }` }];
    sweeps[`semantic ${value} fragmentIn ${type}`] = ["", type.endsWith("]") ? "return (float)x[1];" : "return (float)x;", { fragParams: `${declared(type, "x")} : ${value}` }];
    sweeps[`semantic ${value} fragmentOut ${type}`] = ["", `x = (${type})i.uv.x;`, { fragOut: "void", fragSem: "", fragParams: `V i, out ${declared(type, "x")} : ${value}`, noReturn: 1 }];
  };
  for (const value of STAGE_VALUES) for (const type of VALUE_TYPES) semantics(value, type);
  for (const value of MORE_VALUES) for (const type of MORE_TYPES) semantics(value, type);
  for (const [type, names] of Object.entries(MORE_NAMES)) for (const value of names.split(/\s+/)) semantics(value, type);
  for (const depth of DEPTHS) for (const words of INTERPOLATIONS) for (const [use, [params, value]] of Object.entries(POSITION_USES)) {
    sweeps[`depth ${depth} ${use} ${words}`.trimEnd()] = ["", `x = ${value};`,
      { struct: `${words} float4 p : SV_POSITION; float2 uv : TEXCOORD0;`, fragOut: "void", fragSem: "", fragParams: `${params}, out float x : ${depth}`, noReturn: 1 }];
  }
  // An input that nothing reads, in a struct.
  for (const value of [...STAGE_VALUES, "BINORMAL", "COLOR1", "TEXCOORD8", "FOO", "SV_VertexID1"]) for (const type of ["float4", "int", "uint", "double"]) {
    sweeps[`semantic ${value} vertexUnread ${type}`] = [`struct A { float4 p : TANGENT; ${type} x : ${value}; };`, "return 1;", { vertParams: "float4 p : POSITION1, A a" }];
    sweeps[`semantic ${value} fragmentUnread ${type}`] = [`struct A { float4 p : TEXCOORD2; ${type} x : ${value}; };`, "return 1;", { fragParams: "A a" }];
  }
  for (const object of REGISTER_OBJECTS) for (const register of REGISTERS) {
    const name = object === "SamplerState" ? "my_linear_clamp_sampler" : object === "SamplerComparisonState" ? "my_linear_clamp_compare_sampler" : "x";
    sweeps[`register ${object} ${register}`] = [`struct S { float4 a; }; ${object} ${name} : register(${register})${object.endsWith("cbuffer") || object === "tbuffer" ? " { float4 y; }" : ""};`, "return 1;"];
  }
  for (const container of CONTAINERS) for (const element of ELEMENTS)
    sweeps[`element ${container} ${element}`] = [`struct S { float4 a; }; struct Big { float4 a, b; }; ${container}<${element}> x;`, "return 1;"];
  for (const word of MODIFIERS) for (const [place, source] of Object.entries(MODIFIED_PLACES)) for (const type of MODIFIED) sweeps[`modifier ${word} ${place} ${type}`] = source(word, type);
  for (const attribute of ATTRIBUTES) {
    for (const [place, statement] of Object.entries(ATTRIBUTE_PLACES)) sweeps[`attribute ${attribute} ${place}`] = ["int n;", `float s = 0; [${attribute}] ${statement} return s;`];
    sweeps[`attribute ${attribute} function`] = [`int n; [${attribute}] float f() { return 1; }`, "return f();"];
  }
  return sweeps;
}
