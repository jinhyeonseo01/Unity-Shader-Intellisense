// Where a document is analyzed and under what: the shader and pass whose code
// it is read in, the platform and the project settings, the material, and the
// pass's keyword groups with the layer that decides each. It reads the state
// and changes nothing.
import { pathToFileURL } from "node:url";
import { keywordGroupValue } from "@clerin/shader-engine/profile/keyword-layers";
import { passKey } from "@clerin/shader-engine/unit/unity-pass-unit";
import { unifiedRayTracingBackend } from "@clerin/shader-engine/unit/unified-ray-tracing";
import type { DocumentContext } from "../project/project-analyses";
import { URP_PACKAGE } from "../project/rendering-settings";
import type { KeywordGroupContext, ShaderContext } from "../protocol";

export async function shaderContext(context: DocumentContext, line: number, current = () => true): Promise<ShaderContext> {
  const { project, files, service, profiles, fileId, profile, chosen, revision } = context;
  let shader: string | null = null;
  let pass: string | null = null;
  let passLines: ShaderContext["passLines"] = null;
  if (fileId.toLowerCase().endsWith(".shader")) {
    shader = fileId;
    const at = await service.passAt(fileId, line + 1, profile);
    pass = at?.label ?? null;
    const lines = at && (await service.programPasses(fileId)).find((candidate) => passKey(candidate) === passKey(at))?.lines;
    passLines = lines ? [lines[0] - 1, lines[1] - 1] : null;
  } else if (fileId.toLowerCase().endsWith(".urtshader")) {
    shader = fileId;
    pass = unifiedRayTracingBackend(profile.keywords) === "hardware" ? "RayTracingShader" : "ComputeShader";
  } else if (fileId.toLowerCase().endsWith(".raytrace")) {
    shader = fileId;
    pass = "RayTracingShader";
  } else if (profile.host) {
    // The host shader's own pass list supplies the display label.
    const { shader: hostShader, pass: hostPass } = profile.host;
    shader = hostShader;
    const host = await service.analysisHost(hostShader, { keywords: profile.keywords, host: null });
    pass = (host && hostPass && host.choices.find((choice) => passKey(choice) === passKey(hostPass))?.label) || null;
  }
  // Only a .shader has a preview of its own; anything else is under the project's.
  const owner = shader?.toLowerCase().endsWith(".shader") ? shader : null;
  const environment = profiles.environment(owner);
  const layers = profiles.layers(owner);
  const declared = current() ? await service.passKeywords(fileId, line + 1, profile, current) : null;
  const passName = owner && declared?.pass
    ? (await service.programPasses(owner)).find((candidate) => passKey(candidate) === passKey(declared.pass!))?.passName ?? null : null;
  const overlaps = (options: readonly string[], others: readonly string[]) => options.some((option) => others.includes(option));
  const groups = declared?.groups ?? [];
  const keywords = groups.map(({ directive, kind, options, fileId: declaredIn, line: declaredAt }): KeywordGroupContext => {
    const declaredPath = files.pathOf(declaredIn);
    return {
      directive, kind, options, ...keywordGroupValue({ options }, layers, passName),
      declared: { uri: declaredPath && pathToFileURL(declaredPath).href, fileId: declaredIn, line: declaredAt - 1 },
      previewed: layers.selections.some((selection) => overlaps(selection.options, options)),
    };
  });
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
    },
    shader,
    pass,
    passLines,
    host: !isHeader ? null : chosen === "unavailable" ? "chosen-unavailable" : chosen ? "chosen" : profile.host ? "auto" : null,
    material: profiles.material(owner),
    keywords,
    otherSelections: layers.selections.filter(({ options }) => !groups.some((group) => overlaps(options, group.options))),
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
