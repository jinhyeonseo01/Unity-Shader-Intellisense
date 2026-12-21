import { HARDWARE_RAY_TRACING_PROFILE } from "@clerin/shader-engine/unit/unified-ray-tracing";
import type { UnityProject } from "../protocol";

export function projectKeywords(project: UnityProject, fileId: string): string[] {
  const keywords = project.rendering.keywords;
  return fileId.toLowerCase().endsWith(".urtshader") && project.unifiedRayTracingBackend === "hardware"
    ? [...keywords, HARDWARE_RAY_TRACING_PROFILE] : keywords;
}
