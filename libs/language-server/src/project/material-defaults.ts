// The keywords of a material the project does not hold: a new one, or one with
// a usual setting of a URP shader's inspector.
import { layeredKeywords } from "@clerin/shader-engine/profile/keyword-layers";
import { urpPresets, type UrpPresetId } from "@clerin/shader-engine/profile/urp-presets";
import { newMaterialKeywords } from "@clerin/shader-engine/shaderlab/property-keywords";
import { isShaderFile, parseShaderLab } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import { SourceFile } from "@clerin/shader-engine/text/source-file";
import type { MaterialOrigin, UnityProject } from "../protocol";
import { projectKeywords } from "./project-keywords";
import { URP_PACKAGE } from "./rendering-settings";
import { packageOf } from "./unity-packages";

export type MaterialDefaults = { keywords: string[]; origin: MaterialOrigin };

const presetsOf = (project: UnityProject, shader: string) => {
  const version = packageOf(project, URP_PACKAGE)?.version;
  const found = version === undefined ? null : urpPresets(shader, version);
  return found && { ...found, exact: found.version === version };
};

/** The presets a shader has besides that of a new material. */
export function materialPresets(project: UnityProject, shader: string): UrpPresetId[] {
  const ids = Object.keys(presetsOf(project, shader)?.presets ?? {}) as UrpPresetId[];
  return ids.filter((id) => id !== "default");
}

export function presetMaterial(project: UnityProject, shader: string, id: UrpPresetId): MaterialDefaults | null {
  const found = presetsOf(project, shader);
  const keywords = found?.presets[id];
  return found && keywords ? { keywords, origin: { kind: "urp", version: found.version, exact: found.exact } } : null;
}

/** A new material of the shader with this text. Its own drawers decide, but where URP's inspector was measured. */
export function newMaterial(project: UnityProject, file: SourceFile): MaterialDefaults {
  const measured = presetMaterial(project, file.fileId, "default");
  if (measured) return measured;
  // Most shaders have no drawer with a keyword and need no parse for it.
  const parsed = /\[\s*(?:Toggle|MaterialToggle|KeywordEnum)|CustomEditor/.test(file.text) ? parseShaderLab(file) : null;
  return {
    keywords: parsed ? newMaterialKeywords(parsed) : [],
    origin: { kind: "drawers", customEditor: parsed?.customEditors.at(-1)?.className ?? null },
  };
}

/** The profile tokens a file is indexed under: the project's, and a new material's for a .shader. */
export function indexKeywords(project: UnityProject, file: SourceFile): string[] {
  const environment = projectKeywords(project, file.fileId);
  const material = isShaderFile(file.fileId) ? newMaterial(project, file).keywords : [];
  return material.length ? layeredKeywords({ environment, material, selections: [] }) : environment;
}
