// Where a document is analyzed and under what: the shader and pass whose code
// it is read in, the platform and the project settings, the material, and the
// pass's keyword groups with the layer that decides each. It reads the state
// and changes nothing.
import { isShaderFile } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import { keywordReasons } from "@clerin/shader-engine/profile/environment-reasons";
import { passKey, unityPassKindOf } from "@clerin/shader-engine/unit/unity-pass-unit";
import { isUnifiedRayTracingShader, isWholeFileProgram } from "@clerin/shader-engine/unit/file-kind";
import { unifiedRayTracingBackend } from "@clerin/shader-engine/unit/unified-ray-tracing";
import type { DocumentContext } from "../project/project-analyses";
import { URP_PACKAGE } from "../project/rendering-settings";
import { packageOf } from "../project/unity-packages";
import { unmeasuredVersions } from "../project/urp-source";
import { keywordsOf, type ShaderContext } from "../protocol";
import { fileConditions, groupContext, previewOwner } from "./keywords";

/** What Unity calls a program without passes. */
function programLabel(fileId: string, keywords: readonly string[]): string {
  if (isUnifiedRayTracingShader(fileId)) return unifiedRayTracingBackend(keywords) === "hardware" ? "RayTracingShader" : "ComputeShader";
  return /\.raytrace$/i.test(fileId) ? "RayTracingShader" : "ComputeShader";
}

export async function shaderContext(context: DocumentContext, line: number, current = () => true): Promise<ShaderContext> {
  const { project, service, profiles, fileId, profile, hostSource, revision } = context;
  let shader: string | null = null;
  let pass: string | null = null;
  let passLines: ShaderContext["passLines"] = null;
  if (isShaderFile(fileId)) {
    shader = fileId;
    const at = await service.passAt(fileId, line + 1, profile);
    pass = at?.label ?? null;
    const lines = at && (await service.programPasses(fileId)).find((candidate) => passKey(candidate) === passKey(at))?.lines;
    passLines = lines ? [lines[0] - 1, lines[1] - 1] : null;
  } else if (isWholeFileProgram(fileId) || (profile.host && isWholeFileProgram(profile.host.shader))) {
    shader = isWholeFileProgram(fileId) ? fileId : profile.host!.shader;
    const kernel = await service.passAt(shader, 1, { ...profile, host: profile.host?.shader === shader ? profile.host : null });
    pass = kernel?.label ?? programLabel(shader, profile.keywords);
  } else if (profile.host) {
    // The host shader's own pass list supplies the display label.
    const { shader: hostShader, pass: hostPass } = profile.host;
    shader = hostShader;
    const host = await service.analysisHost(hostShader, { keywords: profile.keywords, host: null });
    pass = (host && hostPass && host.choices.find((choice) => passKey(choice) === passKey(hostPass))?.label) || null;
  }
  const owner = previewOwner(context);
  const environment = profiles.environment();
  const layers = profiles.layers(owner);
  const declared = current() ? await service.passKeywords(fileId, line + 1, profile, current) : null;
  const passName = declared?.passName ?? null;
  const reasonsOf = environment.environment && keywordReasons(environment.environment, environment.platform.id, unityPassKindOf(passName), profiles.urp);
  const keywords = (declared?.groups ?? []).map(groupContext(context, owner, passName)).map((group) => {
    const { value, source } = group.applied;
    const decides = source === "environment" || (source === "default" && value === null);
    return { ...group, reasons: reasonsOf && decides ? reasonsOf(keywordsOf(group), value) : [] };
  });
  const cursorKeywords = current() ? await service.requiredKeywords(fileId, { line: line + 1, col: 1 }, profile, current) : null;
  const defines = profiles.defines(fileId);
  const conditions = current() ? await fileConditions(context, line, defines, current) : [];
  const isHeader = shader !== fileId;
  return {
    file: fileId,
    revision,
    project: {
      root: project.root,
      editorVersion: project.editorVersion,
      editorFound: project.editorPath !== null,
      urpVersion: packageOf(project, URP_PACKAGE)?.version ?? null,
      standalone: project.standalone !== undefined,
      unopened: project.unopened === true,
      unmeasured: unmeasuredVersions(project),
    },
    shader,
    pass,
    passLines,
    host: !isHeader || (hostSource === "auto" && !profile.host) ? null : hostSource,
    material: owner === null ? null : profiles.materials.material(owner),
    keywords,
    selections: [...layers.selections],
    conditions,
    environment: environment.items,
    changes: layers.selections.length + environment.items.length + Object.keys(defines).length,
    ...(cursorKeywords?.length ? { cursorKeywords } : {}),
    platform: environment.platform,
    rendering: {
      source: profiles.rendering.source,
      quality: environment.quality,
      pipelineAsset: environment.pipelineAsset,
      notice: profiles.rendering.notice,
      connected: profiles.connected,
    },
  };
}
