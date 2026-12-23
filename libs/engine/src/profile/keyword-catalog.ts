// The keywords of Unity's own shaders by what turns them on, for the lists
// that let a user set any of them one by one.
import { SHADER_GRAPH_DEFINES, UNITY_IMPLICIT_KEYWORDS, UNITY_SETTING_DEFINES } from "../unit/unity-pass-unit";
import type { KeywordGroup } from "./build-profile";
import { RENDERING_ENVIRONMENT_KEYWORDS } from "./rendering-environment";

// Curated keyword lists, grouped by what turns the
// keyword on (2026-12-01 review: URP C# controllers traced in
// docs/reviews/unity-injected-defines-2026-12-01.md):
//   urp-lighting       URP Asset / Renderer settings: lights, shadows, rendering path
//   gi-probe           URP Asset and Lighting settings: probes, SH, lightmap sampling, mixed lighting
//   renderer-features  Renderer Features: SSAO, decals, screen-space shadows and reflection
//   engine-platform    per object or engine state: lightmaps baked, instancing, fog, XR, LOD, debug
//   material-surface   the material inspector (per shader family)
//   shader-graph       defines of Shader Graph's generated code (not keywords)
//   unity-settings     Unity Player settings (defines, not keywords)
//   post-processing / pipeline-utility  keywords of specific passes
// Keywords only (except unity-settings and shader-graph): every name is declared by a
// `#pragma multi_compile*/shader_feature*` in the packages or by Unity on every
// pass (`pnpm check:keywords`); platform defines such as SHADER_API_* come from
// the analysis platform. Whoever shows the sections shows a shader's keywords
// outside them on their own.
export const KEYWORD_SECTIONS = [
  {
    // UniversalRenderPipelineAsset / UniversalRendererData -> ForwardLights,
    // shadow caster passes, ScriptableRenderer, DeferredLights.
    id: "urp-lighting",
    names: [
      "_MAIN_LIGHT_SHADOWS",
      "_MAIN_LIGHT_SHADOWS_CASCADE",
      "_ADDITIONAL_LIGHTS",
      "_ADDITIONAL_LIGHTS_VERTEX",
      "_ADDITIONAL_LIGHT_SHADOWS",
      "_SHADOWS_SOFT",
      "_SHADOWS_SOFT_LOW",
      "_SHADOWS_SOFT_MEDIUM",
      "_SHADOWS_SOFT_HIGH",
      "_LIGHT_LAYERS",
      "_LIGHT_COOKIES",
      "_LIGHT_FALLOFF_QUADRATIC",
      "_EXPOSURE",
      "_CLUSTER_LIGHT_LOOP",
      "_WRITE_RENDERING_LAYERS",
      "_RENDER_PASS_ENABLED",
      "_GBUFFER_NORMALS_OCT",
      "LOD_FADE_CROSSFADE",
      "_ENABLE_ALPHA_OUTPUT",
    ],
  },
  {
    // URP Asset (probes, SH evaluation, lightmap sampling) and the Lighting
    // window's mixed lighting mode.
    id: "gi-probe",
    names: [
      "PROBE_VOLUMES_L1",
      "PROBE_VOLUMES_L2",
      "EVALUATE_SH_MIXED",
      "EVALUATE_SH_VERTEX",
      "LIGHTMAP_BICUBIC_SAMPLING",
      "_REFLECTION_PROBE_BLENDING",
      "_REFLECTION_PROBE_BOX_PROJECTION",
      "_REFLECTION_PROBE_ATLAS",
      "REFLECTION_PROBE_ROTATION",
      "LIGHTMAP_SHADOW_MIXING",
      "SHADOWS_SHADOWMASK",
      "USE_LEGACY_LIGHTMAPS",
    ],
  },
  {
    // Renderer Features added to the Renderer asset.
    id: "renderer-features",
    names: [
      "_SCREEN_SPACE_OCCLUSION",
      "_SCREEN_SPACE_IRRADIANCE",
      "_MAIN_LIGHT_SHADOWS_SCREEN",
      "_DBUFFER_MRT1",
      "_DBUFFER_MRT2",
      "_DBUFFER_MRT3",
      "_SCREEN_SPACE_REFLECTION",
      "_WRITE_SMOOTHNESS",
      "_FOG_ANALYTIC",
      "_FOG_VOLUMETRIC",
      "_VOLUMETRIC_FOG",
    ],
  },
  {
    // Set per draw by the engine or the frame, not by a setting: baked
    // lightmaps on the object, instancing, fog mode, XR, shadow pass, debug views.
    id: "engine-platform",
    names: [
      "LIGHTMAP_ON",
      "DIRLIGHTMAP_COMBINED",
      "DYNAMICLIGHTMAP_ON",
      "INSTANCING_ON",
      "DOTS_INSTANCING_ON",
      "FOG_LINEAR",
      "FOG_EXP",
      "FOG_EXP2",
      "STEREO_INSTANCING_ON",
      "STEREO_MULTIVIEW_ON",
      "STEREO_CUBEMAP_RENDER_ON",
      "UNITY_SINGLE_PASS_STEREO",
      "_FOVEATED_RENDERING_NON_UNIFORM_RASTER",
      "APPLICATION_SPACE_WARP_MOTION_TRANSPARENT",
      "_CASTING_PUNCTUAL_LIGHT_SHADOW",
      "DEBUG_DISPLAY",
      "EDITOR_VISUALIZATION",
    ],
  },
  {
    // Material inspector keywords: Lit / SimpleLit / ComplexLit, then
    // Terrain and Particles.
    id: "material-surface",
    names: [
      "_SURFACE_TYPE_TRANSPARENT",
      "_ALPHATEST_ON",
      "_ALPHAPREMULTIPLY_ON",
      "_ALPHAMODULATE_ON",
      "_NORMALMAP",
      "_PARALLAXMAP",
      "_EMISSION",
      "_METALLICSPECGLOSSMAP",
      "_SMOOTHNESS_TEXTURE_ALBEDO_CHANNEL_A",
      "_OCCLUSIONMAP",
      "_SPECULAR_SETUP",
      "_SPECULARHIGHLIGHTS_OFF",
      "_ENVIRONMENTREFLECTIONS_OFF",
      "_SCREENSPACEREFLECTIONS_OFF",
      "_RECEIVE_SHADOWS_OFF",
      "_TRANSPARENT_RECEIVE_FOG",
      "_DETAIL_MULX2",
      "_DETAIL_SCALED",
      "_CLEARCOAT",
      "_CLEARCOATMAP",
      "_ADD_PRECOMPUTED_VELOCITY",
      "_SPECGLOSSMAP",
      "_SPECULAR_COLOR",
      "_GLOSSINESS_FROM_BASE_ALPHA",
      "_MASKMAP",
      "_TERRAIN_BLEND_HEIGHT",
      "_TERRAIN_INSTANCED_PERPIXEL_NORMAL",
      "_SOFTPARTICLES_ON",
      "_FADING_ON",
      "_DISTORTION_ON",
      "_FLIPBOOKBLENDING_ON",
      "_COLOROVERLAY_ON",
      "_COLORCOLOR_ON",
      "_COLORADDSUBDIFF_ON",
    ],
  },
  {
    // Not keywords: Shader Graph writes these into the shaders it generates
    // (SHADER_GRAPH_DEFINES); the analysis defines them when enabled.
    id: "shader-graph",
    names: [...SHADER_GRAPH_DEFINES],
  },
  {
    // Not keywords: Unity defines these from Player settings (measured with the
    // define probe). The analysis predefines them when enabled (UNITY_SETTING_DEFINES).
    id: "unity-settings",
    names: [...UNITY_SETTING_DEFINES],
  },
  {
    // Post-processing, final blit and lens flare passes (2026-11-27 survey of
    // the keywords the packages declare).
    id: "post-processing",
    names: [
      "_LINEAR_TO_SRGB_CONVERSION",
      "HDR_ENCODING",
      "_HDR_OVERLAY",
      "_TONEMAP_ACES",
      "_TONEMAP_NEUTRAL",
      "_TONEMAP_AGX",
      "_FILM_GRAIN",
      "_DITHERING",
      "_GAMMA_20",
      "_USE_FAST_SRGB_LINEAR_CONVERSION",
      "HDR_COLORSPACE_CONVERSION",
      "HDR_COLORSPACE_CONVERSION_AND_ENCODING",
      "_HDR_GRADING",
      "_BLOOM_HQ",
      "_POINT_SAMPLING",
      "_FXAA",
      "SCREEN_COORD_OVERRIDE",
      "HDR_INPUT",
      "_MSAA_2",
      "_MSAA_4",
      "_RCAS",
      "_EASU_RCAS_AND_HDR_INPUT",
      "_HIGH_QUALITY_SAMPLING",
      "FLARE_INVERSE_SDF",
      "FLARE_OPENGL3_OR_OPENGLCORE",
      "FLARE_HAS_OCCLUSION",
      "_GENERIC",
      "_UNIT_DISTANCE",
      "_GAMMA_20_AND_HDR_INPUT",
      "_SMAA_PRESET_LOW",
      "_SMAA_PRESET_MEDIUM",
      "_SMAA_PRESET_HIGH",
      "TAA_LOW_PRECISION_SOURCE",
      "_DISTORTION",
      "_CHROMATIC_ABERRATION",
      "_BLOOM_LQ",
      "_BLOOM_LQ_DIRT",
      "_BLOOM_HQ_DIRT",
    ],
  },
  {
    // 2D, SpeedTree, deferred lights, SSAO and copy/blit utility passes.
    id: "pipeline-utility",
    names: [
      "SKINNED_SPRITE",
      "DISABLE_TEXTURE2D_X_ARRAY",
      "USE_SHAPE_LIGHT_TYPE_0",
      "USE_SHAPE_LIGHT_TYPE_1",
      "USE_SHAPE_LIGHT_TYPE_2",
      "USE_SHAPE_LIGHT_TYPE_3",
      "EFFECT_BUMP",
      "EFFECT_HUE_VARIATION",
      "_DEFERRED_MIXED_LIGHTING",
      "USE_NORMAL_MAP",
      "USE_SHADOW_MAP",
      "USE_ADDITIVE_BLENDING",
      "USE_VOLUMETRIC",
      "USE_POINT_LIGHT_COOKIES",
      "LIGHT_QUALITY_FAST",
      "NOT_TRANSFORMABLE",
      "GEOM_TYPE_BRANCH",
      "GEOM_TYPE_BRANCH_DETAIL",
      "GEOM_TYPE_FROND",
      "GEOM_TYPE_LEAF",
      "GEOM_TYPE_MESH",
      "BILLBOARD_FACE_CAMERA_POS",
      "_WINDQUALITY_NONE",
      "_WINDQUALITY_FAST",
      "_WINDQUALITY_BETTER",
      "_WINDQUALITY_BEST",
      "_WINDQUALITY_PALM",
      "EFFECT_BILLBOARD",
      "EFFECT_SUBSURFACE",
      "EFFECT_EXTRA_TEX",
      "_HIZ_TRACE",
      "_REFINE_DEPTH",
      "_USE_MOTION_VECTORS",
      "_DEPTH_MSAA_2",
      "_DEPTH_MSAA_4",
      "_DEPTH_MSAA_8",
      "_OUTPUT_DEPTH",
      "BLIT_DECODE_HDR",
      "_MSAA_2X",
      "_MSAA_4X",
      "_MSAA_8X",
      "_GTAO_MODE",
      "_INTERLEAVED_GRADIENT",
      "_BLUE_NOISE",
      "_SOURCE_DEPTH_LOW",
      "_SOURCE_DEPTH_MEDIUM",
      "_SOURCE_DEPTH_HIGH",
      "_SOURCE_DEPTH_NORMALS",
      "_ORTHOGRAPHIC",
      "_SAMPLE_COUNT_LOW",
      "_SAMPLE_COUNT_MEDIUM",
      "_SAMPLE_COUNT_HIGH",
      "_SPOT",
      "_POINT",
      "_DEFERRED_MAIN_LIGHT",
      "_DEFERRED_FIRST_LIGHT",
      "XR_OCCLUSION_MESH_COMBINED",
    ],
  },
] as const satisfies ReadonlyArray<{ id: string; names: readonly string[] }>;

/**
 * The listed keywords of which a pass uses one at a time: those that Unity's
 * passes declare in one group. A pass can declare some of them only
 * (`pnpm check:keywords` compares them with the packages).
 */
export const KEYWORD_CHOICES: readonly (readonly string[])[] = [
  ["_MAIN_LIGHT_SHADOWS", "_MAIN_LIGHT_SHADOWS_CASCADE", "_MAIN_LIGHT_SHADOWS_SCREEN"],
  ["_ADDITIONAL_LIGHTS_VERTEX", "_ADDITIONAL_LIGHTS"],
  ["_SHADOWS_SOFT", "_SHADOWS_SOFT_LOW", "_SHADOWS_SOFT_MEDIUM", "_SHADOWS_SOFT_HIGH"],
  ["PROBE_VOLUMES_L1", "PROBE_VOLUMES_L2"],
  ["EVALUATE_SH_MIXED", "EVALUATE_SH_VERTEX"],
  ["_DBUFFER_MRT1", "_DBUFFER_MRT2", "_DBUFFER_MRT3"],
  ["_FOG_ANALYTIC", "_FOG_VOLUMETRIC"],
  ["FOG_LINEAR", "FOG_EXP", "FOG_EXP2"],
  ["STEREO_INSTANCING_ON", "STEREO_MULTIVIEW_ON"],
  ["_ALPHAPREMULTIPLY_ON", "_ALPHAMODULATE_ON"],
  ["_DETAIL_MULX2", "_DETAIL_SCALED"],
  ["_CLEARCOAT", "_CLEARCOATMAP"],
  ["_SPECGLOSSMAP", "_SPECULAR_COLOR"],
  ["_COLOROVERLAY_ON", "_COLORCOLOR_ON", "_COLORADDSUBDIFF_ON"],
  ["_GAMMA_20", "_LINEAR_TO_SRGB_CONVERSION", "_GAMMA_20_AND_HDR_INPUT"],
  ["HDR_INPUT", "HDR_COLORSPACE_CONVERSION", "HDR_ENCODING", "HDR_COLORSPACE_CONVERSION_AND_ENCODING"],
  ["_HDR_GRADING", "_TONEMAP_ACES", "_TONEMAP_NEUTRAL", "_TONEMAP_AGX"],
  ["_BLOOM_LQ", "_BLOOM_HQ", "_BLOOM_LQ_DIRT", "_BLOOM_HQ_DIRT"],
  ["_POINT_SAMPLING", "_RCAS", "_EASU_RCAS_AND_HDR_INPUT"],
  ["_MSAA_2", "_MSAA_4"],
  ["_GENERIC", "_UNIT_DISTANCE"],
  ["_SMAA_PRESET_LOW", "_SMAA_PRESET_MEDIUM", "_SMAA_PRESET_HIGH"],
  ["GEOM_TYPE_BRANCH", "GEOM_TYPE_BRANCH_DETAIL", "GEOM_TYPE_FROND", "GEOM_TYPE_LEAF", "GEOM_TYPE_MESH"],
  ["_WINDQUALITY_NONE", "_WINDQUALITY_FAST", "_WINDQUALITY_BETTER", "_WINDQUALITY_BEST", "_WINDQUALITY_PALM"],
  ["_DEPTH_MSAA_2", "_DEPTH_MSAA_4", "_DEPTH_MSAA_8"],
  ["_MSAA_2X", "_MSAA_4X", "_MSAA_8X"],
  ["_INTERLEAVED_GRADIENT", "_BLUE_NOISE"],
  ["_SOURCE_DEPTH_LOW", "_SOURCE_DEPTH_MEDIUM", "_SOURCE_DEPTH_HIGH", "_SOURCE_DEPTH_NORMALS"],
  ["_SAMPLE_COUNT_LOW", "_SAMPLE_COUNT_MEDIUM", "_SAMPLE_COUNT_HIGH"],
  ["_SPOT", "_POINT"],
];

export type KeywordSectionId = (typeof KEYWORD_SECTIONS)[number]["id"];

/** The names of the sections that apply in a pass that does not declare them. */
export const UNDECLARED_KEYWORDS: readonly string[] = [...UNITY_SETTING_DEFINES, ...SHADER_GRAPH_DEFINES, ...UNITY_IMPLICIT_KEYWORDS];

/** What decides a group in Unity. `scene`: the object, the scene or a script. */
export type KeywordOwner = "environment" | "material" | "scene";

const MATERIAL_KEYWORDS: ReadonlySet<string> = new Set(KEYWORD_SECTIONS.find(({ id }) => id === "material-surface")!.names);

export function keywordOwner({ kind, options }: Pick<KeywordGroup, "kind" | "options">): KeywordOwner {
  if (options.some((option) => RENDERING_ENVIRONMENT_KEYWORDS.has(option))) return "environment";
  return kind === "shader_feature" || options.some((option) => MATERIAL_KEYWORDS.has(option)) ? "material" : "scene";
}
