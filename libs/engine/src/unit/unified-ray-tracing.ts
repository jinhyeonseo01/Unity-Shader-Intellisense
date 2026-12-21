import { SourceFile } from "../text/source-file";

export type UnifiedRayTracingBackend = "compute" | "hardware";

const core = "Packages/com.unity.render-pipelines.core/Runtime/UnifiedRayTracing/";
export const UNIFIED_RT_RAYGEN_HEADERS: Readonly<Record<UnifiedRayTracingBackend, string>> = {
  compute: core + "Compute/ComputeRaygenShader.hlsl",
  hardware: core + "Hardware/HardwareRaygenShader.hlsl",
};

export const HARDWARE_RAY_TRACING_PROFILE = "@raytracing:hardware";

export function unifiedRayTracingBackend(keywords: readonly string[]): UnifiedRayTracingBackend {
  return keywords.includes(HARDWARE_RAY_TRACING_PROFILE) ? "hardware" : "compute";
}

function createWrapper(backend: UnifiedRayTracingBackend) {
  const path = "<unity>/UnifiedRT-" + backend;
  return {
    prologue: new SourceFile(path + "-before.hlsl", "#define UNIFIED_RT_BACKEND_" + backend.toUpperCase() + "\n"),
    epilogue: new SourceFile(path + "-after.hlsl", '#include_with_pragmas "' + UNIFIED_RT_RAYGEN_HEADERS[backend] + '"\n'),
  };
}

const wrappers = { compute: createWrapper("compute"), hardware: createWrapper("hardware") };

export function unifiedRayTracingEpilogueId(backend: UnifiedRayTracingBackend): string {
  return wrappers[backend].epilogue.fileId;
}

/** Matches the Core importer without moving the user's source offsets. */
export function unifiedRayTracingSegments(file: SourceFile, backend: UnifiedRayTracingBackend) {
  const { prologue, epilogue } = wrappers[backend];
  return [{ file: prologue }, { file }, { file: epilogue }];
}
