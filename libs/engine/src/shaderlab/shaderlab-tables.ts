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

type PropertyArgumentSlot = "value" | "number" | "factor" | "operation" | "target" | ",";

export type ShaderLabCommand = {
  name: string;
  block?: ShaderLabContext;
  propertyArgumentForms?: readonly (readonly PropertyArgumentSlot[])[];
};

const SINGLE_PROPERTY = [["value"]] as const;
const BLEND_ARGUMENTS = ["factor", "factor", ",", "factor", "factor"] as const;
const BLEND_OP_ARGUMENTS = ["operation", ",", "operation"] as const;

// The lexical grammars color these commands and the values on the rest of their line.
const INLINE_RENDER_STATE: readonly ShaderLabCommand[] = [
  { name: "Cull", propertyArgumentForms: SINGLE_PROPERTY },
  { name: "ZWrite", propertyArgumentForms: SINGLE_PROPERTY },
  { name: "ZTest", propertyArgumentForms: SINGLE_PROPERTY },
  { name: "ZClip", propertyArgumentForms: SINGLE_PROPERTY },
  { name: "Blend", propertyArgumentForms: [BLEND_ARGUMENTS, ["target", ...BLEND_ARGUMENTS]] },
  { name: "BlendOp", propertyArgumentForms: [BLEND_OP_ARGUMENTS, ["target", ...BLEND_OP_ARGUMENTS]] },
  { name: "ColorMask", propertyArgumentForms: SINGLE_PROPERTY },
  { name: "Offset", propertyArgumentForms: [["number", ",", "number"]] },
  { name: "AlphaToMask", propertyArgumentForms: SINGLE_PROPERTY },
  { name: "Conservative", propertyArgumentForms: SINGLE_PROPERTY },
];

// Render state and fixed-function commands can apply to a Pass or an entire SubShader.
const RENDER_STATE: readonly ShaderLabCommand[] = [
  ...INLINE_RENDER_STATE,
  { name: "Stencil", block: "stencil" },
  { name: "Lighting" },
  { name: "Color", propertyArgumentForms: SINGLE_PROPERTY },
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
  stencil: ["Ref", "ReadMask", "WriteMask", "Comp", "Pass", "Fail", "ZFail", "CompFront", "PassFront", "FailFront", "ZFailFront",
    "CompBack", "PassBack", "FailBack", "ZFailBack"].map((name) => ({ name, propertyArgumentForms: SINGLE_PROPERTY })),
  material: ["Diffuse", "Ambient", "Specular", "Shininess", "Emission"].map((name) => ({ name })),
  setTexture: ["Combine", "ConstantColor", "Matrix"].map((name) => ({ name })),
  fog: [{ name: "Mode" }, { name: "Color", propertyArgumentForms: SINGLE_PROPERTY }, { name: "Density" }, { name: "Range" }],
  bindChannels: [{ name: "Bind" }],
};

export const RENDER_STATE_COMMANDS = INLINE_RENDER_STATE.map(({ name }) => name);
export const STENCIL_COMMANDS = SHADERLAB_COMMANDS.stencil.map(({ name }) => name);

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
const TOGGLES = ["On", "Off", "True", "False"];
const BLEND_FACTORS = ["Zero", "One", "DstColor", "SrcColor", "OneMinusDstColor", "SrcAlpha",
  "OneMinusSrcColor", "DstAlpha", "OneMinusDstAlpha", "SrcAlphaSaturate", "OneMinusSrcAlpha"];
const BLEND_OPS = ["Add", "Sub", "RevSub", "Min", "Max", "LogicalClear", "LogicalSet", "LogicalCopy",
  "LogicalCopyInverted", "LogicalNoop", "LogicalInvert", "LogicalAnd", "LogicalNand", "LogicalOr", "LogicalNor",
  "LogicalXor", "LogicalEquiv", "LogicalAndReverse", "LogicalAndInverted", "LogicalOrReverse", "LogicalOrInverted",
  "Multiply", "Screen", "Overlay", "Darken", "Lighten", "ColorDodge", "ColorBurn", "HardLight", "SoftLight",
  "Difference", "Exclusion", "HSLHue", "HSLSaturation", "HSLColor", "HSLLuminosity"];
const STENCIL_OPS = ["Keep", "Zero", "Replace", "IncrSat", "DecrSat", "Invert", "IncrWrap", "DecrWrap"];

/** A property can occupy a value slot once the preceding arguments match a form of the command. */
export function shaderLabAllowsPropertyReference(command: ShaderLabCommand, preceding: readonly { text: string; property: string | null }[]): boolean {
  return command.propertyArgumentForms?.some((form) => {
    const slot = form[preceding.length];
    if (!slot || slot === "," || slot === "target") return false;
    return preceding.every((argument, index) => {
      const prior = form[index];
      if (prior === ",") return argument.text === ",";
      if (prior === "target") return /^\d+$/.test(argument.text);
      if (prior === "value" || argument.property !== null) return true;
      if (prior === "number") return /^-?(?:\d+\.?\d*|\.\d+)$/.test(argument.text);
      const values = prior === "factor" ? BLEND_FACTORS : BLEND_OPS;
      return values.some((value) => value.toLowerCase() === argument.text.toLowerCase());
    });
  }) ?? false;
}

const VALUES: Record<string, readonly string[]> = {
  cull: ["Off", "Front", "Back"], zwrite: TOGGLES, zclip: TOGGLES, alphatomask: TOGGLES, conservative: TOGGLES,
  lighting: TOGGLES, separatespecular: TOGGLES, ztest: ["Disabled", "Off", ...COMPARISONS], fallback: ["Off"],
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

/** The page of Unity's manual on each command. What it does is in data/builtin-descriptions.json, under `ShaderLab <command>`. */
export const SHADERLAB_PAGES: Readonly<Record<string, string>> = {
  Shader: "SL-Shader",
  Properties: "SL-Properties",
  SubShader: "SL-SubShader",
  Category: "SL-Category",
  Pass: "SL-Pass",
  Tags: "SL-SubShaderTags",
  Name: "SL-Name",
  LOD: "SL-ShaderLOD",
  UsePass: "SL-UsePass",
  GrabPass: "SL-GrabPass",
  Fallback: "SL-Fallback",
  CustomEditor: "SL-CustomEditor",
  CustomEditorForRenderPipeline: "SL-CustomEditorForRenderPipeline",
  Dependency: "SL-Shader",
  PackageRequirements: "SL-PackageRequirements",
  HLSLPROGRAM: "SL-ShaderPrograms",
  HLSLINCLUDE: "SL-ShaderPrograms",
  CGPROGRAM: "SL-ShaderPrograms",
  CGINCLUDE: "SL-ShaderPrograms",
  Cull: "SL-Cull",
  ZTest: "SL-ZTest",
  ZWrite: "SL-ZWrite",
  ZClip: "SL-ZClip",
  Blend: "SL-Blend",
  BlendOp: "SL-BlendOp",
  ColorMask: "SL-ColorMask",
  Offset: "SL-Offset",
  AlphaToMask: "SL-AlphaToMask",
  Conservative: "SL-Conservative",
  Stencil: "SL-Stencil",
  Lighting: "SL-Pass",
  Color: "SL-Pass",
  Material: "SL-Material",
  SetTexture: "SL-SetTexture",
  Fog: "SL-Fog",
  BindChannels: "SL-BindChannels",
};
