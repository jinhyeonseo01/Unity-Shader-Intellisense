// The ShaderLab keywords that start an item in each kind of block. The parser
// reads a command's arguments up to the end of its line or the next of these
// words, so render state written on one line (`ZTest Always ZWrite Off Cull
// Off`) splits into its commands. Unity reads ShaderLab keywords and values
// without regard to case (`FallBack`, `Pass replace`, `ZClip false` compile).

export type ShaderLabContext =
  | "shader"
  | "category"
  | "subShader"
  | "pass"
  | "stencil"
  | "material"
  | "setTexture"
  | "fog"
  | "bindChannels";

/** A keyword in a block: its spelling in Unity's documentation, and the kind of block its `{ }` holds, if any. */
export type ShaderLabCommand = { name: string; block?: ShaderLabContext };

// Render state and the fixed-function commands of the Built-in pipeline, valid
// in a SubShader (for all its passes) and in a Pass.
const RENDER_STATE: readonly ShaderLabCommand[] = [
  { name: "Cull" },
  { name: "ZWrite" },
  { name: "ZTest" },
  { name: "ZClip" },
  { name: "Blend" },
  { name: "BlendOp" },
  { name: "ColorMask" },
  { name: "Offset" },
  { name: "AlphaToMask" },
  { name: "Conservative" },
  { name: "Stencil", block: "stencil" },
  { name: "Lighting" },
  { name: "SeparateSpecular" },
  { name: "ColorMaterial" },
  { name: "AlphaTest" },
  { name: "Material", block: "material" },
  { name: "SetTexture", block: "setTexture" },
  { name: "Fog", block: "fog" },
  { name: "BindChannels", block: "bindChannels" },
];

const SUBSHADER_SETTINGS: readonly ShaderLabCommand[] = [{ name: "Tags" }, { name: "LOD" }, ...RENDER_STATE];

export const SHADERLAB_COMMANDS: Readonly<Record<ShaderLabContext, readonly ShaderLabCommand[]>> = {
  shader: [
    { name: "Properties" },
    { name: "SubShader" },
    { name: "Category" },
    { name: "Fallback" },
    { name: "CustomEditor" },
    { name: "CustomEditorForRenderPipeline" },
    { name: "Dependency" },
  ],
  // A Category applies its settings to the SubShaders inside it.
  category: [{ name: "SubShader" }, ...SUBSHADER_SETTINGS],
  subShader: [{ name: "PackageRequirements" }, { name: "Pass" }, { name: "UsePass" }, { name: "GrabPass" }, ...SUBSHADER_SETTINGS],
  // URP writes `LOD` in passes too (post-processing shaders), and Unity compiles them.
  pass: [{ name: "Name" }, { name: "Tags" }, { name: "LOD" }, { name: "PackageRequirements" }, ...RENDER_STATE],
  stencil: ["Ref", "ReadMask", "WriteMask", "Comp", "Pass", "Fail", "ZFail", "CompFront", "PassFront", "FailFront", "ZFailFront", "CompBack", "PassBack", "FailBack", "ZFailBack"].map((name) => ({ name })),
  material: ["Diffuse", "Ambient", "Specular", "Shininess", "Emission"].map((name) => ({ name })),
  setTexture: ["Combine", "ConstantColor", "Matrix"].map((name) => ({ name })),
  fog: ["Mode", "Color", "Density", "Range"].map((name) => ({ name })),
  bindChannels: [{ name: "Bind" }],
};

const BY_CONTEXT = new Map(
  (Object.keys(SHADERLAB_COMMANDS) as ShaderLabContext[]).map((context) => [
    context,
    new Map(SHADERLAB_COMMANDS[context].map((command) => [command.name.toLowerCase(), command])),
  ]),
);

/** The keyword `word` starts in a block of `context`, matched without regard to case. */
export function shaderLabCommand(context: ShaderLabContext, word: string): ShaderLabCommand | undefined {
  return BY_CONTEXT.get(context)?.get(word.toLowerCase());
}
