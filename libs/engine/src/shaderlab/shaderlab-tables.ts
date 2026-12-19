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

const COMPARISONS = ["Never", "Less", "Equal", "LEqual", "Greater", "NotEqual", "GEqual", "Always"];
const TOGGLES = ["On", "Off"];
const BLEND_FACTORS = ["Zero", "One", "DstColor", "SrcColor", "OneMinusDstColor", "SrcAlpha",
  "OneMinusSrcColor", "DstAlpha", "OneMinusDstAlpha", "SrcAlphaSaturate", "OneMinusSrcAlpha"];
const BLEND_OPS = ["Add", "Sub", "RevSub", "Min", "Max", "LogicalClear", "LogicalSet", "LogicalCopy",
  "LogicalCopyInverted", "LogicalNoop", "LogicalInvert", "LogicalAnd", "LogicalNand", "LogicalOr", "LogicalNor",
  "LogicalXor", "LogicalEquiv", "LogicalAndReverse", "LogicalAndInverted", "LogicalOrReverse", "LogicalOrInverted",
  "Multiply", "Screen", "Overlay", "Darken", "Lighten", "ColorDodge", "ColorBurn", "HardLight", "SoftLight",
  "Difference", "Exclusion", "HSLHue", "HSLSaturation", "HSLColor", "HSLLuminosity"];
const STENCIL_OPS = ["Keep", "Zero", "Replace", "IncrSat", "DecrSat", "Invert", "IncrWrap", "DecrWrap"];
const VALUES: Record<string, readonly string[]> = {
  cull: ["Off", "Front", "Back"], zwrite: TOGGLES, zclip: TOGGLES, alphatomask: TOGGLES, conservative: TOGGLES,
  lighting: TOGGLES, separatespecular: TOGGLES, ztest: COMPARISONS, fallback: ["Off"],
  colormask: ["0", "R", "G", "B", "A", "RG", "RB", "RA", "GB", "GA", "BA", "RGB", "RGA", "RBA", "GBA", "RGBA"],
  mode: ["Off", "Global", "Linear", "Exp", "Exp2"],
};

export function shaderLabValues(context: ShaderLabContext, command: string, args: readonly string[]): readonly string[] {
  if (command === "blend" || command === "blendop") {
    const factors = /^\d+$/.test(args[0] ?? "") ? args.slice(1) : args;
    if (command === "blendop") return factors.length === 0 || (factors.length === 2 && factors[1] === ",") ? BLEND_OPS : [];
    if (!factors.length) return ["Off", ...BLEND_FACTORS];
    if (factors[0].toLowerCase() === "off") return [];
    return factors.length === 1 || (factors[2] === "," && factors.length < 5) ? BLEND_FACTORS : [];
  }
  if (args.length) return [];
  if (context === "stencil") {
    if (/^comp(?:front|back)?$/.test(command)) return COMPARISONS;
    if (/^(?:pass|fail|zfail)(?:front|back)?$/.test(command)) return STENCIL_OPS;
  }
  return VALUES[command] ?? [];
}

export const SUBSHADER_TAGS: Readonly<Record<string, readonly string[]>> = {
  RenderPipeline: ["UniversalPipeline", "HDRenderPipeline"],
  RenderType: ["Opaque", "Transparent", "TransparentCutout", "Background", "Overlay", "TreeOpaque", "TreeTransparentCutout"],
  Queue: ["Background", "Geometry", "AlphaTest", "Transparent", "Overlay"],
  DisableBatching: ["True", "False", "LODFading"],
  ForceNoShadowCasting: ["True", "False"], IgnoreProjector: ["True", "False"],
  CanUseSpriteAtlas: ["True", "False"], PreviewType: ["Sphere", "Plane", "Skybox"],
};

export const PASS_TAGS: Readonly<Record<string, readonly string[]>> = {
  LightMode: ["SRPDefaultUnlit", "UniversalForward", "UniversalForwardOnly", "UniversalGBuffer", "ShadowCaster", "DepthOnly",
    "DepthNormals", "DepthNormalsOnly", "Meta", "Universal2D", "MotionVectors", "XRMotionVectors", "ForwardBase", "ForwardAdd",
    "Deferred", "Vertex", "VertexLM", "VertexLMRGBM"],
  PassFlags: ["OnlyDirectional"], RequireOptions: ["SoftVegetation"],
};
