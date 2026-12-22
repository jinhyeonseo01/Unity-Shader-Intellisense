// Where a document is analyzed and under what: the shader and pass whose code
// it is read in, the platform and the project settings, the material, and the
// pass's keyword groups with the layer that decides each. It reads the state
// and changes nothing.
import { passKey } from "@clerin/shader-engine/unit/unity-pass-unit";
import { isWholeFileProgram } from "@clerin/shader-engine/unit/package-units";
import { unifiedRayTracingBackend } from "@clerin/shader-engine/unit/unified-ray-tracing";
import type { DocumentContext } from "../project/project-analyses";
import { URP_PACKAGE } from "../project/rendering-settings";
import type { ShaderContext } from "../protocol";
import { groupContext, previewOwner } from "./keywords";

/** What Unity calls a program without passes. */
function programLabel(fileId: string, keywords: readonly string[]): string {
  if (/\.urtshader$/i.test(fileId)) return unifiedRayTracingBackend(keywords) === "hardware" ? "RayTracingShader" : "ComputeShader";
  return /\.raytrace$/i.test(fileId) ? "RayTracingShader" : "ComputeShader";
}

export async function shaderContext(context: DocumentContext, line: number, current = () => true): Promise<ShaderContext> {
  const { project, service, profiles, fileId, profile, chosen, revision } = context;
  let shader: string | null = null;
  let pass: string | null = null;
  let passLines: ShaderContext["passLines"] = null;
  if (fileId.toLowerCase().endsWith(".shader")) {
    shader = fileId;
    const at = await service.passAt(fileId, line + 1, profile);
    pass = at?.label ?? null;
    const lines = at && (await service.programPasses(fileId)).find((candidate) => passKey(candidate) === passKey(at))?.lines;
    passLines = lines ? [lines[0] - 1, lines[1] - 1] : null;
  } else if (/\.(?:raytrace|urtshader)$/i.test(fileId)) {
    shader = fileId;
    pass = programLabel(fileId, profile.keywords);
  } else if (profile.host && isWholeFileProgram(profile.host.shader)) {
    shader = profile.host.shader;
    pass = programLabel(shader, profile.keywords);
  } else if (profile.host) {
    // The host shader's own pass list supplies the display label.
    const { shader: hostShader, pass: hostPass } = profile.host;
    shader = hostShader;
    const host = await service.analysisHost(hostShader, { keywords: profile.keywords, host: null });
    pass = (host && hostPass && host.choices.find((choice) => passKey(choice) === passKey(hostPass))?.label) || null;
  }
  const owner = previewOwner(context);
  const environment = profiles.environment(owner);
  const layers = profiles.layers(owner);
  const declared = current() ? await service.passKeywords(fileId, line + 1, profile, current) : null;
  const overlaps = (options: readonly string[], others: readonly string[]) => options.some((option) => others.includes(option));
  const keywords = (declared?.groups ?? []).map(groupContext(context, owner, declared?.passName ?? null));
  const cursorKeywords = current() ? await service.requiredKeywords(fileId, { line: line + 1, col: 1 }, profile, current) : null;
  const isHeader = shader !== fileId;
  return {
    file: fileId,
    revision,
    project: {
      root: project.root,
      editorVersion: project.editorVersion,
      editorFound: project.editorPath !== null,
      urpVersion: project.packages?.find((unityPackage) => unityPackage.name === URP_PACKAGE)?.version ?? null,
      standalone: project.standalone !== undefined,
    },
    shader,
    pass,
    passLines,
    host: !isHeader ? null : chosen === "unavailable" ? "chosen-unavailable" : chosen ? "chosen" : profile.host ? "auto" : null,
    material: profiles.material(owner),
    keywords,
    otherSelections: layers.selections.filter(({ options }) => !keywords.some((group) => overlaps(options, group.options))),
    environment: environment.items,
    changes: layers.selections.length + environment.items.length,
    ...(cursorKeywords?.length ? { cursorKeywords } : {}),
    platform: environment.platform,
    rendering: {
      source: project.rendering.source,
      quality: environment.quality,
      pipelineAsset: environment.pipelineAsset,
      notice: project.rendering.notice,
    },
  };
}
