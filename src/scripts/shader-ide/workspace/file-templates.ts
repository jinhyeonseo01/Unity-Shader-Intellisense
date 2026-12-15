const INDENT = "    ";

export type WorkspaceFileTemplateId =
  | "hlsl-urp-include"
  | "hlsl-shadergraph-custom-function"
  | "hlsli-shared-include"
  | "shader-urp-unlit"
  | "shader-urp-unlit-split"
  | "shader-urp-lit"
  | "shader-urp-lit-split"
  | "shader-urp-simplelit"
  | "shader-urp-ugui-image"
  | "shader-urp-fullscreen-blit"
  | "shader-urp-particles-unlit"
  | "urtshader-unified-rt"
  | "compute-rwtexture-kernel"
  | "cginc-legacy-include"
  | "txt-empty";

export type WorkspaceFileTemplateDefinition = {
  id: WorkspaceFileTemplateId;
  extension: string;
  defaultFileName: string;
};

const WORKSPACE_FILE_TEMPLATE_DEFINITIONS: readonly WorkspaceFileTemplateDefinition[] = [
  {
    id: "shader-urp-unlit",
    extension: "shader",
    defaultFileName: "NewUnlit.shader",
  },
  {
    id: "shader-urp-unlit-split",
    extension: "shader",
    defaultFileName: "CustomUnlit.shader",
  },
  {
    id: "shader-urp-lit",
    extension: "shader",
    defaultFileName: "NewLit.shader",
  },
  {
    id: "shader-urp-lit-split",
    extension: "shader",
    defaultFileName: "CustomLit.shader",
  },
  {
    id: "shader-urp-simplelit",
    extension: "shader",
    defaultFileName: "NewSimpleLit.shader",
  },
  {
    id: "shader-urp-fullscreen-blit",
    extension: "shader",
    defaultFileName: "FullscreenBlit.shader",
  },
  {
    id: "shader-urp-ugui-image",
    extension: "shader",
    defaultFileName: "CanvasImage.shader",
  },
  {
    id: "shader-urp-particles-unlit",
    extension: "shader",
    defaultFileName: "ParticlesUnlit.shader",
  },
  {
    id: "hlsl-shadergraph-custom-function",
    extension: "hlsl",
    defaultFileName: "ShaderGraphCustomFunction.hlsl",
  },
  {
    id: "hlsl-urp-include",
    extension: "hlsl",
    defaultFileName: "LightingHelpers.hlsl",
  },
  {
    id: "compute-rwtexture-kernel",
    extension: "compute",
    defaultFileName: "NewComputeKernel.compute",
  },
  {
    id: "urtshader-unified-rt",
    extension: "urtshader",
    defaultFileName: "NewRayTracingShader.urtshader",
  },
  {
    id: "hlsli-shared-include",
    extension: "hlsli",
    defaultFileName: "SharedLighting.hlsli",
  },
  {
    id: "cginc-legacy-include",
    extension: "cginc",
    defaultFileName: "LegacyLighting.cginc",
  },
  {
    id: "txt-empty",
    extension: "txt",
    defaultFileName: "Notes.txt",
  },
] as const;

const DEFAULT_TEMPLATE_BY_EXTENSION = new Map<string, WorkspaceFileTemplateId>([
  ["shader", "shader-urp-unlit"],
  ["urtshader", "urtshader-unified-rt"],
  ["hlsl", "hlsl-urp-include"],
  ["hlsli", "hlsli-shared-include"],
  ["cginc", "cginc-legacy-include"],
  ["compute", "compute-rwtexture-kernel"],
  ["txt", "txt-empty"],
]);

const WORKSPACE_FILE_TEMPLATE_BY_ID = new Map<WorkspaceFileTemplateId, WorkspaceFileTemplateDefinition>(
  WORKSPACE_FILE_TEMPLATE_DEFINITIONS.map((definition) => [definition.id, definition]),
);

function trimExtension(fileName: string): string {
  const normalized = String(fileName || "").trim();
  const index = normalized.lastIndexOf(".");
  if (index <= 0) return normalized || "NewFile";
  return normalized.slice(0, index) || "NewFile";
}

function resolveExtension(fileName: string): string {
  const normalized = String(fileName || "").trim();
  const index = normalized.lastIndexOf(".");
  if (index < 0 || index >= normalized.length - 1) return "";
  return normalized.slice(index + 1).toLowerCase();
}

function sanitizeSymbolName(raw: string): string {
  const collapsed = String(raw || "")
    .replace(/[^A-Za-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (!collapsed) return "NewFile";
  if (/^[0-9]/.test(collapsed)) return `F_${collapsed}`;
  return collapsed;
}

function sanitizeWorkspaceStem(raw: string): string {
  const collapsed = String(raw || "")
    .trim()
    .replace(/[\\/]+/g, "_")
    .replace(/[^A-Za-z0-9._-]+/g, "_");
  return collapsed || "NewFile";
}

function toIncludeGuard(fileName: string, suffix = "HLSLI"): string {
  const stem = sanitizeSymbolName(trimExtension(fileName));
  return `${stem.toUpperCase()}_${suffix}`;
}

function toShaderPathName(fileName: string, prefix: string): string {
  const stem = sanitizeSymbolName(trimExtension(fileName));
  return `${prefix}/${stem}`;
}

const URP = "Packages/com.unity.render-pipelines.universal";

// Indents each non-empty line of a block written from column 0.
function indentBlock(text: string, depth: number): string {
  const pad = INDENT.repeat(depth);
  return text.split("\n").map((line) => (line ? `${pad}${line}` : line)).join("\n");
}

function guardedInclude(fileName: string, body: string): string {
  const guard = toIncludeGuard(fileName, "HLSL");
  return `#ifndef ${guard}\n#define ${guard}\n\n${body}\n#endif // ${guard}\n`;
}

type ShaderPass = {
  name: string;
  /** LightMode; a pass without one is drawn as SRPDefaultUnlit. */
  lightMode?: string;
  state?: string;
  pragmas: string;
  body: string;
  /** After the body, like GBufferOutputFormat.hlsl in URP's GBuffer passes. */
  tail?: string;
};

type ShaderLayout = {
  shaderName: string;
  properties: string;
  subShaderTags: string;
  /** HLSLINCLUDE: code every pass of the single-file templates shares. */
  shared?: string;
  passes: ShaderPass[];
  notes: string;
};

function buildShaderSource(layout: ShaderLayout): string {
  const pass = (p: ShaderPass): string => {
    const head = [`Name "${p.name}"`];
    if (p.lightMode) head.push(`Tags { "LightMode" = "${p.lightMode}" }`);
    if (p.state) head.push(p.state);
    const program = [p.pragmas, p.body, p.tail].filter(Boolean).join("\n\n");
    return `Pass\n{\n${indentBlock(head.join("\n"), 1)}\n\n${INDENT}HLSLPROGRAM\n${indentBlock(program, 1)}\n${INDENT}ENDHLSL\n}`;
  };
  const sub = [`Tags { ${layout.subShaderTags} }`];
  if (layout.shared) sub.push(`HLSLINCLUDE\n${layout.shared}\nENDHLSL`);
  sub.push(...layout.passes.map(pass));
  sub.push(layout.notes);
  return `Shader "${layout.shaderName}"
{
${INDENT}Properties
${INDENT}{
${indentBlock(layout.properties, 2)}
${INDENT}}

${INDENT}SubShader
${INDENT}{
${indentBlock(sub.join("\n\n"), 2)}
${INDENT}}

${INDENT}Fallback "Hidden/Universal Render Pipeline/FallbackError"
}
`;
}

// The files of a split template: the .shader keeps the pass declarations and
// includes, next to it, one input file for the material and one file per pass,
// like URP Lit.shader with LitInput.hlsl, LitForwardPass.hlsl and LitGBufferPass.hlsl.
function splitFileName(fileName: string, suffix: string): string {
  return `${sanitizeWorkspaceStem(trimExtension(fileName))}${suffix}.hlsl`;
}

const includeLine = (path: string): string => `#include "${path}"`;

// ---------------------------------------------------------------------------
// Unlit: Forward (SRPDefaultUnlit) + GBuffer, like URP Unlit.shader.

const UNLIT_PROPERTIES = `[MainTexture] _BaseMap("Base Map", 2D) = "white" {}
[MainColor] _BaseColor("Base Color", Color) = (1, 1, 1, 1)
[Toggle(_ALPHATEST_ON)] _AlphaClip("Alpha Clip", Float) = 0
_Cutoff("Alpha Cutoff", Range(0.0, 1.0)) = 0.5`;

const UNLIT_INPUT = `${includeLine(`${URP}/ShaderLibrary/Core.hlsl`)}

// The material owns its textures, like URP Shaders/UnlitInput.hlsl: the package
// passes (DepthOnlyPass.hlsl and the others) call SampleBaseMap below.
TEXTURE2D(_BaseMap);
SAMPLER(sampler_BaseMap);

// Every material property except textures goes in UnityPerMaterial (SRP Batcher).
CBUFFER_START(UnityPerMaterial)
    float4 _BaseMap_ST;
    half4 _BaseColor;
    half _Cutoff;
CBUFFER_END

half4 SampleBaseMap(float2 uv)
{
    return SAMPLE_TEXTURE2D(_BaseMap, sampler_BaseMap, uv);
}
`;

const UNLIT_FORWARD_PASS = `${includeLine(`${URP}/ShaderLibrary/DistanceFog.hlsl`)}

struct Attributes
{
    float4 positionOS : POSITION;
    float2 uv : TEXCOORD0;
    UNITY_VERTEX_INPUT_INSTANCE_ID
};

struct Varyings
{
    float4 positionCS : SV_POSITION;
    float2 uv : TEXCOORD0;
    UNITY_VERTEX_INPUT_INSTANCE_ID
    UNITY_VERTEX_OUTPUT_STEREO
};

Varyings UnlitForwardVertex(Attributes input)
{
    Varyings output = (Varyings)0;
    UNITY_SETUP_INSTANCE_ID(input);
    UNITY_TRANSFER_INSTANCE_ID(input, output);
    UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(output);
    output.positionCS = TransformObjectToHClip(input.positionOS.xyz);
    output.uv = TRANSFORM_TEX(input.uv, _BaseMap);
    return output;
}

half4 UnlitForwardFragment(Varyings input) : SV_Target
{
    UNITY_SETUP_INSTANCE_ID(input);
    UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(input);
    half4 texColor = SampleBaseMap(input.uv);
    half3 color = texColor.rgb * _BaseColor.rgb;
    half alpha = AlphaDiscard(texColor.a * _BaseColor.a, _Cutoff);
    // Distance fog from the clip-space position. As in URP UnlitForwardPass.hlsl the
    // unlit color itself is not scaled by the camera's pre-exposure (_EXPOSURE), only the fog color.
    color = ClampExposed(BlendDistanceFogExposed(color, input.positionCS, GetPreExposureMultiplier()));
    return half4(color, alpha);
}
`;

const UNLIT_GBUFFER_PASS = `${includeLine(`${URP}/ShaderLibrary/GBufferOutput.hlsl`)}

struct GBufferAttributes
{
    float4 positionOS : POSITION;
    float3 normalOS : NORMAL;
    float2 uv : TEXCOORD0;
    UNITY_VERTEX_INPUT_INSTANCE_ID
};

struct GBufferVaryings
{
    float4 positionCS : SV_POSITION;
    float2 uv : TEXCOORD0;
    half3 normalWS : TEXCOORD1;
    UNITY_VERTEX_INPUT_INSTANCE_ID
    UNITY_VERTEX_OUTPUT_STEREO
};

GBufferVaryings UnlitGBufferVertex(GBufferAttributes input)
{
    GBufferVaryings output = (GBufferVaryings)0;
    UNITY_SETUP_INSTANCE_ID(input);
    UNITY_TRANSFER_INSTANCE_ID(input, output);
    UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(output);
    output.positionCS = TransformObjectToHClip(input.positionOS.xyz);
    output.uv = TRANSFORM_TEX(input.uv, _BaseMap);
    output.normalWS = TransformObjectToWorldNormal(input.normalOS);
    return output;
}

// The color goes in as albedo. The SubShader tag "UniversalMaterialType" = "Unlit"
// marks these pixels so the deferred lights leave them unlit; fog is added later
// by the deferred passes, so this pass has none.
GBufferFragOutput UnlitGBufferFragment(GBufferVaryings input)
{
    UNITY_SETUP_INSTANCE_ID(input);
    UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(input);
    half4 texColor = SampleBaseMap(input.uv);
    SurfaceData surfaceData = (SurfaceData)0;
    surfaceData.albedo = texColor.rgb * _BaseColor.rgb;
    surfaceData.alpha = AlphaDiscard(texColor.a * _BaseColor.a, _Cutoff);
    surfaceData.occlusion = 1.0h;

    InputData inputData = (InputData)0;
    inputData.positionCS = input.positionCS;
    inputData.normalWS = NormalizeNormalPerPixel(input.normalWS, false);
    inputData.shadowMask = half4(1.0h, 1.0h, 1.0h, 1.0h);
    // No baked light (GI) for an unlit surface; receive shadows on.
    return PackGBuffersSurfaceData(surfaceData, inputData, half3(0.0h, 0.0h, 0.0h), true);
}
`;

const UNLIT_FORWARD_PRAGMAS = `#pragma target 2.0
#pragma vertex UnlitForwardVertex
#pragma fragment UnlitForwardFragment
#pragma shader_feature_local_fragment _ALPHATEST_ON
#pragma multi_compile_fragment _ _EXPOSURE
#pragma multi_compile_instancing
#include_with_pragmas "${URP}/ShaderLibrary/Fog.hlsl"`;

// Deferred rendering needs MRT and target 4.5; URP leaves GLES3 and OpenGL Core out of its GBuffer passes.
const GBUFFER_TARGET_PRAGMAS = `#pragma target 4.5
#pragma exclude_renderers gles3 glcore`;

const UNLIT_GBUFFER_PRAGMAS = `${GBUFFER_TARGET_PRAGMAS}
#pragma vertex UnlitGBufferVertex
#pragma fragment UnlitGBufferFragment
#pragma shader_feature_local_fragment _ALPHATEST_ON
#pragma multi_compile_fragment _ _GBUFFER_NORMALS_OCT
#pragma multi_compile_instancing
#include_with_pragmas "${URP}/ShaderLibrary/RenderingLayers.hlsl"`;

const GBUFFER_FORMAT_TAIL = `#include_with_pragmas "${URP}/ShaderLibrary/GBufferOutputFormat.hlsl"`;

function unlitDepthPasses(inputInclude: string): ShaderPass[] {
  const body = (pass: string): string => [inputInclude, includeLine(`${URP}/Shaders/${pass}`)].filter(Boolean).join("\n");
  return [
    {
      name: "DepthOnly",
      lightMode: "DepthOnly",
      state: "ZWrite On\nColorMask R",
      pragmas: "#pragma target 2.0\n#pragma vertex DepthOnlyVertex\n#pragma fragment DepthOnlyFragment\n#pragma shader_feature_local _ALPHATEST_ON\n#pragma multi_compile_instancing",
      body: body("DepthOnlyPass.hlsl"),
    },
    {
      name: "DepthNormalsOnly",
      lightMode: "DepthNormalsOnly",
      state: "ZWrite On",
      pragmas: "#pragma target 2.0\n#pragma vertex DepthNormalsVertex\n#pragma fragment DepthNormalsFragment\n#pragma shader_feature_local _ALPHATEST_ON\n#pragma multi_compile_fragment _ _GBUFFER_NORMALS_OCT\n#pragma multi_compile_instancing",
      body: body("UnlitDepthNormalsPass.hlsl"),
    },
  ];
}

const UNLIT_SUBSHADER_TAGS = `"RenderType" = "Opaque" "Queue" = "Geometry" "RenderPipeline" = "UniversalPipeline" "UniversalMaterialType" = "Unlit"`;

const UNLIT_NOTES = `// Next steps:
// - Transparent: Tags "RenderType" = "Transparent" "Queue" = "Transparent", Blend SrcAlpha OneMinusSrcAlpha, ZWrite Off,
//   drop the GBuffer and depth passes (transparent objects are drawn forward).
// - Lighting: start from the "Lit" or "Simple Lit" template instead.
// - LOD_FADE_CROSSFADE, DOTS.hlsl (GPU Resident Drawer), decals (_DBUFFER) and SSAO: copy the pragmas from URP Unlit.shader.`;

// Unity 6.7 / URP 17.7 unlit, shaped like URP Unlit.shader: the forward pass and the
// UniversalGBuffer pass the deferred renderer draws instead, both written out here,
// and the package depth passes so the depth prepass, SSAO and decals see the object.
function buildUnlitShaderTemplate(fileName: string): string {
  return buildShaderSource({
    shaderName: toShaderPathName(fileName, "Custom"),
    properties: UNLIT_PROPERTIES,
    subShaderTags: UNLIT_SUBSHADER_TAGS,
    shared: UNLIT_INPUT,
    passes: [
      { name: "Unlit", pragmas: UNLIT_FORWARD_PRAGMAS, body: UNLIT_FORWARD_PASS },
      { name: "GBuffer", lightMode: "UniversalGBuffer", pragmas: UNLIT_GBUFFER_PRAGMAS, body: UNLIT_GBUFFER_PASS, tail: GBUFFER_FORMAT_TAIL },
      ...unlitDepthPasses(""),
    ],
    notes: UNLIT_NOTES,
  });
}

function buildUnlitSplitTemplateFiles(fileName: string): WorkspaceTemplateFile[] {
  const input = splitFileName(fileName, "Input");
  const forward = splitFileName(fileName, "ForwardPass");
  const gbuffer = splitFileName(fileName, "GBufferPass");
  const shader = buildShaderSource({
    shaderName: toShaderPathName(fileName, "Custom"),
    properties: UNLIT_PROPERTIES,
    subShaderTags: UNLIT_SUBSHADER_TAGS,
    passes: [
      { name: "Unlit", pragmas: UNLIT_FORWARD_PRAGMAS, body: `${includeLine(input)}\n${includeLine(forward)}` },
      { name: "GBuffer", lightMode: "UniversalGBuffer", pragmas: UNLIT_GBUFFER_PRAGMAS, body: `${includeLine(input)}\n${includeLine(gbuffer)}`, tail: GBUFFER_FORMAT_TAIL },
      ...unlitDepthPasses(includeLine(input)),
    ],
    notes: UNLIT_NOTES,
  });
  return [
    { fileName, source: shader },
    { fileName: input, source: guardedInclude(input, UNLIT_INPUT) },
    { fileName: forward, source: guardedInclude(forward, UNLIT_FORWARD_PASS) },
    { fileName: gbuffer, source: guardedInclude(gbuffer, UNLIT_GBUFFER_PASS) },
  ];
}

// ---------------------------------------------------------------------------
// Lit (PBR) and Simple Lit (Blinn-Phong): a material input, the vertex stage and
// InputData both color passes share, and one fragment per pass.

const NORMAL_MAP_INPUT = `// UseNormalMap() and SampleNormal(); the package DepthNormals pass calls UseNormalMap() too.
${includeLine(`${URP}/Shaders/Utils/NormalMap.hlsl`)}`;

const NORMAL_MAP_FUNCTIONS = `// NormalMap.hlsl declares these two; SampleNormal() calls them when _NORMALMAP is on.
half4 SampleBumpMap(float2 uv)
{
    return SAMPLE_TEXTURE2D(_BumpMap, sampler_BumpMap, uv);
}

half GetBumpScale()
{
    return _BumpScale;
}`;

const BASE_MAP_FUNCTION = `half4 SampleBaseMap(float2 uv)
{
    return SAMPLE_TEXTURE2D(_BaseMap, sampler_BaseMap, uv);
}`;

const LIT_INPUT = `${includeLine(`${URP}/ShaderLibrary/Core.hlsl`)}
${includeLine(`${URP}/ShaderLibrary/SurfaceData.hlsl`)}
${NORMAL_MAP_INPUT}

// The material owns its textures, like URP Shaders/LitInput.hlsl: the package passes
// (ShadowCasterPass.hlsl, DepthOnlyPass.hlsl, DepthNormalsPass.hlsl) call SampleBaseMap below.
TEXTURE2D(_BaseMap);
SAMPLER(sampler_BaseMap);
TEXTURE2D(_BumpMap);
SAMPLER(sampler_BumpMap);

// Every material property except textures goes in UnityPerMaterial (SRP Batcher).
CBUFFER_START(UnityPerMaterial)
    float4 _BaseMap_ST;
    half4 _BaseColor;
    half4 _EmissionColor;
    half _Metallic;
    half _Smoothness;
    half _BumpScale;
    half _Cutoff;
CBUFFER_END

${BASE_MAP_FUNCTION}

${NORMAL_MAP_FUNCTIONS}

// Metallic workflow: InitializeBRDFData derives the specular color from albedo and metallic.
void InitializeSurface(float2 uv, out SurfaceData surfaceData)
{
    surfaceData = (SurfaceData)0;
    half4 baseColor = SampleBaseMap(uv) * _BaseColor;
    surfaceData.alpha = AlphaDiscard(baseColor.a, _Cutoff);
    surfaceData.albedo = baseColor.rgb;
    surfaceData.metallic = _Metallic;
    surfaceData.smoothness = _Smoothness;
    surfaceData.normalTS = SampleNormal(uv, UseNormalMap());
    surfaceData.occlusion = 1.0h;
    surfaceData.emission = _EmissionColor.rgb;
}
`;

const SIMPLE_LIT_INPUT = `${includeLine(`${URP}/ShaderLibrary/Core.hlsl`)}
${includeLine(`${URP}/ShaderLibrary/SurfaceData.hlsl`)}
${NORMAL_MAP_INPUT}

// The material owns its textures, like URP Shaders/SimpleLitInput.hlsl: the package passes
// (ShadowCasterPass.hlsl, DepthOnlyPass.hlsl, DepthNormalsPass.hlsl) call SampleBaseMap below.
TEXTURE2D(_BaseMap);
SAMPLER(sampler_BaseMap);
TEXTURE2D(_BumpMap);
SAMPLER(sampler_BumpMap);

// Every material property except textures goes in UnityPerMaterial (SRP Batcher).
CBUFFER_START(UnityPerMaterial)
    float4 _BaseMap_ST;
    half4 _BaseColor;
    half4 _SpecColor;
    half _Smoothness;
    half _BumpScale;
    half _Cutoff;
CBUFFER_END

${BASE_MAP_FUNCTION}

${NORMAL_MAP_FUNCTIONS}

void InitializeSurface(float2 uv, out SurfaceData surfaceData)
{
    surfaceData = (SurfaceData)0;
    half4 baseColor = SampleBaseMap(uv) * _BaseColor;
    surfaceData.alpha = AlphaDiscard(baseColor.a, _Cutoff);
    surfaceData.albedo = baseColor.rgb;
    surfaceData.specular = _SpecColor.rgb;
    surfaceData.smoothness = _Smoothness;
    surfaceData.normalTS = SampleNormal(uv, UseNormalMap());
    surfaceData.occlusion = 1.0h;
}
`;

// A short form of the vertex stage and InitializeInputData of URP Shaders/LitForwardPass.hlsl:
// world-space position and normal, the shadow coordinate, the lightmap UV or vertex SH, and
// the baked light (lightmap, probe volume or ambient probe, whichever the variant has).
const LIT_PASS_COMMON = `${includeLine(`${URP}/ShaderLibrary/Lighting.hlsl`)}

struct LitAttributes
{
    float4 positionOS : POSITION;
    float3 normalOS : NORMAL;
    float4 tangentOS : TANGENT;
    float2 texcoord : TEXCOORD0;
    float2 staticLightmapUV : TEXCOORD1;
    UNITY_VERTEX_INPUT_INSTANCE_ID
};

struct LitVaryings
{
    float4 positionCS : SV_POSITION;
    float2 uv : TEXCOORD0;
    float3 positionWS : TEXCOORD1;
    half3 normalWS : TEXCOORD2;
#if FEATURES_NORMALMAP
    half4 tangentWS : TEXCOORD3; // w: bitangent sign
#endif
#if USE_VERTEX_SHADOW_COORD_INTERPOLATOR
    float4 shadowCoord : TEXCOORD4;
#endif
#if USE_LIGHTMAP_UV_INTERPOLATOR
    float2 staticLightmapUV : TEXCOORD5;
#endif
#if USE_VERTEX_SH_INTERPOLATOR
    half3 vertexSH : TEXCOORD6;
#endif
#ifdef _ADDITIONAL_LIGHTS_VERTEX
    half3 vertexLight : TEXCOORD7;
#endif
    UNITY_VERTEX_INPUT_INSTANCE_ID
    UNITY_VERTEX_OUTPUT_STEREO
};

LitVaryings LitVertex(LitAttributes input)
{
    LitVaryings output = (LitVaryings)0;
    UNITY_SETUP_INSTANCE_ID(input);
    UNITY_TRANSFER_INSTANCE_ID(input, output);
    UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(output);

    VertexPositionInputs vertexInput = GetVertexPositionInputs(input.positionOS.xyz);
    VertexNormalInputs normalInput = GetVertexNormalInputs(input.normalOS, input.tangentOS);
    output.positionCS = vertexInput.positionCS;
    output.positionWS = vertexInput.positionWS;
    output.uv = TRANSFORM_TEX(input.texcoord, _BaseMap);
    output.normalWS = normalInput.normalWS;
#if FEATURES_NORMALMAP
    output.tangentWS = half4(normalInput.tangentWS, input.tangentOS.w * GetOddNegativeScale());
#endif
#if USE_VERTEX_SHADOW_COORD_INTERPOLATOR
    // false: an opaque surface.
    output.shadowCoord = ShadowCoordInterpolatorAvailable() ? GetShadowCoord(vertexInput, false) : float4(0.0, 0.0, 0.0, 0.0);
#endif
#if USE_LIGHTMAP_UV_INTERPOLATOR
    output.staticLightmapUV = LightmapAvailable() ? TransformLightmapUV(input.staticLightmapUV, unity_LightmapST) : float2(0.0, 0.0);
#endif
#if USE_VERTEX_SH_INTERPOLATOR
    output.vertexSH = LightmapAvailable() ? half3(0.0h, 0.0h, 0.0h)
        : SampleProbeSHVertex(vertexInput.positionWS, normalInput.normalWS, GetWorldSpaceNormalizeViewDir(vertexInput.positionWS));
#endif
#ifdef _ADDITIONAL_LIGHTS_VERTEX
    output.vertexLight = VertexLighting(vertexInput.positionWS, normalInput.normalWS);
#endif
    return output;
}

void InitializeLitInputData(LitVaryings input, half3 normalTS, out InputData inputData)
{
    inputData = (InputData)0;
    inputData.positionWS = input.positionWS;
    inputData.positionCS = input.positionCS;
    inputData.normalWS = input.normalWS;
#if FEATURES_NORMALMAP
    if (UseNormalMap())
    {
        half3 bitangentWS = input.tangentWS.w * cross(input.normalWS, input.tangentWS.xyz);
        inputData.tangentToWorld = half3x3(input.tangentWS.xyz, bitangentWS, input.normalWS);
        inputData.normalWS = TransformTangentToWorld(normalTS, inputData.tangentToWorld);
    }
#endif
    inputData.normalWS = NormalizeNormalPerPixel(inputData.normalWS, UseNormalMap());
    inputData.viewDirectionWS = GetWorldSpaceNormalizeViewDir(input.positionWS);
#if USE_VERTEX_SHADOW_COORD_INTERPOLATOR
    inputData.shadowCoord = ShadowCoordInterpolatorAvailable() ? input.shadowCoord : TransformWorldToShadowCoord(input.positionWS, false);
#else
    inputData.shadowCoord = MainLightShadowsAvailable() ? TransformWorldToShadowCoord(input.positionWS, false) : float4(0.0, 0.0, 0.0, 0.0);
#endif
#ifdef _ADDITIONAL_LIGHTS_VERTEX
    inputData.vertexLighting = input.vertexLight;
#endif
    inputData.normalizedScreenSpaceUV = GetNormalizedScreenSpaceUV(input.positionCS);
    inputData.preExposureMultiplier = GetPreExposureMultiplier();

    GIParams giParams = (GIParams)0;
#if USE_LIGHTMAP_UV_INTERPOLATOR
    giParams.staticLightmapUV = input.staticLightmapUV;
#endif
#if USE_VERTEX_SH_INTERPOLATOR
    giParams.vertexSH = input.vertexSH;
#endif
    giParams.positionWS = inputData.positionWS;
    giParams.normalWS = inputData.normalWS;
    giParams.viewDirWS = inputData.viewDirectionWS;
    giParams.positionSS = input.positionCS.xy;
    giParams.isSurfaceTypeTransparent = false;
    InitializeBakedGI(giParams, inputData.bakedGI, inputData.shadowMask);
}
`;

const LIT_FORWARD_PASS = `${includeLine(`${URP}/ShaderLibrary/DistanceFog.hlsl`)}

half4 LitForwardFragment(LitVaryings input) : SV_Target
{
    UNITY_SETUP_INSTANCE_ID(input);
    UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(input);
    SurfaceData surfaceData;
    InitializeSurface(input.uv, surfaceData);
    InputData inputData;
    InitializeLitInputData(input, surfaceData.normalTS, inputData);

    // After surfaceData: specular setup, specular highlights, alpha premultiply, clear coat,
    // receive shadows, transparent surface, environment reflections.
    half4 color = UniversalFragmentPBR(inputData, surfaceData, false, true, false, false, true, false, true);
    color.rgb = ClampExposed(inputData.preExposureMultiplier * BlendDistanceFog(color.rgb, input.positionCS));
    color.a = OutputAlpha(color.a, false);
    return color;
}
`;

const SIMPLE_LIT_FORWARD_PASS = `${includeLine(`${URP}/ShaderLibrary/DistanceFog.hlsl`)}

half4 SimpleLitForwardFragment(LitVaryings input) : SV_Target
{
    UNITY_SETUP_INSTANCE_ID(input);
    UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(input);
    SurfaceData surfaceData;
    InitializeSurface(input.uv, surfaceData);
    InputData inputData;
    InitializeLitInputData(input, surfaceData.normalTS, inputData);

    // After surfaceData: specular highlights, alpha premultiply, receive shadows, transparent surface.
    half4 color = UniversalFragmentBlinnPhong(inputData, surfaceData, true, false, true, false);
    color.rgb = ClampExposed(inputData.preExposureMultiplier * BlendDistanceFog(color.rgb, input.positionCS));
    color.a = OutputAlpha(color.a, false);
    return color;
}
`;

const LIT_GBUFFER_PASS = `${includeLine(`${URP}/ShaderLibrary/GBufferOutput.hlsl`)}

// The GBuffer holds the surface for the deferred lights. What they do not add (baked
// light, environment reflections and emission) goes in the lighting buffer, as in URP
// Shaders/LitGBufferPass.hlsl; fog is added later by the deferred passes.
GBufferFragOutput LitGBufferFragment(LitVaryings input)
{
    UNITY_SETUP_INSTANCE_ID(input);
    UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(input);
    SurfaceData surfaceData;
    InitializeSurface(input.uv, surfaceData);
    InputData inputData;
    InitializeLitInputData(input, surfaceData.normalTS, inputData);

    BRDFData brdfData = InitializeBRDFData(surfaceData, false, false);
    // Receive shadows, opaque surface.
    Light mainLight = GetMainLight(inputData.shadowCoord, inputData.positionWS, inputData.shadowMask, true, false);
    MixRealtimeAndBakedGI(mainLight, inputData.normalWS, inputData.bakedGI);
    half3 gi = GlobalIllumination(brdfData, (BRDFData)0, 0.0, inputData.bakedGI, surfaceData.occlusion, inputData.positionWS,
        inputData.normalWS, inputData.viewDirectionWS, inputData.normalizedScreenSpaceUV, false, true);
    half3 lighting = ClampExposed(inputData.preExposureMultiplier * (surfaceData.emission + gi));
    // Receive shadows, metallic (not specular) setup, specular highlights.
    return PackGBuffersBRDFData(brdfData, inputData, surfaceData.smoothness, lighting, surfaceData.occlusion, true, false, true);
}
`;

// Light the lightmapper bounces off the surface: diffuse and a part of the specular,
// as in URP Shaders/LitMetaPass.hlsl. (MetaFragment is taken: MetaInput.hlsl defines it as a macro.)
const LIT_META_PASS = `${includeLine(`${URP}/ShaderLibrary/BRDF.hlsl`)}
${includeLine(`${URP}/ShaderLibrary/UniversalMetaPass.hlsl`)}

half4 SurfaceMetaFragment(Varyings input) : SV_Target
{
    SurfaceData surfaceData;
    InitializeSurface(input.uv, surfaceData);
    BRDFData brdfData = InitializeBRDFData(surfaceData, false, false);
    MetaInput metaInput = (MetaInput)0;
    metaInput.Albedo = brdfData.diffuse + brdfData.specular * brdfData.roughness * 0.5;
    metaInput.Emission = surfaceData.emission;
    return UniversalFragmentMeta(input, metaInput);
}`;

const SIMPLE_LIT_META_PASS = `${includeLine(`${URP}/ShaderLibrary/UniversalMetaPass.hlsl`)}

half4 SurfaceMetaFragment(Varyings input) : SV_Target
{
    SurfaceData surfaceData;
    InitializeSurface(input.uv, surfaceData);
    MetaInput metaInput = (MetaInput)0;
    metaInput.Albedo = surfaceData.albedo;
    metaInput.Emission = surfaceData.emission;
    return UniversalFragmentMeta(input, metaInput);
}`;

// Shadows, lightmaps, probe volumes, fog and exposure; the pragmas of URP Lit.shader
// that the color passes need for a typical scene.
const LIT_LIGHTING_PRAGMAS = `#pragma shader_feature_local _NORMALMAP
#pragma shader_feature_local_fragment _ALPHATEST_ON
#pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE _MAIN_LIGHT_SHADOWS_SCREEN
#pragma multi_compile_fragment _ _SHADOWS_SOFT _SHADOWS_SOFT_LOW _SHADOWS_SOFT_MEDIUM _SHADOWS_SOFT_HIGH
#pragma multi_compile_fragment _ _REFLECTION_PROBE_BLENDING
#pragma multi_compile_fragment _ _REFLECTION_PROBE_BOX_PROJECTION
#pragma multi_compile _ LIGHTMAP_ON
#pragma multi_compile _ DIRLIGHTMAP_COMBINED
#pragma multi_compile _ LIGHTMAP_SHADOW_MIXING
#pragma multi_compile _ SHADOWS_SHADOWMASK
#pragma multi_compile _ _EXPOSURE
#pragma multi_compile_instancing
#include_with_pragmas "${URP}/ShaderLibrary/ProbeVolumeVariants.hlsl"`;

// Lights the forward pass evaluates itself; the deferred lights do this for the GBuffer pass.
const FORWARD_LIGHT_PRAGMAS = `#pragma multi_compile _ _ADDITIONAL_LIGHTS_VERTEX
#pragma multi_compile_fragment _ _ADDITIONAL_LIGHTS
#pragma multi_compile_fragment _ _ADDITIONAL_LIGHT_SHADOWS
#pragma multi_compile_fragment _ _CLUSTER_LIGHT_LOOP
#pragma multi_compile_fragment _ _SCREEN_SPACE_OCCLUSION
#pragma multi_compile _ _LIGHT_LAYERS
#include_with_pragmas "${URP}/ShaderLibrary/Fog.hlsl"`;

function litForwardPragmas(fragment: string): string {
  return `#pragma target 2.0\n#pragma vertex LitVertex\n#pragma fragment ${fragment}\n${LIT_LIGHTING_PRAGMAS}\n${FORWARD_LIGHT_PRAGMAS}`;
}

const LIT_GBUFFER_PRAGMAS = `${GBUFFER_TARGET_PRAGMAS}
#pragma vertex LitVertex
#pragma fragment LitGBufferFragment
${LIT_LIGHTING_PRAGMAS}
#pragma multi_compile_fragment _ _GBUFFER_NORMALS_OCT
#include_with_pragmas "${URP}/ShaderLibrary/RenderingLayers.hlsl"`;

// The package passes the depth prepass, shadows, SSAO, decals and the lightmapper use.
function litUtilityPasses(inputInclude: string, depthNormalsLightMode: string, meta: string): ShaderPass[] {
  const body = (code: string): string => [inputInclude, code].filter(Boolean).join("\n");
  return [
    {
      name: "ShadowCaster",
      lightMode: "ShadowCaster",
      state: "ZWrite On\nZTest LEqual\nColorMask 0",
      pragmas: "#pragma target 2.0\n#pragma vertex ShadowPassVertex\n#pragma fragment ShadowPassFragment\n#pragma shader_feature_local _ALPHATEST_ON\n#pragma multi_compile_vertex _ _CASTING_PUNCTUAL_LIGHT_SHADOW\n#pragma multi_compile_instancing",
      body: body(includeLine(`${URP}/Shaders/ShadowCasterPass.hlsl`)),
    },
    {
      name: "DepthOnly",
      lightMode: "DepthOnly",
      state: "ZWrite On\nColorMask R",
      pragmas: "#pragma target 2.0\n#pragma vertex DepthOnlyVertex\n#pragma fragment DepthOnlyFragment\n#pragma shader_feature_local _ALPHATEST_ON\n#pragma multi_compile_instancing",
      body: body(includeLine(`${URP}/Shaders/DepthOnlyPass.hlsl`)),
    },
    {
      name: depthNormalsLightMode,
      lightMode: depthNormalsLightMode,
      state: "ZWrite On",
      pragmas: "#pragma target 2.0\n#pragma vertex DepthNormalsVertex\n#pragma fragment DepthNormalsFragment\n#pragma shader_feature_local _NORMALMAP\n#pragma shader_feature_local _ALPHATEST_ON\n#pragma multi_compile_fragment _ _GBUFFER_NORMALS_OCT\n#pragma multi_compile_instancing",
      body: body(includeLine(`${URP}/Shaders/DepthNormalsPass.hlsl`)),
    },
    {
      name: "Meta",
      lightMode: "Meta",
      state: "Cull Off",
      pragmas: "#pragma target 2.0\n#pragma vertex UniversalVertexMeta\n#pragma fragment SurfaceMetaFragment\n#pragma shader_feature EDITOR_VISUALIZATION\n#pragma shader_feature_local_fragment _ALPHATEST_ON",
      body: body(meta),
    },
  ];
}

const LIT_PROPERTIES = `[MainTexture] _BaseMap("Base Map", 2D) = "white" {}
[MainColor] _BaseColor("Base Color", Color) = (1, 1, 1, 1)
_Metallic("Metallic", Range(0.0, 1.0)) = 0.0
_Smoothness("Smoothness", Range(0.0, 1.0)) = 0.5
[Normal] _BumpMap("Normal Map", 2D) = "bump" {}
_BumpScale("Normal Scale", Float) = 1.0
[Toggle(_NORMALMAP)] _UseNormalMap("Use Normal Map", Float) = 0
[HDR] _EmissionColor("Emission Color", Color) = (0, 0, 0, 1)
[Toggle(_ALPHATEST_ON)] _AlphaClip("Alpha Clip", Float) = 0
_Cutoff("Alpha Cutoff", Range(0.0, 1.0)) = 0.5`;

const LIT_SUBSHADER_TAGS = `"RenderType" = "Opaque" "Queue" = "Geometry" "RenderPipeline" = "UniversalPipeline" "UniversalMaterialType" = "Lit"`;

const LIT_NOTES = `// Next steps:
// - Textures for metallic / smoothness / occlusion / emission, specular workflow, clear coat: URP LitInput.hlsl.
// - Transparent: drop the GBuffer pass (transparent objects are drawn forward) and pass true for the transparent arguments.
// - DYNAMICLIGHTMAP_ON, LOD_FADE_CROSSFADE, DOTS.hlsl (GPU Resident Drawer), decals (_DBUFFER), MotionVectors:
//   copy the pragmas and passes from URP Lit.shader.`;

function litColorPasses(forwardBody: string, gbufferBody: string): ShaderPass[] {
  return [
    { name: "ForwardLit", lightMode: "UniversalForward", pragmas: litForwardPragmas("LitForwardFragment"), body: forwardBody },
    { name: "GBuffer", lightMode: "UniversalGBuffer", pragmas: LIT_GBUFFER_PRAGMAS, body: gbufferBody, tail: GBUFFER_FORMAT_TAIL },
  ];
}

// Unity 6.7 / URP 17.7 Lit (PBR), shaped like URP Lit.shader: a UniversalForward pass and
// the UniversalGBuffer pass the deferred renderer draws instead, sharing the vertex stage,
// plus the package ShadowCaster, depth and DepthNormals passes and a Meta pass.
function buildLitShaderTemplate(fileName: string): string {
  return buildShaderSource({
    shaderName: toShaderPathName(fileName, "Custom"),
    properties: LIT_PROPERTIES,
    subShaderTags: LIT_SUBSHADER_TAGS,
    shared: `${LIT_INPUT}\n${LIT_PASS_COMMON}`,
    passes: [
      ...litColorPasses(LIT_FORWARD_PASS, LIT_GBUFFER_PASS),
      ...litUtilityPasses("", "DepthNormals", LIT_META_PASS),
    ],
    notes: LIT_NOTES,
  });
}

function buildLitSplitTemplateFiles(fileName: string): WorkspaceTemplateFile[] {
  const input = splitFileName(fileName, "Input");
  const common = splitFileName(fileName, "PassCommon");
  const forward = splitFileName(fileName, "ForwardPass");
  const gbuffer = splitFileName(fileName, "GBufferPass");
  const colorPass = (pass: string): string => `${includeLine(input)}\n${includeLine(pass)}`;
  const shader = buildShaderSource({
    shaderName: toShaderPathName(fileName, "Custom"),
    properties: LIT_PROPERTIES,
    subShaderTags: LIT_SUBSHADER_TAGS,
    passes: [
      ...litColorPasses(colorPass(forward), colorPass(gbuffer)),
      ...litUtilityPasses(includeLine(input), "DepthNormals", LIT_META_PASS),
    ],
    notes: LIT_NOTES,
  });
  return [
    { fileName, source: shader },
    { fileName: input, source: guardedInclude(input, LIT_INPUT) },
    {
      fileName: common,
      source: guardedInclude(common, `// What the ForwardLit and GBuffer passes share.\n${LIT_PASS_COMMON}`),
    },
    { fileName: forward, source: guardedInclude(forward, `${includeLine(common)}\n${LIT_FORWARD_PASS}`) },
    { fileName: gbuffer, source: guardedInclude(gbuffer, `${includeLine(common)}\n${LIT_GBUFFER_PASS}`) },
  ];
}

// Unity 6.7 / URP 17.7 Simple Lit (Blinn-Phong), forward only: UniversalForwardOnly and
// DepthNormalsOnly, so the deferred renderer draws it forward too, plus the package
// ShadowCaster and depth passes and a Meta pass.
function buildSimpleLitShaderTemplate(fileName: string): string {
  return buildShaderSource({
    shaderName: toShaderPathName(fileName, "Custom"),
    properties: `[MainTexture] _BaseMap("Base Map", 2D) = "white" {}
[MainColor] _BaseColor("Base Color", Color) = (1, 1, 1, 1)
_SpecColor("Specular Color", Color) = (0.2, 0.2, 0.2, 1)
_Smoothness("Smoothness", Range(0.0, 1.0)) = 0.5
[Normal] _BumpMap("Normal Map", 2D) = "bump" {}
_BumpScale("Normal Scale", Float) = 1.0
[Toggle(_NORMALMAP)] _UseNormalMap("Use Normal Map", Float) = 0
[Toggle(_ALPHATEST_ON)] _AlphaClip("Alpha Clip", Float) = 0
_Cutoff("Alpha Cutoff", Range(0.0, 1.0)) = 0.5`,
    subShaderTags: `"RenderType" = "Opaque" "Queue" = "Geometry" "RenderPipeline" = "UniversalPipeline" "UniversalMaterialType" = "SimpleLit"`,
    shared: `${SIMPLE_LIT_INPUT}\n${LIT_PASS_COMMON}`,
    passes: [
      {
        name: "ForwardLit",
        lightMode: "UniversalForwardOnly",
        pragmas: litForwardPragmas("SimpleLitForwardFragment"),
        body: SIMPLE_LIT_FORWARD_PASS,
      },
      ...litUtilityPasses("", "DepthNormalsOnly", SIMPLE_LIT_META_PASS),
    ],
    notes: `// Next steps:
// - PBR and a GBuffer pass: start from the "Lit" template instead.
// - Specular / gloss and emission maps: URP SimpleLitInput.hlsl.
// - DYNAMICLIGHTMAP_ON, LOD_FADE_CROSSFADE, DOTS.hlsl (GPU Resident Drawer), decals (_DBUFFER), MotionVectors:
//   copy the pragmas and passes from URP SimpleLit.shader.`,
  });
}

function buildUguiImageShaderTemplate(fileName: string): string {
  const shaderName = toShaderPathName(fileName, "UI/Custom");
  return `Shader "${shaderName}"
{
${INDENT}Properties
${INDENT}{
${INDENT}${INDENT}[PerRendererData] _MainTex("Sprite Texture", 2D) = "white" {}
${INDENT}${INDENT}_Color("Tint", Color) = (1, 1, 1, 1)

${INDENT}${INDENT}[HideInInspector] _StencilComp("Stencil Comparison", Float) = 8
${INDENT}${INDENT}[HideInInspector] _Stencil("Stencil ID", Float) = 0
${INDENT}${INDENT}[HideInInspector] _StencilOp("Stencil Operation", Float) = 0
${INDENT}${INDENT}[HideInInspector] _StencilWriteMask("Stencil Write Mask", Float) = 255
${INDENT}${INDENT}[HideInInspector] _StencilReadMask("Stencil Read Mask", Float) = 255
${INDENT}${INDENT}[HideInInspector] _ColorMask("Color Mask", Float) = 15
${INDENT}${INDENT}[Toggle(UNITY_UI_ALPHACLIP)] _UseUIAlphaClip("Use Alpha Clip", Float) = 0
${INDENT}}

${INDENT}SubShader
${INDENT}{
${INDENT}${INDENT}Tags
${INDENT}${INDENT}{
${INDENT}${INDENT}${INDENT}"Queue" = "Transparent"
${INDENT}${INDENT}${INDENT}"IgnoreProjector" = "True"
${INDENT}${INDENT}${INDENT}"RenderType" = "Transparent"
${INDENT}${INDENT}${INDENT}"PreviewType" = "Plane"
${INDENT}${INDENT}${INDENT}"CanUseSpriteAtlas" = "True"
${INDENT}${INDENT}${INDENT}"RenderPipeline" = "UniversalPipeline"
${INDENT}${INDENT}}

${INDENT}${INDENT}Stencil
${INDENT}${INDENT}{
${INDENT}${INDENT}${INDENT}Ref [_Stencil]
${INDENT}${INDENT}${INDENT}Comp [_StencilComp]
${INDENT}${INDENT}${INDENT}Pass [_StencilOp]
${INDENT}${INDENT}${INDENT}ReadMask [_StencilReadMask]
${INDENT}${INDENT}${INDENT}WriteMask [_StencilWriteMask]
${INDENT}${INDENT}}

${INDENT}${INDENT}Cull Off
${INDENT}${INDENT}ZWrite Off
${INDENT}${INDENT}ZTest [unity_GUIZTestMode]
${INDENT}${INDENT}Blend SrcAlpha OneMinusSrcAlpha
${INDENT}${INDENT}ColorMask [_ColorMask]

${INDENT}${INDENT}Pass
${INDENT}${INDENT}{
${INDENT}${INDENT}${INDENT}Name "UI"

${INDENT}${INDENT}${INDENT}HLSLPROGRAM
${INDENT}${INDENT}${INDENT}#pragma target 2.0
${INDENT}${INDENT}${INDENT}#pragma vertex UIVertex
${INDENT}${INDENT}${INDENT}#pragma fragment UIFragment
${INDENT}${INDENT}${INDENT}#pragma multi_compile_local _ UNITY_UI_CLIP_RECT
${INDENT}${INDENT}${INDENT}#pragma multi_compile_local _ UNITY_UI_ALPHACLIP

${INDENT}${INDENT}${INDENT}#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

${INDENT}${INDENT}${INDENT}// Image / RawImage starter. Unity's UI-Default also adds _TextureSampleAdd for Alpha8 font textures (legacy Text).
${INDENT}${INDENT}${INDENT}TEXTURE2D(_MainTex);
${INDENT}${INDENT}${INDENT}SAMPLER(sampler_MainTex);

${INDENT}${INDENT}${INDENT}CBUFFER_START(UnityPerMaterial)
${INDENT}${INDENT}${INDENT}${INDENT}half4 _Color;
${INDENT}${INDENT}${INDENT}CBUFFER_END

${INDENT}${INDENT}${INDENT}float4 _ClipRect;
${INDENT}${INDENT}${INDENT}float _UIMaskSoftnessX;
${INDENT}${INDENT}${INDENT}float _UIMaskSoftnessY;

${INDENT}${INDENT}${INDENT}struct Attributes
${INDENT}${INDENT}${INDENT}{
${INDENT}${INDENT}${INDENT}${INDENT}float4 positionOS : POSITION;
${INDENT}${INDENT}${INDENT}${INDENT}half4 color : COLOR;
${INDENT}${INDENT}${INDENT}${INDENT}float2 uv : TEXCOORD0;
${INDENT}${INDENT}${INDENT}${INDENT}UNITY_VERTEX_INPUT_INSTANCE_ID
${INDENT}${INDENT}${INDENT}};

${INDENT}${INDENT}${INDENT}struct Varyings
${INDENT}${INDENT}${INDENT}{
${INDENT}${INDENT}${INDENT}${INDENT}float4 positionCS : SV_POSITION;
${INDENT}${INDENT}${INDENT}${INDENT}half4 color : COLOR;
${INDENT}${INDENT}${INDENT}${INDENT}float2 uv : TEXCOORD0;
${INDENT}${INDENT}${INDENT}${INDENT}float4 mask : TEXCOORD1;
${INDENT}${INDENT}${INDENT}${INDENT}UNITY_VERTEX_OUTPUT_STEREO
${INDENT}${INDENT}${INDENT}};

${INDENT}${INDENT}${INDENT}Varyings UIVertex(Attributes input)
${INDENT}${INDENT}${INDENT}{
${INDENT}${INDENT}${INDENT}${INDENT}Varyings output = (Varyings)0;
${INDENT}${INDENT}${INDENT}${INDENT}UNITY_SETUP_INSTANCE_ID(input);
${INDENT}${INDENT}${INDENT}${INDENT}UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(output);
${INDENT}${INDENT}${INDENT}${INDENT}output.positionCS = TransformObjectToHClip(input.positionOS.xyz);
${INDENT}${INDENT}${INDENT}${INDENT}output.uv = input.uv;
${INDENT}${INDENT}${INDENT}${INDENT}output.color = input.color * _Color;
${INDENT}${INDENT}${INDENT}#ifdef UNITY_UI_CLIP_RECT
${INDENT}${INDENT}${INDENT}${INDENT}float2 pixelSize = output.positionCS.w;
${INDENT}${INDENT}${INDENT}${INDENT}pixelSize /= abs(mul((float2x2)UNITY_MATRIX_P, _ScreenParams.xy));
${INDENT}${INDENT}${INDENT}${INDENT}float4 clampedRect = clamp(_ClipRect, -2e10, 2e10);
${INDENT}${INDENT}${INDENT}${INDENT}output.mask = float4(
${INDENT}${INDENT}${INDENT}${INDENT}${INDENT}input.positionOS.xy * 2.0 - clampedRect.xy - clampedRect.zw,
${INDENT}${INDENT}${INDENT}${INDENT}${INDENT}0.25 / (0.25 * half2(_UIMaskSoftnessX, _UIMaskSoftnessY) + abs(pixelSize.xy))
${INDENT}${INDENT}${INDENT}${INDENT});
${INDENT}${INDENT}${INDENT}#endif
${INDENT}${INDENT}${INDENT}${INDENT}return output;
${INDENT}${INDENT}${INDENT}}

${INDENT}${INDENT}${INDENT}half4 UIFragment(Varyings input) : SV_Target
${INDENT}${INDENT}${INDENT}{
${INDENT}${INDENT}${INDENT}${INDENT}UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(input);
${INDENT}${INDENT}${INDENT}${INDENT}half4 color = SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, input.uv) * input.color;
${INDENT}${INDENT}${INDENT}#ifdef UNITY_UI_CLIP_RECT
${INDENT}${INDENT}${INDENT}${INDENT}half2 m = saturate((_ClipRect.zw - _ClipRect.xy - abs(input.mask.xy)) * input.mask.zw);
${INDENT}${INDENT}${INDENT}${INDENT}color.a *= m.x * m.y;
${INDENT}${INDENT}${INDENT}#endif
${INDENT}${INDENT}${INDENT}#ifdef UNITY_UI_ALPHACLIP
${INDENT}${INDENT}${INDENT}${INDENT}clip(color.a - 0.001h);
${INDENT}${INDENT}${INDENT}#endif
${INDENT}${INDENT}${INDENT}${INDENT}return color;
${INDENT}${INDENT}${INDENT}}
${INDENT}${INDENT}${INDENT}ENDHLSL
${INDENT}${INDENT}}
${INDENT}}
}
`;
}

function buildFullscreenBlitShaderTemplate(fileName: string): string {
  const shaderName = toShaderPathName(fileName, "Hidden/Custom/Fullscreen");
  return `Shader "${shaderName}"
{
${INDENT}Properties
${INDENT}{
${INDENT}${INDENT}[HideInInspector] _BlitTexture("Blit Texture", 2D) = "white" {}
${INDENT}${INDENT}_Tint("Tint", Color) = (1, 1, 1, 1)
${INDENT}${INDENT}_EffectStrength("Effect Strength", Range(0.0, 1.0)) = 1.0
${INDENT}}

${INDENT}SubShader
${INDENT}{
${INDENT}${INDENT}Tags { "RenderType" = "Opaque" "RenderPipeline" = "UniversalPipeline" }
${INDENT}${INDENT}ZWrite Off
${INDENT}${INDENT}Cull Off

${INDENT}${INDENT}Pass
${INDENT}${INDENT}{
${INDENT}${INDENT}${INDENT}// Full Screen Pass Renderer Feature: set Requirements to Color so _BlitTexture holds the camera color.
${INDENT}${INDENT}${INDENT}Name "Fullscreen Blit"
${INDENT}${INDENT}${INDENT}ZTest Always

${INDENT}${INDENT}${INDENT}HLSLPROGRAM
${INDENT}${INDENT}${INDENT}#pragma target 2.0
${INDENT}${INDENT}${INDENT}#pragma vertex Vert
${INDENT}${INDENT}${INDENT}#pragma fragment FullscreenFragment

${INDENT}${INDENT}${INDENT}#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
${INDENT}${INDENT}${INDENT}// Blit.hlsl declares _BlitTexture, _BlitScaleBias, Attributes/Varyings and the Vert
${INDENT}${INDENT}${INDENT}// full-screen triangle vertex shader that Blitter and the Full Screen Pass Renderer Feature use.
${INDENT}${INDENT}${INDENT}#include "Packages/com.unity.render-pipelines.core/Runtime/Utilities/Blit.hlsl"

${INDENT}${INDENT}${INDENT}CBUFFER_START(UnityPerMaterial)
${INDENT}${INDENT}${INDENT}${INDENT}half4 _Tint;
${INDENT}${INDENT}${INDENT}${INDENT}half _EffectStrength;
${INDENT}${INDENT}${INDENT}CBUFFER_END

${INDENT}${INDENT}${INDENT}half4 FullscreenFragment(Varyings input) : SV_Target
${INDENT}${INDENT}${INDENT}{
${INDENT}${INDENT}${INDENT}${INDENT}UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(input);
${INDENT}${INDENT}${INDENT}${INDENT}half4 source = SAMPLE_TEXTURE2D_X(_BlitTexture, sampler_LinearClamp, input.texcoord);
${INDENT}${INDENT}${INDENT}${INDENT}half luminance = dot(source.rgb, half3(0.2126h, 0.7152h, 0.0722h));
${INDENT}${INDENT}${INDENT}${INDENT}half3 effect = lerp(source.rgb, luminance.xxx * _Tint.rgb, _EffectStrength);
${INDENT}${INDENT}${INDENT}${INDENT}return half4(effect, source.a);
${INDENT}${INDENT}${INDENT}}
${INDENT}${INDENT}${INDENT}ENDHLSL
${INDENT}${INDENT}}
${INDENT}}
}
`;
}

// Unity 6 / URP 17 particle starter written out in one file (URP ParticlesUnlit.shader keeps
// its passes in package includes, so a copy of it leaves nothing to edit here).
// Vertex color from the Particle System, blend mode from material properties, soft particles
// with the same depth math as URP ShaderLibrary/Particles.hlsl SoftParticles().
function buildParticlesUnlitShaderTemplate(fileName: string): string {
  const shaderName = toShaderPathName(fileName, "Custom/Particles");
  return `Shader "${shaderName}"
{
${INDENT}Properties
${INDENT}{
${INDENT}${INDENT}[MainTexture] _BaseMap("Base Map", 2D) = "white" {}
${INDENT}${INDENT}[MainColor][HDR] _BaseColor("Base Color", Color) = (1, 1, 1, 1)
${INDENT}${INDENT}// Alpha blend: SrcAlpha / OneMinusSrcAlpha. Additive: SrcAlpha / One.
${INDENT}${INDENT}[Enum(UnityEngine.Rendering.BlendMode)] _SrcBlend("Src Blend", Float) = 5
${INDENT}${INDENT}[Enum(UnityEngine.Rendering.BlendMode)] _DstBlend("Dst Blend", Float) = 10
${INDENT}${INDENT}[Toggle(_SOFTPARTICLES_ON)] _SoftParticles("Soft Particles", Float) = 0
${INDENT}${INDENT}_SoftParticleFade("Soft Particle Fade Distance", Float) = 1.0
${INDENT}}

${INDENT}SubShader
${INDENT}{
${INDENT}${INDENT}Tags
${INDENT}${INDENT}{
${INDENT}${INDENT}${INDENT}"RenderType" = "Transparent"
${INDENT}${INDENT}${INDENT}"Queue" = "Transparent"
${INDENT}${INDENT}${INDENT}"PreviewType" = "Plane"
${INDENT}${INDENT}${INDENT}"RenderPipeline" = "UniversalPipeline"
${INDENT}${INDENT}}

${INDENT}${INDENT}Blend [_SrcBlend] [_DstBlend]
${INDENT}${INDENT}ZWrite Off
${INDENT}${INDENT}Cull Off

${INDENT}${INDENT}Pass
${INDENT}${INDENT}{
${INDENT}${INDENT}${INDENT}Name "ForwardLit"
${INDENT}${INDENT}${INDENT}Tags { "LightMode" = "UniversalForward" }

${INDENT}${INDENT}${INDENT}HLSLPROGRAM
${INDENT}${INDENT}${INDENT}#pragma target 2.0
${INDENT}${INDENT}${INDENT}#pragma vertex ParticleVertex
${INDENT}${INDENT}${INDENT}#pragma fragment ParticleFragment
${INDENT}${INDENT}${INDENT}#pragma shader_feature_local _SOFTPARTICLES_ON
${INDENT}${INDENT}${INDENT}#include_with_pragmas "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Fog.hlsl"

${INDENT}${INDENT}${INDENT}#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
${INDENT}${INDENT}${INDENT}#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DistanceFog.hlsl"
${INDENT}${INDENT}${INDENT}// _CameraDepthTexture: turn on Depth Texture in the URP Asset (or on the camera) for soft particles.
${INDENT}${INDENT}${INDENT}#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareDepthTexture.hlsl"

${INDENT}${INDENT}${INDENT}TEXTURE2D(_BaseMap);
${INDENT}${INDENT}${INDENT}SAMPLER(sampler_BaseMap);

${INDENT}${INDENT}${INDENT}CBUFFER_START(UnityPerMaterial)
${INDENT}${INDENT}${INDENT}${INDENT}float4 _BaseMap_ST;
${INDENT}${INDENT}${INDENT}${INDENT}half4 _BaseColor;
${INDENT}${INDENT}${INDENT}${INDENT}float _SoftParticleFade;
${INDENT}${INDENT}${INDENT}CBUFFER_END

${INDENT}${INDENT}${INDENT}struct Attributes
${INDENT}${INDENT}${INDENT}{
${INDENT}${INDENT}${INDENT}${INDENT}float4 positionOS : POSITION;
${INDENT}${INDENT}${INDENT}${INDENT}half4 color : COLOR;
${INDENT}${INDENT}${INDENT}${INDENT}float2 uv : TEXCOORD0;
${INDENT}${INDENT}${INDENT}${INDENT}UNITY_VERTEX_INPUT_INSTANCE_ID
${INDENT}${INDENT}${INDENT}};

${INDENT}${INDENT}${INDENT}struct Varyings
${INDENT}${INDENT}${INDENT}{
${INDENT}${INDENT}${INDENT}${INDENT}float4 positionCS : SV_POSITION;
${INDENT}${INDENT}${INDENT}${INDENT}half4 color : COLOR;
${INDENT}${INDENT}${INDENT}${INDENT}float2 uv : TEXCOORD0;
${INDENT}${INDENT}${INDENT}${INDENT}float4 positionNDC : TEXCOORD1;
${INDENT}${INDENT}${INDENT}${INDENT}UNITY_VERTEX_OUTPUT_STEREO
${INDENT}${INDENT}${INDENT}};

${INDENT}${INDENT}${INDENT}Varyings ParticleVertex(Attributes input)
${INDENT}${INDENT}${INDENT}{
${INDENT}${INDENT}${INDENT}${INDENT}Varyings output = (Varyings)0;
${INDENT}${INDENT}${INDENT}${INDENT}UNITY_SETUP_INSTANCE_ID(input);
${INDENT}${INDENT}${INDENT}${INDENT}UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(output);
${INDENT}${INDENT}${INDENT}${INDENT}VertexPositionInputs positionInputs = GetVertexPositionInputs(input.positionOS.xyz);
${INDENT}${INDENT}${INDENT}${INDENT}output.positionCS = positionInputs.positionCS;
${INDENT}${INDENT}${INDENT}${INDENT}output.positionNDC = positionInputs.positionNDC;
${INDENT}${INDENT}${INDENT}${INDENT}output.color = input.color;
${INDENT}${INDENT}${INDENT}${INDENT}output.uv = TRANSFORM_TEX(input.uv, _BaseMap);
${INDENT}${INDENT}${INDENT}${INDENT}return output;
${INDENT}${INDENT}${INDENT}}

${INDENT}${INDENT}${INDENT}half SoftParticleFade(float4 positionNDC)
${INDENT}${INDENT}${INDENT}{
${INDENT}${INDENT}#if defined(_SOFTPARTICLES_ON)
${INDENT}${INDENT}${INDENT}${INDENT}float2 screenUV = UnityStereoTransformScreenSpaceTex(positionNDC.xy / positionNDC.w);
${INDENT}${INDENT}${INDENT}${INDENT}float rawDepth = SampleSceneDepth(screenUV);
${INDENT}${INDENT}${INDENT}${INDENT}float sceneZ = (unity_OrthoParams.w == 0) ? LinearEyeDepth(rawDepth, _ZBufferParams) : LinearDepthToEyeDepth(rawDepth);
${INDENT}${INDENT}${INDENT}${INDENT}float particleZ = LinearEyeDepth(positionNDC.z / positionNDC.w, _ZBufferParams);
${INDENT}${INDENT}${INDENT}${INDENT}return saturate((sceneZ - particleZ) / max(_SoftParticleFade, 1e-4));
${INDENT}${INDENT}#else
${INDENT}${INDENT}${INDENT}${INDENT}return 1.0h;
${INDENT}${INDENT}#endif
${INDENT}${INDENT}${INDENT}}

${INDENT}${INDENT}${INDENT}half4 ParticleFragment(Varyings input) : SV_Target
${INDENT}${INDENT}${INDENT}{
${INDENT}${INDENT}${INDENT}${INDENT}UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(input);
${INDENT}${INDENT}${INDENT}${INDENT}half4 color = SAMPLE_TEXTURE2D(_BaseMap, sampler_BaseMap, input.uv) * _BaseColor * input.color;
${INDENT}${INDENT}${INDENT}${INDENT}color.a *= SoftParticleFade(input.positionNDC);
${INDENT}${INDENT}${INDENT}${INDENT}// Fog toward the fog color suits alpha blending; for additive particles fade toward black instead.
${INDENT}${INDENT}${INDENT}${INDENT}color.rgb = BlendDistanceFog(color.rgb, input.positionCS);
${INDENT}${INDENT}${INDENT}${INDENT}return color;
${INDENT}${INDENT}${INDENT}}
${INDENT}${INDENT}${INDENT}ENDHLSL
${INDENT}${INDENT}}
${INDENT}${INDENT}// Next steps:
${INDENT}${INDENT}// - Flipbook blending: add the AnimBlend and UV2 vertex streams in the Particle System Renderer, then lerp two samples.
${INDENT}${INDENT}// - Mesh particles with GPU instancing: #pragma instancing_options procedural:ParticleInstancingSetup and URP ShaderLibrary/ParticlesInstancing.hlsl.
${INDENT}${INDENT}// - Lit particles: see URP ParticlesSimpleLit.shader / ParticlesLit.shader.
${INDENT}}

${INDENT}Fallback "Hidden/Universal Render Pipeline/FallbackError"
}
`;
}

function buildUrtShaderTemplate(fileName: string): string {
  const includeStem = sanitizeWorkspaceStem(trimExtension(fileName));
  const rayGenName = `${sanitizeSymbolName(trimExtension(fileName))}RayGen`;
  return `#pragma only_renderers d3d11 playstation xboxone xboxseries vulkan metal glcore ps5

// Unity 6 / URP 17 Unified RT wrapper.
// Pair this file with "${includeStem}.hlsl" and implement ${rayGenName} there.
#define UNIFIED_RT_GROUP_SIZE_X 64
#define UNIFIED_RT_GROUP_SIZE_Y 1
#define UNIFIED_RT_GROUP_SIZE_Z 1
#define UNIFIED_RT_RAYGEN_FUNC ${rayGenName}

#include "${includeStem}.hlsl"
`;
}

function buildHlslTemplate(fileName: string): string {
  const guard = toIncludeGuard(fileName, "HLSL");
  const stem = sanitizeSymbolName(trimExtension(fileName));
  return `#ifndef ${guard}
#define ${guard}

// ${fileName}
// Unity 6.7 / URP 17.7 helper include for forward-only custom shaders.
#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"

struct ${stem}Surface
{
${INDENT}float3 positionWS;
${INDENT}half3 normalWS;
${INDENT}half3 albedo;
};

inline half3 ${stem}EvaluateMainLight(${stem}Surface surface)
{
${INDENT}half3 normalWS = NormalizeNormalPerPixel(surface.normalWS, false);
${INDENT}// false / true / false: opaque shadow coordinate, receive shadows, opaque surface.
${INDENT}Light mainLight = GetMainLight(TransformWorldToShadowCoord(surface.positionWS, false), true, false);
${INDENT}half ndl = saturate(dot(normalWS, mainLight.direction));
${INDENT}half3 indirect = SampleSH(normalWS) * surface.albedo;
${INDENT}half3 direct = surface.albedo * mainLight.color * (ndl * mainLight.shadowAttenuation);
${INDENT}return indirect + direct;
}

#endif // ${guard}
`;
}

function buildShaderGraphCustomFunctionTemplate(fileName: string): string {
  const guard = toIncludeGuard(fileName, "SHADERGRAPH_HLSL");
  const stem = sanitizeSymbolName(trimExtension(fileName));
  return `#ifndef ${guard}
#define ${guard}

// ${fileName}
// Unity 6 Shader Graph Custom Function (File mode) starter.
// Shader Graph setup:
// - Source: File
// - File: this .hlsl
// - Name: ${stem}
// Shader Graph appends the precision suffix automatically and calls:
// - ${stem}_float
// - ${stem}_half
// Keep the node Name and the function base name synchronized when you rename the file.

inline float ${stem}PreviewMask_float(float2 uv)
{
${INDENT}float2 centered = uv * 2.0 - 1.0;
${INDENT}return saturate(1.0 - dot(centered, centered));
}

inline half ${stem}PreviewMask_half(half2 uv)
{
${INDENT}half2 centered = uv * 2.0h - 1.0h;
${INDENT}return saturate(1.0h - dot(centered, centered));
}

inline float ${stem}RuntimeMask_float(float2 uv, float tiling)
{
${INDENT}float safeTiling = max(tiling, 1e-4);
${INDENT}float2 tiled = frac(uv * safeTiling);
${INDENT}float2 centered = tiled * 2.0 - 1.0;
${INDENT}return saturate(1.0 - dot(centered, centered));
}

inline half ${stem}RuntimeMask_half(half2 uv, half tiling)
{
${INDENT}half safeTiling = max(tiling, 1e-4h);
${INDENT}half2 tiled = frac(uv * safeTiling);
${INDENT}half2 centered = tiled * 2.0h - 1.0h;
${INDENT}return saturate(1.0h - dot(centered, centered));
}

void ${stem}_float(float2 UV, float Tiling, float3 Tint, out float3 Color, out float Alpha)
{
${INDENT}float mask = 0.0;
#if defined(SHADERGRAPH_PREVIEW)
${INDENT}mask = ${stem}PreviewMask_float(UV);
#else
${INDENT}mask = ${stem}RuntimeMask_float(UV, Tiling);
#endif
${INDENT}Color = Tint * mask;
${INDENT}Alpha = mask;
}

void ${stem}_half(half2 UV, half Tiling, half3 Tint, out half3 Color, out half Alpha)
{
${INDENT}half mask = 0.0h;
#if defined(SHADERGRAPH_PREVIEW)
${INDENT}mask = ${stem}PreviewMask_half(UV);
#else
${INDENT}mask = ${stem}RuntimeMask_half(UV, Tiling);
#endif
${INDENT}Color = Tint * mask;
${INDENT}Alpha = mask;
}

#endif // ${guard}
`;
}

function buildHlsliTemplate(fileName: string): string {
  const guard = toIncludeGuard(fileName);
  const stem = sanitizeSymbolName(trimExtension(fileName));
  return `#ifndef ${guard}
#define ${guard}

struct ${stem}SurfaceData
{
${INDENT}float3 positionWS;
${INDENT}half3 albedo;
${INDENT}half3 normalWS;
${INDENT}half alpha;
};

inline half3 ${stem}SafeNormal(half3 normalWS)
{
${INDENT}half lengthSq = dot(normalWS, normalWS);
${INDENT}return lengthSq > 1e-8h ? normalWS * rsqrt(lengthSq) : half3(0.0h, 0.0h, 1.0h);
}

inline half ${stem}HalfLambert(half3 normalWS, half3 lightDirWS)
{
${INDENT}return saturate(dot(${stem}SafeNormal(normalWS), normalize(lightDirWS)) * 0.5h + 0.5h);
}

#endif // ${guard}
`;
}

function buildCgincTemplate(fileName: string): string {
  const guard = toIncludeGuard(fileName, "CGINC");
  const stem = sanitizeSymbolName(trimExtension(fileName));
  return `#ifndef ${guard}
#define ${guard}

struct ${stem}CgSurface
{
${INDENT}fixed3 albedo;
${INDENT}fixed3 normalWS;
${INDENT}fixed alpha;
};

inline fixed ${stem}Lambert(fixed3 normalWS, fixed3 lightDirWS)
{
${INDENT}return saturate(dot(normalize(normalWS), normalize(lightDirWS)));
}

inline fixed3 ${stem}ApplyRamp(${stem}CgSurface surface, fixed3 lightDirWS, fixed3 shadowTint)
{
${INDENT}fixed ramp = step(0.5, ${stem}Lambert(surface.normalWS, lightDirWS));
${INDENT}return surface.albedo * lerp(shadowTint, fixed3(1.0, 1.0, 1.0), ramp);
}

#endif // ${guard}
`;
}

function buildComputeTemplate(fileName: string): string {
  const stem = sanitizeSymbolName(trimExtension(fileName));
  return `#pragma kernel CSMain

RWTexture2D<float4> _Result;
uint2 _ResultSize;
float _TimeValue;

float4 ${stem}EvaluateColor(float2 uv, float timeValue)
{
${INDENT}float wave = 0.5 + 0.5 * sin(timeValue + (uv.x + uv.y) * 6.2831853);
${INDENT}return float4(uv, wave, 1.0);
}

[numthreads(8, 8, 1)]
void CSMain(uint3 dispatchThreadID : SV_DispatchThreadID)
{
${INDENT}if (any(dispatchThreadID.xy >= _ResultSize)) return;
${INDENT}float2 uv = (dispatchThreadID.xy + 0.5) / max(float2(_ResultSize), 1.0);
${INDENT}_Result[dispatchThreadID.xy] = ${stem}EvaluateColor(uv, _TimeValue);
}
`;
}

function buildTextTemplate(): string {
  return "";
}

export function listWorkspaceFileTemplates(): readonly WorkspaceFileTemplateDefinition[] {
  return WORKSPACE_FILE_TEMPLATE_DEFINITIONS;
}

function resolveWorkspaceFileTemplateDefinition(
  fileName: string,
  templateId?: WorkspaceFileTemplateId,
): WorkspaceFileTemplateDefinition | null {
  const extension = resolveExtension(fileName);
  // A template picked from the menu applies while the typed name keeps its
  // extension; a name typed with another extension gets that extension's default.
  const chosen = templateId ? WORKSPACE_FILE_TEMPLATE_BY_ID.get(templateId) : undefined;
  if (chosen && chosen.extension === extension) return chosen;
  const defaultTemplateId = DEFAULT_TEMPLATE_BY_EXTENSION.get(extension);
  return defaultTemplateId ? (WORKSPACE_FILE_TEMPLATE_BY_ID.get(defaultTemplateId) || null) : null;
}

/** A file a template makes. The first is the file that was named; the rest sit next to it. */
export type WorkspaceTemplateFile = { fileName: string; source: string };

// Create extension-aware starter source so new virtual files open with
// immediately usable Unity shader syntax instead of empty buffers. Most templates
// are one file; the split-pass templates add the .hlsl files their .shader includes.
export function buildWorkspaceTemplateFiles(fileName: string, templateId?: WorkspaceFileTemplateId): WorkspaceTemplateFile[] {
  const template = resolveWorkspaceFileTemplateDefinition(fileName, templateId);
  switch (template?.id) {
    case "shader-urp-unlit-split":
      return buildUnlitSplitTemplateFiles(fileName);
    case "shader-urp-lit-split":
      return buildLitSplitTemplateFiles(fileName);
    default:
      return [{ fileName, source: buildSingleFileSource(template, fileName) }];
  }
}

function buildSingleFileSource(template: WorkspaceFileTemplateDefinition | null, fileName: string): string {
  switch (template?.id) {
    case "shader-urp-unlit":
      return buildUnlitShaderTemplate(fileName);
    case "shader-urp-lit":
      return buildLitShaderTemplate(fileName);
    case "shader-urp-simplelit":
      return buildSimpleLitShaderTemplate(fileName);
    case "shader-urp-ugui-image":
      return buildUguiImageShaderTemplate(fileName);
    case "shader-urp-fullscreen-blit":
      return buildFullscreenBlitShaderTemplate(fileName);
    case "shader-urp-particles-unlit":
      return buildParticlesUnlitShaderTemplate(fileName);
    case "urtshader-unified-rt":
      return buildUrtShaderTemplate(fileName);
    case "hlsl-urp-include":
      return buildHlslTemplate(fileName);
    case "hlsl-shadergraph-custom-function":
      return buildShaderGraphCustomFunctionTemplate(fileName);
    case "hlsli-shared-include":
      return buildHlsliTemplate(fileName);
    case "cginc-legacy-include":
      return buildCgincTemplate(fileName);
    case "compute-rwtexture-kernel":
      return buildComputeTemplate(fileName);
    case "txt-empty":
      return buildTextTemplate();
    default:
      return "";
  }
}
