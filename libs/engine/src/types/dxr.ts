// DXR library intrinsics, inline ray query accessors and compiler-defined data.
// The same signatures drive return types, completion and signature help.
import { parseNumericTypeName, T, type Type } from "./type";

type Signature = { head: string; params: string[] };
type Entry = { result: Type; signature: Signature };

const makeType = (name: string): Type => parseNumericTypeName(name) ?? T.void;

function operation(name: string, result: string, params: string[] = []): Entry {
  return { result: makeType(result), signature: { head: result + " " + name, params } };
}

const functions = new Map<string, Entry>();
function intrinsic(result: string, names: string) {
  for (const name of names.split(" ")) functions.set(name, operation(name, result));
}

intrinsic("uint3", "DispatchRaysIndex DispatchRaysDimensions");
intrinsic("uint", "PrimitiveIndex GeometryIndex InstanceIndex InstanceID HitKind RayFlags");
intrinsic("float", "RayTMin RayTCurrent");
intrinsic("float3", "WorldRayOrigin WorldRayDirection ObjectRayOrigin ObjectRayDirection");
intrinsic("float3x4", "ObjectToWorld3x4 WorldToObject3x4 ObjectToWorld WorldToObject");
intrinsic("float4x3", "ObjectToWorld4x3 WorldToObject4x3");
intrinsic("void", "AcceptHitAndEndSearch IgnoreHit");
functions.set("TraceRay", operation("TraceRay", "void", [
  "RaytracingAccelerationStructure accelerationStructure", "uint rayFlags", "uint instanceInclusionMask",
  "uint rayContributionToHitGroupIndex", "uint multiplierForGeometryContributionToHitGroupIndex",
  "uint missShaderIndex", "RayDesc ray", "inout Payload payload",
]));
functions.set("ReportHit", operation("ReportHit", "bool", ["float t", "uint hitKind", "Attributes attributes"]));
functions.set("CallShader", operation("CallShader", "void", ["uint shaderIndex", "inout Parameter parameter"]));

export const dxrIntrinsics: ReadonlyMap<string, Entry> = functions;
export const dxrValueNames = new Set([
  "RAY_FLAG_NONE", "RAY_FLAG_FORCE_OPAQUE", "RAY_FLAG_FORCE_NON_OPAQUE",
  "RAY_FLAG_ACCEPT_FIRST_HIT_AND_END_SEARCH", "RAY_FLAG_SKIP_CLOSEST_HIT_SHADER",
  "RAY_FLAG_CULL_BACK_FACING_TRIANGLES", "RAY_FLAG_CULL_FRONT_FACING_TRIANGLES",
  "RAY_FLAG_CULL_OPAQUE", "RAY_FLAG_CULL_NON_OPAQUE", "RAY_FLAG_SKIP_TRIANGLES", "RAY_FLAG_SKIP_PROCEDURAL_PRIMITIVES",
  "HIT_KIND_TRIANGLE_FRONT_FACE", "HIT_KIND_TRIANGLE_BACK_FACE",
  "CANDIDATE_NON_OPAQUE_TRIANGLE", "CANDIDATE_PROCEDURAL_PRIMITIVE",
  "COMMITTED_NOTHING", "COMMITTED_TRIANGLE_HIT", "COMMITTED_PROCEDURAL_PRIMITIVE_HIT",
]);

export const dxrRecordFields: ReadonlyMap<string, ReadonlyMap<string, Type>> = new Map([
  ["RayDesc", new Map([["Origin", T.vector("float", 3)], ["TMin", T.scalar("float")],
    ["Direction", T.vector("float", 3)], ["TMax", T.scalar("float")]])],
  ["BuiltInTriangleIntersectionAttributes", new Map([["barycentrics", T.vector("float", 2)]])],
]);

const queries = new Map<string, Entry>();
function query(name: string, result: string, params: string[] = []) {
  queries.set(name, operation(name, result, params));
}

query("TraceRayInline", "void", [
  "RaytracingAccelerationStructure accelerationStructure", "uint rayFlags", "uint instanceInclusionMask", "RayDesc ray",
]);
query("Proceed", "bool");
query("Abort", "void");
query("CommitNonOpaqueTriangleHit", "void");
query("CommitProceduralPrimitiveHit", "void", ["float t"]);
query("CandidateType", "uint");
query("CommittedStatus", "uint");
query("CandidateProceduralPrimitiveNonOpaque", "bool");
query("CandidateTriangleRayT", "float");
query("CommittedRayT", "float");
query("RayFlags", "uint");
query("RayTMin", "float");
query("WorldRayOrigin", "float3");
query("WorldRayDirection", "float3");
for (const prefix of ["Candidate", "Committed"]) {
  for (const name of ["InstanceIndex", "InstanceID", "InstanceContributionToHitGroupIndex", "GeometryIndex", "PrimitiveIndex"]) {
    query(prefix + name, "uint");
  }
  for (const name of ["ObjectRayOrigin", "ObjectRayDirection"]) query(prefix + name, "float3");
  for (const name of ["ObjectToWorld", "WorldToObject"]) {
    query(prefix + name + "3x4", "float3x4");
    query(prefix + name + "4x3", "float4x3");
  }
  query(prefix + "TriangleBarycentrics", "float2");
  query(prefix + "TriangleFrontFace", "bool");
}

export const rayQueryMethods: ReadonlyMap<string, Entry> = queries;
