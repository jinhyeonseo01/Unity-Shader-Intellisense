import type { ViewerManifest } from "../types";

// Start page (Quick start tab): hand-picked files grouped by topic, the ones
// people read most when learning URP shaders. Paths that a URP version lacks
// are dropped, so a topic may show fewer files or none. check-index fails when a
// listed file is missing or only forwards to its *.deprecated.hlsl, so a package
// update shows which entries to replace.
export type QuickStartGroupKind =
  | "surface"
  | "lighting"
  | "shadows"
  | "foundations"
  | "math"
  | "screen"
  | "post"
  | "deferred"
  | "special"
  | "compute"
  | "legacy";

export type QuickStartGroup = {
  kind: QuickStartGroupKind;
  fileIds: string[];
};

export const QUICK_START_TAB_ID = "__quick_start__";

export const QUICK_START_TOPICS: ReadonlyArray<readonly [QuickStartGroupKind, readonly string[]]> = [
  ["surface", [
    "Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader",
    "Packages/com.unity.render-pipelines.universal/Shaders/LitInput.hlsl",
    "Packages/com.unity.render-pipelines.universal/Shaders/LitFeatures.hlsl",
    "Packages/com.unity.render-pipelines.universal/Shaders/LitForwardPass.hlsl",
    "Packages/com.unity.render-pipelines.universal/Shaders/SimpleLit.shader",
    "Packages/com.unity.render-pipelines.universal/Shaders/Unlit.shader",
    "Packages/com.unity.render-pipelines.universal/Shaders/ComplexLit.shader",
    "Packages/com.unity.render-pipelines.universal/Shaders/BakedLit.shader",
  ]],
  ["lighting", [
    "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl",
    "Packages/com.unity.render-pipelines.universal/ShaderLibrary/BRDF.hlsl",
    "Packages/com.unity.render-pipelines.universal/ShaderLibrary/RealtimeLights.hlsl",
    "Packages/com.unity.render-pipelines.universal/ShaderLibrary/GlobalIllumination.hlsl",
    "Packages/com.unity.render-pipelines.universal/ShaderLibrary/AmbientOcclusion.hlsl",
    "Packages/com.unity.render-pipelines.core/ShaderLibrary/BSDF.hlsl",
    "Packages/com.unity.render-pipelines.core/ShaderLibrary/ImageBasedLighting.hlsl",
    "Packages/com.unity.render-pipelines.core/ShaderLibrary/CommonLighting.hlsl",
  ]],
  ["shadows", [
    "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Shadows.hlsl",
    "Packages/com.unity.render-pipelines.universal/Shaders/ShadowCasterPass.hlsl",
    "Packages/com.unity.render-pipelines.core/ShaderLibrary/Shadow/ShadowSamplingTent.hlsl",
  ]],
  ["foundations", [
    "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl",
    "Packages/com.unity.render-pipelines.core/ShaderLibrary/SpaceTransforms.hlsl",
    "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Input.hlsl",
    "Packages/com.unity.render-pipelines.universal/ShaderLibrary/UnityInput.hlsl",
    "Packages/com.unity.render-pipelines.universal/ShaderLibrary/ShaderVariablesFunctions.hlsl",
    "Packages/com.unity.render-pipelines.universal/ShaderLibrary/SurfaceData.hlsl",
  ]],
  ["math", [
    "Packages/com.unity.render-pipelines.core/ShaderLibrary/Common.hlsl",
    "Packages/com.unity.render-pipelines.core/ShaderLibrary/Color.hlsl",
    "Packages/com.unity.render-pipelines.core/ShaderLibrary/Packing.hlsl",
    "Packages/com.unity.render-pipelines.core/ShaderLibrary/CommonMaterial.hlsl",
    "Packages/com.unity.render-pipelines.core/ShaderLibrary/Texture.hlsl",
    "Packages/com.unity.render-pipelines.core/ShaderLibrary/Macros.hlsl",
    "Packages/com.unity.render-pipelines.core/ShaderLibrary/Random.hlsl",
  ]],
  ["screen", [
    "Packages/com.unity.render-pipelines.universal/Shaders/DepthOnlyPass.hlsl",
    "Packages/com.unity.render-pipelines.universal/Shaders/DepthNormalsPass.hlsl",
    "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareDepthTexture.hlsl",
    "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareNormalsTexture.hlsl",
    "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareOpaqueTexture.hlsl",
    "Packages/com.unity.render-pipelines.universal/ShaderLibrary/SSAO.hlsl",
    "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DistanceFog.hlsl",
  ]],
  ["post", [
    "Packages/com.unity.render-pipelines.universal/Shaders/PostProcessing/UberPost.shader",
    "Packages/com.unity.render-pipelines.universal/Shaders/PostProcessing/Common.hlsl",
    "Packages/com.unity.render-pipelines.universal/Shaders/PostProcessing/Bloom.shader",
    "Packages/com.unity.render-pipelines.universal/Shaders/PostProcessing/TemporalAA.shader",
    "Packages/com.unity.render-pipelines.universal/Shaders/PostProcessing/BokehDepthOfField.shader",
    "Packages/com.unity.render-pipelines.universal/Shaders/PostProcessing/FinalPost.shader",
    "Packages/com.unity.render-pipelines.core/Runtime/Utilities/Blit.hlsl",
  ]],
  ["deferred", [
    "Packages/com.unity.render-pipelines.universal/Shaders/LitGBufferPass.hlsl",
    "Packages/com.unity.render-pipelines.universal/ShaderLibrary/GBufferOutput.hlsl",
    "Packages/com.unity.render-pipelines.universal/ShaderLibrary/GBufferCommon.hlsl",
    "Packages/com.unity.render-pipelines.universal/ShaderLibrary/GBufferInput.hlsl",
    "Packages/com.unity.render-pipelines.universal/Shaders/Utils/StencilDeferred.shader",
  ]],
  ["special", [
    "Packages/com.unity.render-pipelines.universal/Shaders/Particles/ParticlesLit.shader",
    "Packages/com.unity.render-pipelines.universal/Shaders/Particles/ParticlesLitForwardPass.hlsl",
    "Packages/com.unity.render-pipelines.universal/Shaders/Terrain/TerrainLit.shader",
    "Packages/com.unity.render-pipelines.universal/Shaders/2D/Sprite-Lit-Default.shader",
    "Packages/com.unity.render-pipelines.universal/Shaders/2D/Include/Lit2DCommon.hlsl",
  ]],
  ["compute", [
    "Packages/com.unity.render-pipelines.universal/Runtime/MipGen/Shaders/DepthPyramid.compute",
    "Packages/com.unity.render-pipelines.universal/Runtime/MipGen/Shaders/ColorPyramid.compute",
    "Packages/com.unity.render-pipelines.core/Runtime/STP/StpTaa.compute",
  ]],
  ["legacy", [
    "<BUILTIN>/UnityCG.cginc",
    "<BUILTIN>/Lighting.cginc",
    "<BUILTIN>/AutoLight.cginc",
    "<BUILTIN>/UnityGlobalIllumination.cginc",
  ]],
];

export function buildQuickStartGroups(files: ViewerManifest["files"]): QuickStartGroup[] {
  const known = new Set(files.map((file) => file.fileId));
  return QUICK_START_TOPICS
    .map(([kind, ids]) => ({ kind, fileIds: ids.filter((id) => known.has(id)) }))
    .filter((group) => group.fileIds.length > 0);
}

export function isQuickStartTabId(fileId: string | null | undefined): boolean {
  return String(fileId || "") === QUICK_START_TAB_ID;
}
