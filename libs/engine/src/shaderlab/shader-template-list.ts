// The templates of the editor's "New Shader", apart from their text
// (shader-templates.ts), so that a client can list them without it.

/** `group`: the pipeline a shader draws with, or what else it is for. */
export const SHADER_TEMPLATES = [
  { id: "shader-urp-unlit", extension: "shader", group: "urp" },
  { id: "shader-urp-lit", extension: "shader", group: "urp" },
  { id: "shader-urp-simplelit", extension: "shader", group: "urp" },
  { id: "shader-urp-fullscreen-blit", extension: "shader", group: "urp" },
  { id: "shader-urp-ugui-image", extension: "shader", group: "urp" },
  { id: "shader-urp-particles-unlit", extension: "shader", group: "urp" },
  { id: "shader-urp-unlit-split", extension: "shader", group: "urp" },
  { id: "shader-urp-lit-split", extension: "shader", group: "urp" },
  // No surface shader: Unity 6000.7 warns about each and is the last version that has them.
  { id: "shader-builtin-unlit", extension: "shader", group: "builtin" },
  { id: "shader-builtin-diffuse", extension: "shader", group: "builtin" },
  { id: "shader-builtin-image-effect", extension: "shader", group: "builtin" },
  { id: "raytrace-camera-rays", extension: "raytrace", group: "rayTracing" },
  { id: "shader-ray-hit", extension: "shader", group: "rayTracing" },
  { id: "urtshader-ray-query", extension: "urtshader", group: "rayTracing" },
  { id: "compute-rwtexture-kernel", extension: "compute", group: "other" },
  { id: "hlsl-shadergraph-custom-function", extension: "hlsl", group: "other" },
  { id: "hlsl-urp-include", extension: "hlsl", group: "other" },
  { id: "cginc-legacy-include", extension: "cginc", group: "other" },
] as const;
export type ShaderTemplateId = (typeof SHADER_TEMPLATES)[number]["id"];
