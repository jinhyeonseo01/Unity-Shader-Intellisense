import {
  createInitialVirtualWorkspaceState,
  createVirtualFile,
  createVirtualFileGroup,
  listVirtualWorkspaceSupportedExtensions,
} from "../../../apps/site/src/scripts/shader-ide/state/virtual-workspace-state";
import {
  buildWorkspaceTemplateFiles,
  listWorkspaceFileTemplates,
  type WorkspaceFileTemplateId,
} from "../../../apps/site/src/scripts/shader-ide/workspace/file-templates";

// The source of the file a template makes under the given name.
function templateSource(fileName: string, templateId?: WorkspaceFileTemplateId): string {
  return buildWorkspaceTemplateFiles(fileName, templateId)[0]!.source;
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function expectOk<T extends { ok: true }>(value: T | { ok: false; reason: string }, message: string): T {
  const detail = value.ok ? "" : `: ${value.reason}`;
  assert(value.ok, `${message}${detail}`);
  return value;
}

function assertIncludesAll(source: string, needles: string[], label: string): void {
  for (const needle of needles) {
    assert(source.includes(needle), `${label}: missing ${needle}`);
  }
}

async function main() {
  const workspace = createInitialVirtualWorkspaceState("workspace-file-template-fixture");
  const supportedExtensions = listVirtualWorkspaceSupportedExtensions();

  assert(
    JSON.stringify(supportedExtensions) === JSON.stringify([
      "cginc",
      "compute",
      "hlsl",
      "hlsli",
      "shader",
      "txt",
      "urtshader",
    ]),
    "workspace should keep the reviewed supported extension set without silently dropping active formats",
  );

  const workspaceTemplates = listWorkspaceFileTemplates();
  assert(
    JSON.stringify(workspaceTemplates.map((template) => template.id)) === JSON.stringify([
      "shader-urp-unlit",
      "shader-urp-unlit-split",
      "shader-urp-lit",
      "shader-urp-lit-split",
      "shader-urp-simplelit",
      "shader-urp-fullscreen-blit",
      "shader-urp-ugui-image",
      "shader-urp-particles-unlit",
      "hlsl-shadergraph-custom-function",
      "hlsl-urp-include",
      "compute-rwtexture-kernel",
      "urtshader-unified-rt",
      "hlsli-shared-include",
      "cginc-legacy-include",
      "txt-empty",
    ]),
    "workspace create-file picker should list the reviewed starters, Unlit first as the plain .shader default",
  );

  const first = expectOk(
    createVirtualFile(workspace, workspace.rootPath, "Starter.hlsl", ""),
    "first workspace file create should succeed",
  );
  const second = expectOk(
    createVirtualFile(workspace, workspace.rootPath, "Starter.hlsl", ""),
    "duplicate workspace file create should auto-suffix",
  );
  const third = expectOk(
    createVirtualFile(workspace, workspace.rootPath, "Starter.hlsl", ""),
    "third workspace file create should keep incrementing suffixes",
  );
  const shaderPeer = expectOk(
    createVirtualFile(workspace, workspace.rootPath, "Starter.shader", ""),
    "same stem with different extension should still be allowed",
  );
  const urtWrapper = expectOk(
    createVirtualFile(workspace, workspace.rootPath, "Starter.urtshader", ""),
    "urtshader workspace file create should succeed",
  );

  assert(first.file.path === "Assets/Starter.hlsl", "first duplicate candidate should keep the original path");
  assert(second.file.path === "Assets/Starter_1.hlsl", "second duplicate candidate should use _1 suffix");
  assert(third.file.path === "Assets/Starter_2.hlsl", "third duplicate candidate should use _2 suffix");
  assert(shaderPeer.file.path === "Assets/Starter.shader", "same stem with a different extension should stay distinct");
  assert(urtWrapper.file.language === "hlsl", "urtshader wrappers should use the HLSL workspace language");

  const unlitTemplate = templateSource("Starter.shader");
  assertIncludesAll(
    unlitTemplate,
    [
      'Name "Unlit"',
      "TEXTURE2D(_BaseMap);",
      "CBUFFER_START(UnityPerMaterial)",
      "half4 SampleBaseMap(float2 uv)",
      "AlphaDiscard(texColor.a * _BaseColor.a, _Cutoff)",
      "BlendDistanceFogExposed(color, input.positionCS, GetPreExposureMultiplier())",
      '"LightMode" = "UniversalGBuffer"',
      "PackGBuffersSurfaceData(surfaceData, inputData,",
      "GBufferOutputFormat.hlsl",
      '"LightMode" = "DepthOnly"',
      '"LightMode" = "DepthNormalsOnly"',
      "UnlitDepthNormalsPass.hlsl",
    ],
    "plain .shader files should start from the URP Unlit-shaped template",
  );
  // URP 17.7 deprecated SurfaceInput.hlsl (a material declares its own textures) and the
  // two-stage fog API; pnpm oracle:templates compiles the templates without any deprecated header.
  assert(!unlitTemplate.includes("SurfaceInput.hlsl") && !unlitTemplate.includes("MixFog"), "Unlit template should keep to the URP 17.7 API");

  const litTemplate = templateSource("Starter.shader", "shader-urp-lit");
  assertIncludesAll(
    litTemplate,
    [
      '"LightMode" = "UniversalForward"',
      '"LightMode" = "UniversalGBuffer"',
      '"LightMode" = "ShadowCaster"',
      '"LightMode" = "DepthNormals"',
      '"LightMode" = "Meta"',
      "LitVaryings LitVertex(LitAttributes input)",
      "InitializeBakedGI(giParams, inputData.bakedGI, inputData.shadowMask);",
      "UniversalFragmentPBR(inputData, surfaceData,",
      "PackGBuffersBRDFData(brdfData, inputData,",
      "half4 SurfaceMetaFragment(Varyings input) : SV_Target",
    ],
    "Lit template should hold forward and GBuffer passes sharing one vertex stage",
  );

  const shaderTemplate = templateSource("Starter.shader", "shader-urp-simplelit");
  assertIncludesAll(
    shaderTemplate,
    [
      '"LightMode" = "UniversalForwardOnly"',
      '"LightMode" = "DepthNormalsOnly"',
      "#pragma multi_compile_fragment _ _CLUSTER_LIGHT_LOOP",
      "#pragma multi_compile_fragment _ _SHADOWS_SOFT _SHADOWS_SOFT_LOW _SHADOWS_SOFT_MEDIUM _SHADOWS_SOFT_HIGH",
      "#pragma multi_compile_fragment _ _SCREEN_SPACE_OCCLUSION",
      "#pragma multi_compile _ _LIGHT_LAYERS",
      "UniversalFragmentBlinnPhong(inputData, surfaceData, true, false, true, false)",
      "GetShadowCoord(vertexInput, false)",
      "VertexLighting(vertexInput.positionWS, normalInput.normalWS)",
      "ShadowCasterPass.hlsl",
      "DepthOnlyPass.hlsl",
      "DepthNormalsPass.hlsl",
      "UniversalMetaPass.hlsl",
      "#pragma fragment SurfaceMetaFragment",
    ],
    "Simple Lit template should keep the expected forward-only starter contract",
  );
  assert(!shaderTemplate.includes('"UniversalGBuffer"'), "Simple Lit template stays forward-only");
  assert(
    !shaderTemplate.includes("_FORWARD_PLUS"),
    "Unity 6 / URP 17 shader template should not use the deprecated _FORWARD_PLUS keyword",
  );

  const hlslTemplate = templateSource("Starter.hlsl");
  assertIncludesAll(
    hlslTemplate,
    [
      "ShaderLibrary/Core.hlsl",
      "ShaderLibrary/Lighting.hlsl",
      "GetMainLight(TransformWorldToShadowCoord(surface.positionWS, false), true, false)",
      "SampleSH(normalWS)",
    ],
    "URP 17.7 HLSL template should use current URP lighting helpers",
  );

  // A split template makes the .shader and the .hlsl files it includes by name, next to it.
  const includesOf = (source: string): string[] =>
    [...source.matchAll(/^\s*#include "([^"]+)"/gm)].map((match) => match[1]!).filter((name) => !name.startsWith("Packages/"));
  for (const [templateId, mainName, expected] of [
    ["shader-urp-unlit-split", "Ground.shader", ["Ground.shader", "GroundInput.hlsl", "GroundForwardPass.hlsl", "GroundGBufferPass.hlsl"]],
    ["shader-urp-lit-split", "Ground.shader", ["Ground.shader", "GroundInput.hlsl", "GroundPassCommon.hlsl", "GroundForwardPass.hlsl", "GroundGBufferPass.hlsl"]],
  ] as const) {
    const files = buildWorkspaceTemplateFiles(mainName, templateId);
    assert(JSON.stringify(files.map((file) => file.fileName)) === JSON.stringify(expected), `${templateId} should make ${expected.join(", ")}`);
    const names = new Set(files.map((file) => file.fileName));
    for (const file of files) {
      for (const name of includesOf(file.source)) assert(names.has(name), `${templateId}: ${file.fileName} includes ${name}, which the template does not make`);
    }
    assert(files.slice(1).every((file) => file.source.startsWith("#ifndef ")), `${templateId}: every .hlsl should be include-guarded`);
  }

  // A second split Lit in the same folder takes the next free name for the whole group.
  const splitWorkspace = createInitialVirtualWorkspaceState("workspace-file-template-split-fixture");
  const build = (name: string) => buildWorkspaceTemplateFiles(name, "shader-urp-lit-split");
  expectOk(createVirtualFileGroup(splitWorkspace, splitWorkspace.rootPath, "CustomLit.shader", build), "first split Lit should be created");
  const secondGroup = expectOk(
    createVirtualFileGroup(splitWorkspace, splitWorkspace.rootPath, "CustomLit.shader", build),
    "second split Lit should be created",
  );
  assert(
    JSON.stringify(secondGroup.files.map((file) => file.path)) === JSON.stringify([
      "Assets/CustomLit_1.shader",
      "Assets/CustomLit_1Input.hlsl",
      "Assets/CustomLit_1PassCommon.hlsl",
      "Assets/CustomLit_1ForwardPass.hlsl",
      "Assets/CustomLit_1GBufferPass.hlsl",
    ]),
    "the second split Lit should suffix every file of the group",
  );
  assert(secondGroup.files[0]!.source.includes('#include "CustomLit_1Input.hlsl"'), "the suffixed .shader should include the suffixed files");

  const shaderGraphTemplate = templateSource("ShaderGraphCustomFunction.hlsl", "hlsl-shadergraph-custom-function");
  assertIncludesAll(
    shaderGraphTemplate,
    [
      "Unity 6 Shader Graph Custom Function (File mode) starter.",
      "Name: ShaderGraphCustomFunction",
      "ShaderGraphCustomFunction_float",
      "ShaderGraphCustomFunction_half",
      "#if defined(SHADERGRAPH_PREVIEW)",
      "ShaderGraphCustomFunctionRuntimeMask_float",
      "ShaderGraphCustomFunctionRuntimeMask_half",
    ],
    "shader-graph custom-function HLSL template should keep preview-aware float/half entrypoints and naming guidance",
  );

  const uiShaderTemplate = templateSource("CanvasImage.shader", "shader-urp-ugui-image");
  assertIncludesAll(
    uiShaderTemplate,
    [
      '"CanUseSpriteAtlas" = "True"',
      "ZTest [unity_GUIZTestMode]",
      "Blend SrcAlpha OneMinusSrcAlpha",
      "Stencil",
      "#pragma multi_compile_local _ UNITY_UI_CLIP_RECT",
      "#pragma multi_compile_local _ UNITY_UI_ALPHACLIP",
      "float4 _ClipRect;",
      "color.a *= m.x * m.y;",
      "TransformObjectToHClip(input.positionOS.xyz)",
      "output.uv = input.uv;",
    ],
    "uGUI image shader template should keep the CanvasRenderer, stencil, and RectMask2D-oriented UI contract",
  );
  assert(
    !uiShaderTemplate.includes("UNITY_UV_STARTS_AT_TOP"),
    "uGUI image shader template should not switch vertex transform paths based on UNITY_UV_STARTS_AT_TOP",
  );
  assert(
    !uiShaderTemplate.includes("TransformModelToHClip"),
    "uGUI image shader template should rely on TransformObjectToHClip instead of a custom clip-space helper",
  );
  assert(
    !uiShaderTemplate.includes("_MainTex_ST"),
    "uGUI image shader template should keep sprite UVs unchanged by default",
  );
  assert(
    !uiShaderTemplate.includes("color.rgb *= color.a;"),
    "uGUI image shader template should use the conservative straight-alpha UI blend path by default",
  );
  assert(
    !uiShaderTemplate.includes("Lighting Off"),
    "uGUI image shader template should avoid legacy fixed-function lighting directives in the URP HLSL path",
  );

  const fullscreenShaderTemplate = templateSource("FullscreenBlit.shader", "shader-urp-fullscreen-blit");
  assertIncludesAll(
    fullscreenShaderTemplate,
    [
      'Shader "Hidden/Custom/Fullscreen/FullscreenBlit"',
      '#include "Packages/com.unity.render-pipelines.core/Runtime/Utilities/Blit.hlsl"',
      "#pragma vertex Vert",
      "SAMPLE_TEXTURE2D_X(_BlitTexture, sampler_LinearClamp, input.texcoord)",
      'Name "Fullscreen Blit"',
      "ZTest Always",
    ],
    "fullscreen blit shader template should follow the URP full-screen pass / blit texture contract",
  );
  assert(
    !fullscreenShaderTemplate.includes("TEXTURE2D_X(_BlitTexture);"),
    "fullscreen blit shader template should take _BlitTexture from Blit.hlsl instead of redeclaring it",
  );

  const particlesShaderTemplate = templateSource("ParticlesUnlit.shader", "shader-urp-particles-unlit");
  assertIncludesAll(
    particlesShaderTemplate,
    [
      'Shader "Custom/Particles/ParticlesUnlit"',
      '"LightMode" = "UniversalForward"',
      "Blend [_SrcBlend] [_DstBlend]",
      "half4 color : COLOR;",
      "DeclareDepthTexture.hlsl",
      "LinearEyeDepth(positionNDC.z / positionNDC.w, _ZBufferParams)",
      "#pragma shader_feature_local _SOFTPARTICLES_ON",
    ],
    "URP particles template should be a self-contained vertex-color particle shader with soft particles",
  );
  assert(
    !particlesShaderTemplate.includes("never_use_dxc") && !particlesShaderTemplate.includes("ParticlesUnlitForwardPass.hlsl"),
    "URP particles template should keep its pass in the file instead of including the package particle passes",
  );
  const hlsliTemplate = templateSource("Starter.hlsli");
  assertIncludesAll(
    hlsliTemplate,
    [
      "#ifndef STARTER_HLSLI",
      "struct StarterSurfaceData",
      "inline half3 StarterSafeNormal",
      "inline half StarterHalfLambert",
    ],
    "HLSLI template should be a reusable include-guarded shared helper skeleton",
  );

  const cgincTemplate = templateSource("Starter.cginc");
  assertIncludesAll(
    cgincTemplate,
    [
      "#ifndef STARTER_CGINC",
      "struct StarterCgSurface",
      "inline fixed StarterLambert",
      "inline fixed3 StarterApplyRamp",
    ],
    "CGINC template should stay legacy-friendly while keeping include guards",
  );

  const computeTemplate = templateSource("Starter.compute");
  assertIncludesAll(
    computeTemplate,
    [
      "#pragma kernel CSMain",
      "uint2 _ResultSize;",
      "float _TimeValue;",
      "float4 StarterEvaluateColor",
      "_Result[dispatchThreadID.xy] = StarterEvaluateColor(uv, _TimeValue);",
    ],
    "compute template should expose a practical minimal RWTexture kernel sample",
  );

  const urtTemplate = templateSource("Starter.urtshader");
  assertIncludesAll(
    urtTemplate,
    [
      "#pragma only_renderers",
      "#define UNIFIED_RT_GROUP_SIZE_X 64",
      "#define UNIFIED_RT_RAYGEN_FUNC StarterRayGen",
      '#include "Starter.hlsl"',
    ],
    "urtshader template should match the vendored Unified RT wrapper shape",
  );

  const textTemplate = templateSource("Notes.txt");
  assert(textTemplate === "", "txt template should start empty");

  // A template chosen from "New from Template" applies only while the typed name keeps its extension.
  assert(
    templateSource("Renamed.hlsl", "shader-urp-simplelit") === templateSource("Renamed.hlsl"),
    "a .shader template given an .hlsl name falls back to the .hlsl default",
  );
  assert(
    templateSource("Notes.txt", "shader-urp-unlit") === "",
    "a .shader template given a .txt name falls back to the empty .txt",
  );

  process.stdout.write("[check-workspace-file-templates] ok scenarios=16\n");
}

void main();
