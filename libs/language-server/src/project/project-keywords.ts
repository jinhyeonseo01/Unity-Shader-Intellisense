import { isUnifiedRayTracingShader } from "@clerin/shader-engine/unit/file-kind";
import { HARDWARE_RAY_TRACING_PROFILE } from "@clerin/shader-engine/unit/unified-ray-tracing";
import type { UnityProject } from "../protocol";

/** The profile tokens of a file, over those of the project unless others are given. */
export function projectKeywords(project: UnityProject, fileId: string, keywords = project.rendering.keywords): string[] {
  return isUnifiedRayTracingShader(fileId) && project.unifiedRayTracingBackend === "hardware"
    ? [...keywords, HARDWARE_RAY_TRACING_PROFILE] : keywords;
}
