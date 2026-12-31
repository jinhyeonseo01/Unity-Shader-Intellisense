// The functions of HLSL that do not work in every stage.

/** What each function works in, by the names that entry functions have for their stage. */
const WORKS_IN = new Map<string, readonly string[]>();
function define(names: string, stages: string) {
  for (const name of names.split(" ")) WORKS_IN.set(name, stages.split(" "));
}
define("GroupMemoryBarrier GroupMemoryBarrierWithGroupSync AllMemoryBarrier AllMemoryBarrierWithGroupSync DeviceMemoryBarrierWithGroupSync", "kernel");
define("TraceRay", "raygeneration miss closesthit");
define("CallShader", "raygeneration miss closesthit callable");
define("ReportHit", "intersection");
define("IgnoreHit AcceptHitAndEndSearch", "anyhit");
define("WorldRayOrigin WorldRayDirection RayTMin RayTCurrent RayFlags", "miss closesthit anyhit intersection");
define("ObjectRayOrigin ObjectRayDirection PrimitiveIndex InstanceIndex InstanceID HitKind ObjectToWorld3x4 ObjectToWorld4x3 WorldToObject3x4 WorldToObject4x3 ObjectToWorld WorldToObject", "closesthit anyhit intersection");

/** The stage as its users call it. */
export const stageTitle = (stage: string): string => (stage === "kernel" ? "compute" : stage);

/** The stages that the function works in, where `stage` is none of them. Null: it works there. */
export function worksOnlyIn(name: string, stage: string): readonly string[] | null {
  const stages = WORKS_IN.get(name);
  return stages && !stages.includes(stage) ? stages : null;
}

// The stages that were asked for what only the fragment stage has, and have none of it.
const NO_FRAGMENTS = new Set(["vertex", "hull", "domain", "geometry", "kernel", "raygeneration", "miss"]);
export const hasFragments = (stage: string): boolean => !NO_FRAGMENTS.has(stage);

// Ray tracing shaders are libraries: only DXC compiles them, and it takes a call of what a library does not define.
export const RAY_STAGES: readonly string[] = ["raygeneration", "intersection", "anyhit", "closesthit", "miss", "callable"];
export const isRayStage = (stage: string): boolean => RAY_STAGES.includes(stage);
/** What `[shader("...")]` takes. */
export const SHADER_NAMES: readonly string[] = ["compute", "vertex", "pixel", "hull", "domain", "geometry", ...RAY_STAGES];
