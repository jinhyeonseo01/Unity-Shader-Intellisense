// New shaders from the templates of the editor's "New Shader", which Unity
// compiles: a start that has the passes a shader of the pipeline needs.
import fs from "node:fs";
import path from "node:path";
import { SHADER_TEMPLATES, type ShaderTemplateId } from "@clerin/shader-engine/shaderlab/shader-template-list";
import { buildShaderTemplateFiles } from "@clerin/shader-engine/shaderlab/shader-templates";
import { isShaderFile, parseShaderLab } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import { SourceFile } from "@clerin/shader-engine/text/source-file";
import type { OpenedProject } from "./opened-project";
import type { CreatedFiles, TemplateFile, TemplateKind } from "./types";

const ABOUT: Record<ShaderTemplateId, string> = {
  "shader-urp-unlit": "texture and color without lighting",
  "shader-urp-lit": "physically based lighting with normal map, shadows and global illumination",
  "shader-urp-simplelit": "Blinn-Phong lighting, cheaper than Lit",
  "shader-urp-fullscreen-blit": "a post effect over the whole screen",
  "shader-urp-ugui-image": "a uGUI image with masks and clipping",
  "shader-urp-particles-unlit": "vertex color, blend modes, fog and soft particles",
  "shader-urp-unlit-split": "shader-urp-unlit with a file for each pass, as URP has it",
  "shader-urp-lit-split": "shader-urp-lit with a file for each pass, as URP has it",
  "shader-builtin-unlit": "texture and color without lighting",
  "shader-builtin-diffuse": "a pass for each light, ambient light and shadows",
  "shader-builtin-image-effect": "a post effect over the whole screen",
  "raytrace-camera-rays": "a ray for each pixel of the camera, and what one that hits nothing sees",
  "shader-ray-hit": "a material with a closest hit shader for those rays",
  "urtshader-ray-query": "rays on ray tracing hardware, or in a compute shader without it",
  "compute-rwtexture-kernel": "a kernel that writes a texture",
  "hlsl-shadergraph-custom-function": "a function for the Custom Function node of Shader Graph",
  "hlsl-urp-include": "functions to include in shaders of URP",
  "cginc-legacy-include": "functions to include in shaders of the Built-in pipeline",
};

const passesOf = ({ fileName, source }: TemplateFile): string[] =>
  (isShaderFile(fileName) ? parseShaderLab(new SourceFile(fileName, source)).subShaders : []).flatMap(({ passes }) => passes.flatMap(({ name }) => (name ? [name] : [])));

export function templateKinds(): TemplateKind[] {
  return SHADER_TEMPLATES.map(({ id, extension, group }) => ({ id, extension, group, about: ABOUT[id], passes: templateFiles(id).flatMap(passesOf) }));
}

/** `fileName`: of the first file; the others are named after it. */
export function templateFiles(kind: ShaderTemplateId, fileName?: string): TemplateFile[] {
  const { extension } = SHADER_TEMPLATES.find(({ id }) => id === kind)!;
  return buildShaderTemplateFiles(fileName ?? `New.${extension}`, kind);
}

/** Writes the files of a template next to each other. Files that are there already are never written over. */
export function createFromTemplate(opened: OpenedProject, { id, extension }: TemplateKind, file: string): CreatedFiles {
  const { files } = opened;
  const target = opened.locate(file);
  const none = (why: string): CreatedFiles => ({ created: [], why });
  if (path.extname(target) !== `.${extension}`) return none(`the name of a file of ${id} ends in .${extension}`);
  const folder = path.dirname(target);
  const made = templateFiles(id, path.basename(target)).map(({ fileName, source }) => ({ at: path.join(folder, fileName), source }));
  const ids = made.map(({ at }) => files.fileIdOf(at));
  if (ids.some((each) => each === null || files.readOnly(each))) return none(`${file} is not in a folder of the project that its user can change`);
  const there = made.findIndex(({ at }) => fs.existsSync(at));
  if (there >= 0) return none(`${ids[there]} is there already`);
  fs.mkdirSync(folder, { recursive: true });
  for (const { at, source } of made) fs.writeFileSync(at, source, { flag: "wx" });
  return { created: ids as string[], why: null };
}
