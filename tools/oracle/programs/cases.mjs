// What tools/oracle/programs-oracle.mjs asks Unity about programs without passes:
// compute shaders, and ray tracing shaders, which only DXC compiles.

/** `#pragma kernel K <text>`: which value the kernel's code has for X. */
export const KERNEL_LINES = ["", "X", "X=", "X=7", "X = 7", "Y X=7", "Y, X=7", "Y;X=7", "X=7,Y", "X=Z Z=7", "X=7 // comment", "X=7 /* comment */", "X=7 X=8", "\tX=7", '"X=7"', "X=7==8", "X=7u", "X=0.5", "X=-1", "X=(7)", "X= Y=7"];

const RESOURCES = `Texture2D<float4> t; Texture2D<float> d; SamplerState sampler_LinearClamp; SamplerComparisonState sampler_LinearClampCompare; float4 v; int n;
RWStructuredBuffer<float4> r; RWTexture2D<float4> w; groupshared float4 g[4];
RWStructuredBuffer<uint> q; RWByteAddressBuffer b; AppendStructuredBuffer<float4> p;
`;

/** The body of a kernel with the parameter `uint3 id : SV_DispatchThreadID`. */
const BODIES = {
  plain: "r[id.x] = 1;",
  ddx: "r[id.x] = ddx(r[id.y]);",
  ddxId: "r[id.x] = ddx((float)id.x);",
  ddxLoad: "r[id.x] = ddx(t[id.xy]);",
  ddxLocal: "float a = id.x; r[id.x] = ddx(a);",
  ddxScaled: "float2 uv = (id.xy + 0.5) / 8; r[id.x] = ddx(uv.x);",
  ddxDivided: "float2 uv = (id.xy + 0.5) / v.xy; r[id.x] = ddx(uv.x);",
  ddxUniform: "r[id.x] = ddx(v);",
  ddxConstant: "r[id.x] = ddx(1.0);",
  ddxUnused: "float4 a = ddx(r[id.y]); r[id.x] = 1;",
  ddyFine: "r[id.x] = ddy_fine(r[id.y]);",
  fwidth: "r[id.x] = fwidth(r[id.y]);",
  clip: "clip(r[id.y].x); r[id.x] = 1;",
  clipUniform: "clip(v.x); r[id.x] = 1;",
  clipConstant: "clip(1.0); r[id.x] = 1;",
  clipNegative: "clip(-1.0); r[id.x] = 1;",
  discard: "discard;",
  discardIf: "if (r[id.y].x > 0) discard; r[id.x] = 1;",
  sample: "r[id.x] = t.Sample(sampler_LinearClamp, r[id.y].xy);",
  sampleId: "r[id.x] = t.Sample(sampler_LinearClamp, id.xy / 8.0);",
  sampleTexture: "w[id.xy] = t.Sample(sampler_LinearClamp, id.xy / 8.0);",
  sampleTextureComponent: "w[id.xy].x = t.Sample(sampler_LinearClamp, id.xy / 8.0).x;",
  sampleShared: "g[id.x & 3] = t.Sample(sampler_LinearClamp, id.xy / 8.0); GroupMemoryBarrierWithGroupSync(); r[id.x] = g[id.y & 3];",
  sampleSharedUnread: "g[id.x & 3] = t.Sample(sampler_LinearClamp, id.xy / 8.0); r[id.x] = 1;",
  sampleIf: "if (t.Sample(sampler_LinearClamp, id.xy / 8.0).x > 0) r[id.x] = 1;",
  sampleInterlocked: "InterlockedAdd(q[0], (uint)t.Sample(sampler_LinearClamp, id.xy / 8.0).x);",
  sampleStore: "b.Store(0, asuint(t.Sample(sampler_LinearClamp, id.xy / 8.0).x));",
  sampleAppend: "p.Append(t.Sample(sampler_LinearClamp, id.xy / 8.0));",
  sampleUniform: "r[id.x] = t.Sample(sampler_LinearClamp, v.xy);",
  sampleConstant: "r[id.x] = t.Sample(sampler_LinearClamp, float2(0, 0));",
  sampleUnused: "float4 a = t.Sample(sampler_LinearClamp, v.xy); r[id.x] = 1;",
  sampleIfStore: "if (t.Sample(sampler_LinearClamp, id.xy / 8.0).x > 0) b.Store(0, id.x);",
  sampleIndex: "r[(uint)t.Sample(sampler_LinearClamp, id.xy / 8.0).x] = 1;",
  sampleBias: "r[id.x] = t.SampleBias(sampler_LinearClamp, v.xy, 1);",
  sampleCmp: "r[id.x] = d.SampleCmp(sampler_LinearClampCompare, v.xy, 1);",
  sampleLevel: "r[id.x] = t.SampleLevel(sampler_LinearClamp, v.xy, 0);",
  sampleGrad: "r[id.x] = t.SampleGrad(sampler_LinearClamp, v.xy, 0, 0);",
  sampleCmpLevelZero: "r[id.x] = d.SampleCmpLevelZero(sampler_LinearClampCompare, v.xy, 1);",
  levelOfDetail: "r[id.x] = t.CalculateLevelOfDetail(sampler_LinearClamp, v.xy);",
  gather: "r[id.x] = t.Gather(sampler_LinearClamp, v.xy);",
  indexRange: "float a[2] = { 1, 2 }; r[id.x] = a[2];",
  indexGroupShared: "g[4] = 1; r[id.x] = g[0];",
  breakOutside: "r[id.x] = 1; break;",
  continueOutside: "r[id.x] = 1; continue;",
  caseTwice: "switch (id.x) { case 1: r[0] = 1; break; case 1: r[1] = 1; break; }",
  writeTexture: "t[id.xy] = 1;",
  writeOutput: "w[id.xy] = 1;",
  barrier: "GroupMemoryBarrierWithGroupSync(); r[id.x] = 1;",
  typeError: "r[id.x] = nothere;",
};

const kernel = (parameters, body, { attribute = "[numthreads(1, 1, 1)]", type = "void", before = "", semantic = "" } = {}) =>
  `#pragma kernel K\n${RESOURCES}${before}\n${attribute} ${type} K(${parameters})${semantic}\n{\n${body}\n}\n`;
const ID = "uint3 id : SV_DispatchThreadID";

/** Compute shaders, by name. */
export const COMPUTE_CASES = {
  ...Object.fromEntries(Object.entries(BODIES).map(([name, body]) => [name, kernel(ID, body)])),
  semantics: kernel(`${ID}, uint3 a : SV_GroupID, uint3 b : SV_GroupThreadID, uint e : SV_GroupIndex`, "r[id.x] = a.x + b.x + e;"),
  ddxGroup: kernel(`${ID}, uint3 a : SV_GroupID`, "r[id.x] = ddx((float)a.x);"),
  ddxThread: kernel(`${ID}, uint3 a : SV_GroupThreadID`, "r[id.x] = ddx((float)a.x);", { attribute: "[numthreads(8, 1, 1)]" }),
  // Shader model 6.6 has derivatives in compute shaders.
  ...Object.fromEntries(["WaveBasic", "Int64BufferAtomics"].flatMap((feature) => [
    [`ddx${feature}`, kernel(ID, "r[id.x] = ddx((float)id.x);", { before: `#pragma require ${feature}`, attribute: "[numthreads(4, 4, 1)]" })],
    [`sample${feature}`, kernel(ID, "r[id.x] = t.Sample(sampler_LinearClamp, id.xy / 8.0);", { before: `#pragma require ${feature}`, attribute: "[numthreads(4, 4, 1)]" })],
  ])),
  outSystemValue: kernel("out uint3 id : SV_DispatchThreadID", "id = 1; r[0] = 1;"),
  semanticMissing: kernel("uint3 id", "r[id.x] = 1;"),
  semanticMissingUnused: kernel(`${ID}, uint3 other`, "r[id.x] = 1;"),
  semanticUniform: kernel(`${ID}, uniform uint other`, "r[id.x] = other;"),
  semanticStruct: kernel("I i", "r[i.id.x] = 1;", { before: "struct I { uint3 id : SV_DispatchThreadID; };" }),
  semanticStructMissing: kernel("I i", "r[i.id.x] = i.b;", { before: "struct I { uint3 id : SV_DispatchThreadID; uint b; };" }),
  semanticVertex: kernel(`${ID}, uint a : SV_VertexID`, "r[id.x] = a;"),
  semanticPosition: kernel(`${ID}, float4 a : SV_Position`, "r[id.x] = a;"),
  semanticOwn: kernel(`${ID}, float4 a : TEXCOORD0`, "r[id.x] = a;"),
  semanticFloat: kernel("float3 id : SV_DispatchThreadID", "r[0] = id.x;"),
  outParameter: kernel(`${ID}, out float4 o : SV_Target`, "o = 1; r[id.x] = 1;"),
  returns: kernel(ID, "return 1;", { type: "float4" }),
  returnsSemantic: kernel(ID, "return 1;", { type: "float4", semantic: " : SV_Target" }),
  threadsMissing: kernel(ID, "r[id.x] = 1;", { attribute: "" }),
  threadsTooMany: kernel(ID, "r[id.x] = 1;", { attribute: "[numthreads(64, 64, 1)]" }),
  threadsZero: kernel(ID, "r[id.x] = 1;", { attribute: "[numthreads(0, 1, 1)]" }),
  threadsNegative: kernel(ID, "r[id.x] = 1;", { attribute: "[numthreads(-1, 1, 1)]" }),
  threadsTwo: kernel(ID, "r[id.x] = 1;", { attribute: "[numthreads(8, 8)]" }),
  threadsMacro: kernel(ID, "r[id.x] = 1;", { attribute: "[numthreads(SIZE, SIZE, 1)]", before: "#define SIZE 8" }),
  threadsConstant: kernel(ID, "r[id.x] = 1;", { attribute: "[numthreads(SIZE, SIZE, 1)]", before: "static const uint SIZE = 8;" }),
  threadsUppercase: kernel(ID, "r[id.x] = 1;", { attribute: "[NumThreads(8, 8, 1)]" }),
  threadsVariable: kernel(ID, "r[id.x] = 1;", { attribute: "[numthreads(n, 1, 1)]" }),
  threadsDeep: kernel(ID, "r[id.x] = 1;", { attribute: "[numthreads(1, 1, 65)]" }),
  semanticScalar: kernel("uint id : SV_DispatchThreadID", "r[id] = 1;"),
  semanticSigned: kernel("int2 id : SV_DispatchThreadID", "r[id.x] = 1;"),
  semanticLowercase: kernel("uint3 id : sv_dispatchthreadid", "r[id.x] = 1;"),
  semanticIndexVector: kernel(`${ID}, uint2 e : SV_GroupIndex`, "r[id.x] = e.x;"),
  returnsUnused: "#pragma kernel K\n[numthreads(1, 1, 1)] void K() { }\nfloat4 Other() { return 1; }\n",
  staticKernel: kernel(ID, "r[id.x] = 1;", { type: "static void" }),
  noFunction: "#pragma kernel K\nfloat4 v;\n",
  recursion: kernel(ID, "r[id.x] = F(id.x);", { before: "float F(uint a) { return a ? F(a - 1) : 0; }" }),
  threadsSpecial: kernel(ID, "r[id.x] = 1;", { attribute: "[numthreads(8.0, 1, 1)]" }),
  threadsPrototype: kernel(ID, "r[id.x] = 1;", { attribute: "", before: `[numthreads(1, 1, 1)] void K(${ID});` }),
  noBody: kernel(ID, "r[id.x] = F(id.x);", { before: "float F(uint a);" }),
  otherFunctionIndex: kernel(ID, "r[id.x] = 1;", { before: "float F() { float a[2] = { 1, 2 }; return a[2]; }" }),
  otherFunctionBreak: kernel(ID, "r[id.x] = 1;", { before: "void F() { break; }" }),
  otherFunctionName: kernel(ID, "r[id.x] = 1;", { before: "float F() { return nothere; }" }),
  otherFunctionSample: kernel(ID, "r[id.x] = 1;", { before: "float4 F() { return t.Sample(sampler_LinearClamp, v.xy); }" }),
  sampleInCalled: kernel(ID, "r[id.x] = F(id.xy);", { before: "float4 F(float2 uv) { return t.Sample(sampler_LinearClamp, uv); }" }),
  sampleLegacy: kernel(ID, "r[id.x] = tex2D(s2, id.xy / 8.0);", { before: "sampler2D s2;" }),
  groupSharedInitialized: kernel(ID, "r[id.x] = s;", { before: "groupshared float s = 1;" }),
};

const RAYS = `RaytracingAccelerationStructure a; Texture2D<float4> t; SamplerState sampler_LinearClamp; float4 v;
RWTexture2D<float4> w; struct P { float4 c; }; struct H { float2 b; };
`;
const generation = (body, before = "") => `#pragma max_recursion_depth 1\n${RAYS}${before}\n[shader("raygeneration")] void K()\n{\nuint2 id = DispatchRaysIndex().xy;\n${body}\n}\n[shader("miss")] void M(inout P p : SV_RayPayload) { p.c = 0; }\n`;
const TRACE = "RayDesc q; q.Origin = 0; q.Direction = float3(0, 0, 1); q.TMin = 0; q.TMax = 1; P p; p.c = 0;";

/** Ray tracing shaders, by name. */
export const RAY_CASES = {
  plain: generation("w[id] = 1;"),
  trace: generation(`${TRACE} TraceRay(a, 0, 0xff, 0, 1, 0, q, p); w[id] = p.c;`),
  tracePayloadMissing: generation(`${TRACE} TraceRay(a, 0, 0xff, 0, 1, 0, q); w[id] = p.c;`),
  rayQuery: generation(`${TRACE} RayQuery<RAY_FLAG_NONE> y; y.TraceRayInline(a, 0, 0xff, q); y.Proceed(); w[id] = y.CommittedStatus() == COMMITTED_TRIANGLE_HIT;`),
  typeError: generation("w[id] = nothere;"),
  ddx: generation("w[id] = ddx(w[id + 1]);"),
  sample: generation("w[id] = t.Sample(sampler_LinearClamp, w[id + 1].xy);"),
  ddxUnused: generation("float4 c = ddx(w[id + 1]); w[id] = 1;"),
  ddxUniform: generation("w[id] = ddx(v);"),
  sampleUnused: generation("float4 c = t.Sample(sampler_LinearClamp, w[id + 1].xy); w[id] = 1;"),
  sampleLevel: generation("w[id] = t.SampleLevel(sampler_LinearClamp, w[id + 1].xy, 0);"),
  clip: generation("clip(w[id + 1].x); w[id] = 1;"),
  discard: generation("discard;"),
  indexRange: generation("float b[2] = { 1, 2 }; w[id] = b[2];"),
  breakOutside: generation("w[id] = 1; break;"),
  recursion: generation("w[id] = F(id.x);", "float F(uint a) { return a ? F(a - 1) : 0; }"),
  noBody: generation("w[id] = F(id.x);", "float F(uint a);"),
  otherFunctionIndex: generation("w[id] = 1;", "float F() { float b[2] = { 1, 2 }; return b[2]; }"),
  otherFunctionName: generation("w[id] = 1;", "float F() { return nothere; }"),
  parameters: generation("w[id] = 1;").replace("void K()", "void K(uint2 other)"),
  returns: generation("w[id] = 1; return 1;").replace("void K()", "float4 K()"),
  missWithoutSemantic: generation("w[id] = 1;").replace("P p : SV_RayPayload", "P p"),
  missWithoutPayload: generation("w[id] = 1;").replace("inout P p : SV_RayPayload) { p.c = 0; }", ") { }"),
  missInPayload: generation("w[id] = 1;").replace("inout P p : SV_RayPayload) { p.c = 0; }", "in P p : SV_RayPayload) { }"),
  closestHit: `${generation("w[id] = 1;")}[shader("closesthit")] void C(inout P p : SV_RayPayload, H h : SV_IntersectionAttributes) { p.c = h.b.x; }\n`,
  closestHitAlone: `${generation("w[id] = 1;")}[shader("closesthit")] void C(inout P p : SV_RayPayload) { p.c = 1; }\n`,
  anyHitAlone: `${generation("w[id] = 1;")}[shader("anyhit")] void C(inout P p : SV_RayPayload) { p.c = 1; }\n`,
  callableAlone: `${generation("w[id] = 1;")}[shader("callable")] void C() { }\n`,
  missReturns: generation("w[id] = 1;").replace("void M", "float M").replace("p.c = 0;", "p.c = 0; return 1;"),
  missDdx: generation("w[id] = 1;").replace("p.c = 0;", "p.c = ddx(p.c);"),
  missSample: generation("w[id] = 1;").replace("p.c = 0;", "p.c = t.Sample(sampler_LinearClamp, p.c.xy);"),
  missClip: generation("w[id] = 1;").replace("p.c = 0;", "clip(p.c.x);"),
  missIndex: generation("w[id] = 1;").replace("p.c = 0;", "float b[2] = { 1, 2 }; p.c = b[2];"),
  shaderUnknown: generation("w[id] = 1;").replace("miss", "nothing"),
};
