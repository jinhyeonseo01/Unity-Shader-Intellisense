// Where a document is analyzed, for the extension's status bar: the shader
// and pass whose code it is read in, the platform, and the project settings
// its keywords come from.
import { passKey } from "@clerin/shader-engine/unit/unity-pass-unit";
import { unifiedRayTracingBackend } from "@clerin/shader-engine/unit/unified-ray-tracing";
import type { DocumentContext } from "../project/project-analyses";
import { URP_PACKAGE } from "../project/rendering-settings";
import type { ShaderContext } from "../protocol";

export async function shaderContext({ project, service, fileId, profile }: DocumentContext, line: number, current = () => true): Promise<ShaderContext> {
  let shader: string | null = null;
  let pass: string | null = null;
  if (fileId.endsWith(".shader")) {
    shader = fileId;
    pass = (await service.passAt(fileId, line + 1, profile))?.label ?? null;
  } else if (fileId.toLowerCase().endsWith(".urtshader")) {
    shader = fileId;
    pass = unifiedRayTracingBackend(profile.keywords) === "hardware" ? "RayTracingShader" : "ComputeShader";
  } else if (fileId.toLowerCase().endsWith(".raytrace")) {
    shader = fileId;
    pass = "RayTracingShader";
  } else if (profile.host) {
    // A header is analyzed in a pass of the shader picked to host it; the shader's own pass list names it.
    const { shader: hostShader, pass: hostPass } = profile.host;
    shader = hostShader;
    const host = await service.analysisHost(hostShader, { keywords: profile.keywords, host: null });
    pass = (host && hostPass && host.choices.find((choice) => passKey(choice) === passKey(hostPass))?.label) || null;
  }
  const { rendering } = project;
  const cursorKeywords = current() ? await service.requiredKeywords(fileId, { line: line + 1, col: 1 }, profile, current) : null;
  return {
    project: {
      root: project.root,
      editorVersion: project.editorVersion,
      editorFound: project.editorPath !== null,
      urpVersion: project.packages?.find((unityPackage) => unityPackage.name === URP_PACKAGE)?.version ?? null,
    },
    shader,
    pass,
    ...(cursorKeywords?.length ? { cursorKeywords } : {}),
    platform: rendering.platform,
    rendering: {
      source: rendering.source,
      quality: rendering.quality === null ? null : (rendering.qualityLevels[rendering.quality] ?? null),
      pipelineAsset: rendering.pipelineAsset,
      notice: rendering.notice,
    },
  };
}
