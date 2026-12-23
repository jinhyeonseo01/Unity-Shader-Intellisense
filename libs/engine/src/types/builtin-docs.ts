// What the HLSL intrinsics and object methods do, in a sentence of our own
// each, and the page of Microsoft's reference that describes them.

/** `name name: text`. A name stands on one line only. */
const INTRINSICS = `
abs: The absolute value of each component.
saturate: Clamps each component to the range 0 to 1.
sin: The sine of each component, an angle in radians.
cos: The cosine of each component, an angle in radians.
tan: The tangent of each component, an angle in radians.
asin: The arcsine of each component, in radians from -π/2 to π/2. The input has to be from -1 to 1.
acos: The arccosine of each component, in radians from 0 to π. The input has to be from -1 to 1.
atan: The arctangent of each component, in radians from -π/2 to π/2.
atan2: The angle of the point (x, y) from the positive x axis, in radians from -π to π. Unlike atan(y / x), it tells all four quadrants apart.
sinh: The hyperbolic sine of each component.
cosh: The hyperbolic cosine of each component.
tanh: The hyperbolic tangent of each component, always between -1 and 1.
sincos: Writes the sine of x to s and its cosine to c.
exp: e raised to the power of each component.
exp2: 2 raised to the power of each component.
log: The natural (base e) logarithm of each component. NaN for a negative input, negative infinity for 0.
log2: The base 2 logarithm of each component. NaN for a negative input, negative infinity for 0.
log10: The base 10 logarithm of each component. NaN for a negative input, negative infinity for 0.
pow: x raised to the power y. The result is NaN when x is negative.
sqrt: The square root of each component.
rsqrt: One divided by the square root of each component.
rcp: A fast approximation of one divided by each component.
frac: The part of each component after the decimal point, x - floor(x): from 0 up to 1, also for a negative input.
floor: The largest whole number that is not greater than x, per component.
ceil: The smallest whole number that is not less than x, per component.
round: The whole number nearest to x, per component. Halfway cases go to the even one.
trunc: Drops the part after the decimal point, rounding each component toward zero.
fmod: The remainder of x / y, with the sign of x.
modf: Splits x into its fraction, which is returned, and its whole part, which goes to ip. Both have the sign of x.
frexp: Splits x into a mantissa, which is returned, and a power of two, which goes to exp.
ldexp: x multiplied by 2 to the power exp.
radians: Converts degrees to radians.
degrees: Converts radians to degrees.
sign: -1 for a negative component, 0 for zero and 1 for a positive one.
min: The smaller of x and y, per component.
max: The larger of x and y, per component.
clamp: Limits x to the range from min to max, per component.
step: 1 where x is greater than or equal to y, else 0. The edge is the first argument.
smoothstep: 0 below min, 1 above max and a smooth S-shaped curve between them.
lerp: Blends from x to y: x + s * (y - x). s is not clamped, so values outside 0 to 1 go past the ends.
mad: mvalue * avalue + bvalue, per component.
fma: a * b + c in double precision, rounded once.
select: Picks a where cond is true and b where it is false, per component.
any: True when at least one component is not zero.
all: True when every component is not zero.
isnan: True for the components that are not a number (NaN).
isinf: True for the components that are positive or negative infinity.
isfinite: True for the components that are neither infinite nor NaN.
noise: Perlin noise from -1 to 1. Only texture shaders of old shader models support it.
dot: The dot product of two vectors: the sum of the products of their components. For unit vectors, the cosine of the angle between them.
cross: The cross product of two 3D vectors: a vector perpendicular to both.
length: The length of the vector.
distance: The distance between two points.
normalize: The vector scaled to length 1. The result is undefined for a vector of length 0.
reflect: The direction i reflected about the normal n: i - 2 * dot(i, n) * n. n should have length 1.
refract: The direction i bent at a surface with the normal n, where eta is the ratio of the indices of refraction. 0 for total internal reflection.
faceforward: n, or -n when it points the same way as i: a normal that faces the viewer.
determinant: The determinant of a square matrix.
transpose: The matrix with its rows and columns swapped.
mul: Matrix multiplication. A vector is a row vector as the first argument and a column vector as the second. Two vectors give their dot product.
dst: The distance vector (1, src0.y * src1.y, src0.z, src1.w), used for light attenuation.
lit: Blinn-Phong lighting coefficients: (ambient, diffuse, specular, 1).
ddx: How much the value changes to the next pixel in screen x. Pixel shaders only.
ddy: How much the value changes to the next pixel in screen y. Pixel shaders only.
ddx_coarse: The change in screen x at low precision: one value for each 2x2 block of pixels.
ddy_coarse: The change in screen y at low precision: one value for each 2x2 block of pixels.
ddx_fine: The change in screen x at high precision: its own value for each row of a 2x2 block of pixels.
ddy_fine: The change in screen y at high precision: its own value for each column of a 2x2 block of pixels.
fwidth: abs(ddx(x)) + abs(ddy(x)): roughly how much the value changes across a pixel, as used for antialiased edges.
clip: Discards the pixel when any component is less than zero.
countbits: The number of bits that are 1, per component.
reversebits: The bits in the opposite order, per component.
firstbithigh: The position of the highest bit that is 1, counted from the lowest bit. -1 when there is none.
firstbitlow: The position of the lowest bit that is 1. -1 when there is none.
asfloat: Reads the same bits as a float, without converting the value.
asint: Reads the same bits as an int, without converting the value.
asuint: Reads the same bits as a uint, without converting the value. With three arguments, splits a double into its low and high 32 bits.
asdouble: Makes a double from its low and high 32 bits.
f16tof32: Converts the half-precision float in the low 16 bits to a float.
f32tof16: Converts a float to half precision, in the low 16 bits of the result.
D3DCOLORtoUBYTE4: Reorders and scales a D3DCOLOR vector to integer components, for hardware without UBYTE4.
msad4: Compares a 4-byte reference with eight bytes of the source and adds the four masked sums of absolute differences to accum.
tex1D tex2D tex3D texCUBE: Samples the texture. The mip level comes from how fast the coordinate changes on the screen, or from ddx and ddy when given.
tex1Dlod tex2Dlod tex3Dlod texCUBElod: Samples the mip level in t.w. Works outside pixel shaders too.
tex1Dbias tex2Dbias tex3Dbias texCUBEbias: Samples the texture with t.w added to the mip level.
tex1Dproj tex2Dproj tex3Dproj texCUBEproj: Samples the texture after dividing the coordinate by t.w, for projected textures.
tex1Dgrad tex2Dgrad tex3Dgrad texCUBEgrad: Samples the texture with the mip level that the given derivatives of the coordinate lead to.
EvaluateAttributeAtSample: Interpolates the pixel shader input at a sample of the pixel.
EvaluateAttributeCentroid: Interpolates the pixel shader input at the centroid of the covered samples.
EvaluateAttributeSnapped: Interpolates the pixel shader input at an offset from the pixel center, on a 16x16 grid.
GetRenderTargetSampleCount: The number of samples of the render target.
GetRenderTargetSamplePosition: Where a sample lies in the pixel, from its center.
CheckAccessFullyMapped: Whether all the memory a tiled resource access read was mapped, from its status value.
ProcessTriTessFactorsAvg: Rounded tessellation factors for a triangle patch, the inside one from the average of the edges.
ProcessTriTessFactorsMax: Rounded tessellation factors for a triangle patch, the inside one from the largest of the edges.
ProcessTriTessFactorsMin: Rounded tessellation factors for a triangle patch, the inside one from the smallest of the edges.
ProcessQuadTessFactorsAvg: Rounded tessellation factors for a quad patch, the inside ones from the average of all edges.
ProcessQuadTessFactorsMax: Rounded tessellation factors for a quad patch, the inside ones from the largest of all edges.
ProcessQuadTessFactorsMin: Rounded tessellation factors for a quad patch, the inside ones from the smallest of all edges.
Process2DQuadTessFactorsAvg: Rounded tessellation factors for a quad patch, each inside one from the average of the edges of its direction.
Process2DQuadTessFactorsMax: Rounded tessellation factors for a quad patch, each inside one from the larger of the edges of its direction.
Process2DQuadTessFactorsMin: Rounded tessellation factors for a quad patch, each inside one from the smaller of the edges of its direction.
ProcessIsolineTessFactors: Rounded tessellation factors for an isoline patch.
GroupMemoryBarrier: Waits until the group's accesses to groupshared memory so far are finished, so later reads see the writes.
GroupMemoryBarrierWithGroupSync: Waits until the group's accesses to groupshared memory are finished and every thread of the group got here.
DeviceMemoryBarrier: Waits until the group's accesses to buffers and textures so far are finished, so later reads see the writes.
DeviceMemoryBarrierWithGroupSync: Waits until the group's accesses to buffers and textures are finished and every thread of the group got here.
AllMemoryBarrier: Waits until the group's accesses to groupshared memory, buffers and textures so far are finished, so later reads see the writes.
AllMemoryBarrierWithGroupSync: Waits until the group's accesses to any memory are finished and every thread of the group got here.
InterlockedAdd: Adds value to dest in one atomic step. original_value gets what dest was before.
InterlockedMin: Sets dest to the smaller of dest and value in one atomic step. original_value gets what dest was before.
InterlockedMax: Sets dest to the larger of dest and value in one atomic step. original_value gets what dest was before.
InterlockedAnd: Sets dest to the bitwise and of dest and value in one atomic step. original_value gets what dest was before.
InterlockedOr: Sets dest to the bitwise or of dest and value in one atomic step. original_value gets what dest was before.
InterlockedXor: Sets dest to the bitwise exclusive or of dest and value in one atomic step. original_value gets what dest was before.
InterlockedExchange: Sets dest to value in one atomic step. original_value gets what dest was before.
InterlockedCompareExchange: Sets dest to value when it equals compare_value, in one atomic step. original_value gets what dest was before.
InterlockedCompareStore: Sets dest to value when it equals compare_value, in one atomic step.
abort: Ends the draw or dispatch call that is running.
errorf: Sends an error message to the graphics debug layer.
printf: Sends a message to the graphics debug layer.
WaveGetLaneCount: The number of lanes in a wave on this GPU.
WaveGetLaneIndex: The index of this lane in its wave.
WaveIsFirstLane: True only in the active lane with the smallest index.
WaveActiveAnyTrue: True when the expression is true in any active lane of the wave.
WaveActiveAllTrue: True when the expression is true in every active lane of the wave.
WaveActiveBallot: A bit mask of the active lanes of the wave where the expression is true.
WaveActiveCountBits: The number of active lanes of the wave where the expression is true.
WaveActiveSum: The sum of the value over the active lanes of the wave.
WaveActiveProduct: The product of the value over the active lanes of the wave.
WaveActiveMin: The smallest value among the active lanes of the wave.
WaveActiveMax: The largest value among the active lanes of the wave.
WaveActiveBitAnd: The bitwise and of the value over the active lanes of the wave.
WaveActiveBitOr: The bitwise or of the value over the active lanes of the wave.
WaveActiveBitXor: The bitwise exclusive or of the value over the active lanes of the wave.
WavePrefixCountBits: The number of active lanes with a smaller index where the expression is true.
WavePrefixSum: The sum of the value over the active lanes with a smaller index.
WavePrefixProduct: The product of the value over the active lanes with a smaller index.
WaveReadLaneFirst: The value in the active lane with the smallest index.
WaveReadLaneAt: The value in the lane with the given index.
QuadReadAcrossX: The value in the other lane of the 2x2 quad in x.
QuadReadAcrossY: The value in the other lane of the 2x2 quad in y.
QuadReadAcrossDiagonal: The value in the diagonally opposite lane of the 2x2 quad.
QuadReadLaneAt: The value in the lane of the 2x2 quad with the given index, from 0 to 3.
TraceRay: Sends a ray into the acceleration structure. The hit and miss shaders it runs read and write the payload.
ReportHit: Reports a hit from an intersection shader. True when the hit was accepted.
CallShader: Runs a callable shader with the given index.
AcceptHitAndEndSearch: Accepts the current hit from an any-hit shader and stops looking for closer ones.
IgnoreHit: Rejects the current hit from an any-hit shader and goes on with the search.
DispatchRaysIndex: The position of this ray in the grid of rays that was dispatched.
DispatchRaysDimensions: The size of the grid of rays that was dispatched.
WorldRayOrigin: The origin of the ray in world space.
WorldRayDirection: The direction of the ray in world space.
ObjectRayOrigin: The origin of the ray in the space of the object that was hit.
ObjectRayDirection: The direction of the ray in the space of the object that was hit.
RayTMin: Where the ray starts, as a distance along its direction.
RayTCurrent: Where the ray ends now, as a distance along its direction: in a hit shader, the hit.
RayFlags: The flags the ray was traced with.
InstanceIndex: The index of the instance in the acceleration structure.
InstanceID: The ID that the application gave the instance.
GeometryIndex: The index of the geometry in its acceleration structure.
PrimitiveIndex: The index of the triangle or procedural primitive in its geometry.
HitKind: The kind of the hit: the front or back face of a triangle, or the value given to ReportHit.
ObjectToWorld3x4 ObjectToWorld4x3: The matrix from object space to world space.
WorldToObject3x4 WorldToObject4x3: The matrix from world space to object space.
`;

const METHODS = `
Sample: Samples the texture. The mip level comes from how fast the coordinate changes on the screen, so it needs a pixel shader.
SampleBias: Samples the texture with bias added to the mip level.
SampleLevel: Samples the given mip level. Works in every shader stage.
SampleGrad: Samples the texture with the mip level that the given derivatives of the coordinate lead to.
SampleCmp: Compares the texels with compareValue and filters the results, as for shadow maps: 0 to 1.
SampleCmpLevelZero: SampleCmp on mip level 0. Works in every shader stage.
Load: Reads one element at a whole-number position, without filtering.
Load2 Load3 Load4: Reads that many 32-bit values from a byte address, which has to be a multiple of 4.
Store Store2 Store3 Store4: Writes that many 32-bit values to a byte address, which has to be a multiple of 4.
Gather GatherRed: The red components of the four texels that bilinear filtering would use.
GatherGreen: The green components of the four texels that bilinear filtering would use.
GatherBlue: The blue components of the four texels that bilinear filtering would use.
GatherAlpha: The alpha components of the four texels that bilinear filtering would use.
GetDimensions: Writes the size of the resource to its arguments.
GetSamplePosition: Where a sample lies in the pixel, from its center.
CalculateLevelOfDetail: The mip level that Sample would use, limited to those the texture has.
CalculateLevelOfDetailUnclamped: The mip level that Sample would use, not limited to those the texture has.
Append: Adds a value to the end of the buffer.
Consume: Takes a value from the end of the buffer.
IncrementCounter: Adds one to the buffer's hidden counter and returns what it was before.
DecrementCounter: Takes one from the buffer's hidden counter and returns what it is then.
TraceRayInline: Starts a ray query. Proceed runs it.
Proceed: Goes on with the ray query. False when the search is over.
Abort: Ends the ray query.
CommitNonOpaqueTriangleHit: Accepts the candidate triangle as the closest hit so far.
CommitProceduralPrimitiveHit: Accepts a hit at t on the candidate procedural primitive.
CandidateType: Whether the candidate is a triangle or a procedural primitive.
CommittedStatus: Whether something was hit, and whether a triangle or a procedural primitive.
CandidateProceduralPrimitiveNonOpaque: True when the candidate procedural primitive is not opaque.
CandidateTriangleRayT: The distance along the ray to the candidate triangle.
CommittedRayT: The distance along the ray to the closest hit so far.
CandidateTriangleBarycentrics CommittedTriangleBarycentrics: Where the ray meets the triangle, as the weights of its second and third corner.
CandidateTriangleFrontFace CommittedTriangleFrontFace: True when the ray meets the front of the triangle.
CandidateInstanceContributionToHitGroupIndex CommittedInstanceContributionToHitGroupIndex: The hit group offset that the application gave the instance.
`;

function read(table: string): Map<string, string> {
  return new Map(table.trim().split("\n").flatMap((line) => {
    const colon = line.indexOf(":");
    return line.slice(0, colon).split(" ").map((name): [string, string] => [name, line.slice(colon + 2)]);
  }));
}

const intrinsics = read(INTRINSICS);
const methods = read(METHODS);

/** What the intrinsic does; undefined for a name that is none. */
export const intrinsicDoc = (name: string): string | undefined => intrinsics.get(name);

/** What the method of a builtin object does. A RayQuery has the values of a ray for its candidate and its committed hit. */
export const methodDoc = (name: string): string | undefined =>
  methods.get(name) ?? intrinsics.get(name.replace(/^(?:Candidate|Committed)(?=.)/, "")) ?? intrinsics.get(name);

const REFERENCE = "https://learn.microsoft.com/windows/win32/direct3dhlsl/";
// The pages whose names are not made as the others' are.
const PAGES: Record<string, string> = {
  WaveActiveAnyTrue: "waveanytrue", WaveActiveAllTrue: "wavealltrue", WaveActiveBallot: "waveballot", WaveReadLaneFirst: "wavereadfirstlane",
  WaveActiveBitAnd: "waveallbitand", WaveActiveBitOr: "waveallbitor", WaveActiveBitXor: "waveallbitxor", WaveActiveMax: "waveallmax", WaveActiveMin: "waveallmin",
  WaveActiveProduct: "waveallproduct", WaveActiveSum: "waveallsum", WavePrefixCountBits: "waveprefixcountbytes", QuadReadAcrossX: "quadswapx", QuadReadAcrossY: "quadswapy",
};
const PLAIN_PAGE = /^(?:abort|asdouble|CheckAccessFullyMapped|countbits|dst|errorf|printf|Evaluate\w+|f16tof32|f32tof16|firstbit\w+|\w*MemoryBarrier\w*|Interlocked\w+|mad|Process\w+|rcp|reversebits|Wave\w+|Quad\w+)$/;
/** Ray tracing is described elsewhere, and `select` has no page. */
const NO_PAGE = /^(?:select|TraceRay|ReportHit|CallShader|AcceptHit\w+|IgnoreHit|DispatchRays\w+|\w*Ray(?:Origin|Direction)|RayT\w+|RayFlags|\w+Index|InstanceID|HitKind|ObjectToWorld\w+|WorldToObject\w+)$/;

/** The page of Microsoft's reference that describes the intrinsic. */
export function intrinsicPage(name: string): string | null {
  if (!intrinsics.has(name) || (NO_PAGE.test(name) && name !== "WaveGetLaneIndex")) return null;
  const plain = name.toLowerCase().replace(/_/g, "-");
  return REFERENCE + (PAGES[name] ?? (PLAIN_PAGE.test(name) || /^dd[xy]_/.test(name) ? plain : `dx-graphics-hlsl-${plain}`));
}
