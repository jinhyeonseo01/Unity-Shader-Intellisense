import { SourceFile } from "../text/source-file";

export const COMPUTE_RAYGEN_HEADER = "Packages/com.unity.render-pipelines.core/Runtime/UnifiedRayTracing/Compute/ComputeRaygenShader.hlsl";
export const COMPUTE_RAYGEN_PROLOGUE = "<unity>/UnifiedRTComputePrologue.hlsl";
export const COMPUTE_RAYGEN_EPILOGUE = "<unity>/UnifiedRTComputeEpilogue.hlsl";

const prologue = new SourceFile(COMPUTE_RAYGEN_PROLOGUE, "#define UNIFIED_RT_BACKEND_COMPUTE\n");
const epilogue = new SourceFile(COMPUTE_RAYGEN_EPILOGUE, '#include_with_pragmas "' + COMPUTE_RAYGEN_HEADER + '"\n');

/** Matches the order of the Core importer's compute template without moving source offsets. */
export function unifiedComputeSegments(file: SourceFile) {
  return [{ file: prologue }, { file }, { file: epilogue }];
}
