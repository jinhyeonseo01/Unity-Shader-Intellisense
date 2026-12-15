import { DEFAULT_UNITY_PLATFORM, SHADER_GRAPH_DEFINES, UNITY_SETTING_DEFINES } from "@clerin/shader-engine/unit/unity-pass-unit";
import { RENDERING_ENVIRONMENT_KEYWORDS } from "@clerin/shader-engine/profile/rendering-environment";
export const HIGHLIGHT_EXTERNAL_MACRO_STORAGE_KEY = "shader-ide.highlight.externalMacros.v1";
// 3: keyword lists hold `#pragma` keywords only (platform defines removed),
// presets select one option per keyword group.
export const HIGHLIGHT_EXTERNAL_MACRO_SCHEMA_VERSION = 3;
export const HIGHLIGHT_MACRO_EXPORT_FILE_NAME = "shader-ide-highlight-macros.json";
export const DEFAULT_HIGHLIGHT_MACRO_PRESET_ID = "lit-default";

export const HIGHLIGHT_MACRO_TOKEN_REGEX = /^[A-Za-z_][A-Za-z0-9_]*$/;

export type HighlightMacroBuiltinGroupId =
  | "urp-lighting"
  | "gi-probe"
  | "renderer-features"
  | "material-surface"
  | "shader-graph"
  | "engine-platform"
  | "post-processing"
  | "pipeline-utility"
  | "unity-settings";

export type HighlightMacroSectionId =
  | "current-context"
  | HighlightMacroBuiltinGroupId
  | "saved-custom";

export type HighlightMacroPresetId =
  | "baseline-none"
  | "lit-default"
  | "complexlit-default"
  | "terrain-lit-default"
  | "lit-lightmapped"
  | "lit-dots-instanced"
  | "lit-motion-vectors"
  | "lit-xr-single-pass"
  | "unlit-default"
  | "simplelit-default"
  | "bakedlit-default"
  | "particles-unlit"
  | "particles-lit"
  | "speedtree8-default"
  | "custom";

// A material & shader preset: the keywords of the material, the object and
// the draw. URP settings and the scene are the rendering environment's
// (its own presets, bootstrap/rendering-environment-state.ts).
export type HighlightMacroPresetDescriptor = {
  presetId: Exclude<HighlightMacroPresetId, "custom">;
  macroNames: readonly string[];
  // The pass this preset describes: every material keyword is declared there,
  // at most one keyword per group (`pnpm check:keywords`).
  target: { shader: string; pass: string } | null;
};

export type HighlightMacroHelperDescriptor = {
  matchers: readonly string[];
  macroNames: readonly string[];
};

export type PersistedHighlightMacroSettings = {
  schemaVersion: number;
  selectedPresetId: string;
  enabledMacros: string[];
  savedCustomMacros?: string[];
  // Keyword JSON export (schema 3, R11): the rendering environment the keywords came from.
  renderingEnvironment?: unknown;
};

const LEGACY_HIGHLIGHT_MACRO_ALIASES = new Map<string, string>([
  ["UNITY_INSTANCING_ENABLED", "INSTANCING_ON"],
  ["UNITY_PROCEDURAL_INSTANCING_ENABLED", "PROCEDURAL_INSTANCING_ON"],
  ["UNITY_DOTS_INSTANCING_ENABLED", "DOTS_INSTANCING_ON"],
  ["UNITY_STEREO_INSTANCING_ENABLED", "STEREO_INSTANCING_ON"],
  ["UNITY_STEREO_MULTIVIEW_ENABLED", "STEREO_MULTIVIEW_ON"],
  ["_FORWARD_PLUS", "_CLUSTER_LIGHT_LOOP"], // URP 17: ForwardPlusKeyword.deprecated.hlsl
]);

export const HIGHLIGHT_MACRO_SECTION_ORDER = [
  "current-context",
  "urp-lighting",
  "gi-probe",
  "renderer-features",
  "engine-platform",
  "material-surface",
  "shader-graph",
  "unity-settings",
  "post-processing",
  "pipeline-utility",
  "saved-custom",
] as const satisfies readonly HighlightMacroSectionId[];

// Curated keyword lists (the settings sections), grouped by what turns the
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
// the analysis platform. Keywords of the current file outside these lists
// appear in the "current context" section.
export const HIGHLIGHT_BUILTIN_MACRO_GROUPS = [
  {
    // UniversalRenderPipelineAsset / UniversalRendererData -> ForwardLights,
    // shadow caster passes, ScriptableRenderer, DeferredLights.
    groupId: "urp-lighting",
    macroNames: [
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
    groupId: "gi-probe",
    macroNames: [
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
    groupId: "renderer-features",
    macroNames: [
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
    groupId: "engine-platform",
    macroNames: [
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
    groupId: "material-surface",
    macroNames: [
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
    // (SHADER_GRAPH_DEFINES); the analysis core defines them when enabled.
    groupId: "shader-graph",
    macroNames: [...SHADER_GRAPH_DEFINES],
  },
  {
    // Not keywords: Unity defines these from Player settings (measured with the
    // define probe). The analysis core predefines them when enabled (UNITY_SETTING_DEFINES).
    groupId: "unity-settings",
    macroNames: [...UNITY_SETTING_DEFINES],
  },
  {
    // Post-processing, final blit and lens flare passes (2026-11-27 survey of
    // the keywords the packages declare).
    groupId: "post-processing",
    macroNames: [
      "_LINEAR_TO_SRGB_CONVERSION",
      "HDR_ENCODING",
      "_HDR_OVERLAY",
      "_TONEMAP_ACES",
      "_TONEMAP_NEUTRAL",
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
    groupId: "pipeline-utility",
    macroNames: [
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
] as const satisfies ReadonlyArray<{
  groupId: HighlightMacroBuiltinGroupId;
  macroNames: readonly string[];
}>;

export const HIGHLIGHT_INCLUDE_WITH_PRAGMAS_HELPERS = [
  {
    matchers: [
      "probevolumevariants.hlsl",
    ],
    macroNames: [
      "PROBE_VOLUMES_L1",
      "PROBE_VOLUMES_L2",
    ],
  },
  {
    matchers: [
      "renderinglayers.hlsl",
    ],
    macroNames: [
      "_LIGHT_LAYERS",
      "_WRITE_RENDERING_LAYERS",
      "_DECAL_LAYERS",
    ],
  },
  {
    matchers: [
      "dots.hlsl",
    ],
    macroNames: [
      "DOTS_INSTANCING_ON",
    ],
  },
  {
    matchers: [
      "foveatedrenderingkeywords.hlsl",
    ],
    macroNames: [
      "SUPPORTS_FOVEATED_RENDERING_NON_UNIFORM_RASTER",
      "_FOVEATED_RENDERING_NON_UNIFORM_RASTER",
    ],
  },
  {
    matchers: [
      "forwardpluskeyword.deprecated.hlsl",
    ],
    macroNames: [
      "_FORWARD_PLUS",
      "_CLUSTER_LIGHT_LOOP",
    ],
  },
] as const satisfies readonly HighlightMacroHelperDescriptor[];

export const HIGHLIGHT_BUILTIN_MACRO_NAMES = HIGHLIGHT_BUILTIN_MACRO_GROUPS.flatMap((group) => [...group.macroNames]);

// Stored names dropped when old settings are read (2026-12-01 define review):
// platform defines (the analysis platform sets them; UNITY_REVERSED_Z and
// UNITY_UV_STARTS_AT_TOP come from Core's API headers, not from Unity), platform
// and device defines formerly listed as settings, and keywords no package pass
// declares (PROCEDURAL_INSTANCING_ON comes from `instancing_options procedural:`).
export const LEGACY_PLATFORM_DEFINE_MACROS: ReadonlySet<string> = new Set([
  "SHADER_API_D3D11", "SHADER_API_GLES30", "SHADER_API_GLES3", "SHADER_API_GLCORE", "SHADER_API_MOBILE",
  "SHADER_API_VULKAN", "SHADER_API_METAL", "SHADER_API_WEBGPU", "SHADER_API_SWITCH", "SHADER_API_SWITCH2",
  "UNITY_UV_STARTS_AT_TOP", "UNITY_REVERSED_Z",
  "UNITY_DEVICE_SUPPORTS_NATIVE_16BIT", "UNITY_DEVICE_SUPPORTS_WAVE_ANY", "UNITY_PLATFORM_SUPPORTS_WAVE_32",
  "UNITY_PLATFORM_SUPPORTS_WAVE_64", "UNITY_NEEDS_RENDERPASS_FBFETCH_FALLBACK", "UNITY_NO_CUBEMAP_ARRAY",
]);
export const LEGACY_UNDECLARED_KEYWORDS: ReadonlySet<string> = new Set([
  "PROCEDURAL_INSTANCING_ON", "_DECAL_NORMAL_BLEND_LOW", "_DECAL_NORMAL_BLEND_MEDIUM", "_DECAL_NORMAL_BLEND_HIGH",
  "_DECAL_LAYERS",
]);
export const LEGACY_NON_KEYWORD_MACROS: ReadonlySet<string> = new Set([...LEGACY_PLATFORM_DEFINE_MACROS, ...LEGACY_UNDECLARED_KEYWORDS]);

const LIT_SHADER = "Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader";

// Presets: the scene's URP keywords come from a
// rendering environment (quality preset + differences, rendering-environment.ts);
// `macroNames` holds only material and object keywords (_NORMALMAP,
// INSTANCING_ON, LIGHTMAP_ON ...). Verdicts that changed the old presets:
// docs/reviews/urp-settings-keywords-2026-12-01.md "기존 프리셋 판정".

// A Lit material with its common maps, drawn with GPU instancing.
const LIT_MATERIAL_MACROS = [
  "INSTANCING_ON",
  "_NORMALMAP",
  "_EMISSION",
  "_METALLICSPECGLOSSMAP",
  "_OCCLUSIONMAP",
] as const;
const without = (names: readonly string[], ...removed: string[]) => names.filter((name) => !removed.includes(name));
export const HIGHLIGHT_MACRO_PRESETS = [
  {
    presetId: "baseline-none",
    macroNames: [],
    target: null,
  },
  {
    presetId: "lit-default",
    macroNames: [...LIT_MATERIAL_MACROS],
    target: { shader: LIT_SHADER, pass: "ForwardLit" },
  },
  {
    presetId: "complexlit-default",
    macroNames: [...LIT_MATERIAL_MACROS, "_CLEARCOAT"],
    target: { shader: "Packages/com.unity.render-pipelines.universal/Shaders/ComplexLit.shader", pass: "ForwardLit" },
  },
  {
    presetId: "terrain-lit-default",
    macroNames: [
      "INSTANCING_ON",
      "LIGHTMAP_ON",
      "DIRLIGHTMAP_COMBINED",
      "_NORMALMAP",
      "_MASKMAP",
      "_TERRAIN_BLEND_HEIGHT",
      "_TERRAIN_INSTANCED_PERPIXEL_NORMAL",
    ],
    target: { shader: "Packages/com.unity.render-pipelines.universal/Shaders/Terrain/TerrainLit.shader", pass: "ForwardLit" },
  },
  {
    // A lightmapped object; the mixed lighting mode is a scene assumption.
    presetId: "lit-lightmapped",
    macroNames: [...LIT_MATERIAL_MACROS, "LIGHTMAP_ON", "DIRLIGHTMAP_COMBINED"],
    target: { shader: LIT_SHADER, pass: "ForwardLit" },
  },
  {
    // Entities Graphics / BatchRendererGroup: DOTS instancing instead of GPU instancing.
    presetId: "lit-dots-instanced",
    macroNames: [...without(LIT_MATERIAL_MACROS, "INSTANCING_ON"), "DOTS_INSTANCING_ON"],
    target: { shader: LIT_SHADER, pass: "ForwardLit" },
  },
  {
    presetId: "lit-motion-vectors",
    macroNames: ["INSTANCING_ON", "LOD_FADE_CROSSFADE", "_ADD_PRECOMPUTED_VELOCITY"],
    target: { shader: LIT_SHADER, pass: "MotionVectors" },
  },
  {
    // XR Single Pass Instanced (Unity declares the stereo keywords on every pass).
    presetId: "lit-xr-single-pass",
    macroNames: [...LIT_MATERIAL_MACROS, "STEREO_INSTANCING_ON"],
    target: { shader: LIT_SHADER, pass: "ForwardLit" },
  },
  {
    // Unlit: no maps; GPU instancing like the Lit presets.
    presetId: "unlit-default",
    macroNames: ["INSTANCING_ON"],
    target: { shader: "Packages/com.unity.render-pipelines.universal/Shaders/Unlit.shader", pass: "Unlit" },
  },
  {
    presetId: "simplelit-default",
    macroNames: ["INSTANCING_ON", "_NORMALMAP", "_EMISSION", "_SPECGLOSSMAP"],
    target: { shader: "Packages/com.unity.render-pipelines.universal/Shaders/SimpleLit.shader", pass: "ForwardLit" },
  },
  {
    // BakedLit is for lightmapped objects.
    presetId: "bakedlit-default",
    macroNames: ["INSTANCING_ON", "_NORMALMAP", "LIGHTMAP_ON", "DIRLIGHTMAP_COMBINED"],
    target: { shader: "Packages/com.unity.render-pipelines.universal/Shaders/BakedLit.shader", pass: "BakedLit" },
  },
  {
    // Particles are transparent with soft particles by default.
    presetId: "particles-unlit",
    macroNames: ["_SURFACE_TYPE_TRANSPARENT", "_SOFTPARTICLES_ON"],
    target: { shader: "Packages/com.unity.render-pipelines.universal/Shaders/Particles/ParticlesUnlit.shader", pass: "ForwardLit" },
  },
  {
    presetId: "particles-lit",
    macroNames: ["_SURFACE_TYPE_TRANSPARENT", "_NORMALMAP", "_SOFTPARTICLES_ON"],
    target: { shader: "Packages/com.unity.render-pipelines.universal/Shaders/Particles/ParticlesLit.shader", pass: "ForwardLit" },
  },
  {
    presetId: "speedtree8-default",
    macroNames: ["INSTANCING_ON", "_WINDQUALITY_BEST", "EFFECT_BUMP", "EFFECT_HUE_VARIATION"],
    target: { shader: "Packages/com.unity.render-pipelines.universal/Shaders/Nature/SpeedTree8.shader", pass: "ForwardLit" },
  },
] as const satisfies readonly HighlightMacroPresetDescriptor[];

const builtinMacroNameSet: Set<string> = new Set(HIGHLIGHT_BUILTIN_MACRO_NAMES);
const builtinMacroOrder: Map<string, number> = new Map(HIGHLIGHT_BUILTIN_MACRO_NAMES.map((name, index) => [name, index]));
const presetDescriptorById: Map<string, HighlightMacroPresetDescriptor> = new Map(
  HIGHLIGHT_MACRO_PRESETS.map((preset) => [preset.presetId, preset] as const),
);

export function isHighlightMacroToken(value: unknown): value is string {
  return HIGHLIGHT_MACRO_TOKEN_REGEX.test(String(value || "").trim());
}

export function normalizeMacroTokenList(values: Iterable<unknown> | null | undefined): string[] {
  const out = new Set<string>();
  if (!values) return [];
  for (const value of values) {
    const normalized = normalizeHighlightMacroTokenAlias(String(value || "").trim());
    if (!normalized || !isHighlightMacroToken(normalized)) continue;
    out.add(normalized);
  }
  return [...out].sort(compareHighlightMacroNames);
}

export function normalizeHighlightMacroTokenAlias(value: string): string {
  const normalized = String(value || "").trim();
  return LEGACY_HIGHLIGHT_MACRO_ALIASES.get(normalized) || normalized;
}

export function compareHighlightMacroNames(a: string, b: string): number {
  const left = String(a || "").trim();
  const right = String(b || "").trim();
  const leftIndex = builtinMacroOrder.get(left);
  const rightIndex = builtinMacroOrder.get(right);
  if (typeof leftIndex === "number" && typeof rightIndex === "number") {
    return leftIndex - rightIndex;
  }
  if (typeof leftIndex === "number") return -1;
  if (typeof rightIndex === "number") return 1;
  return left.localeCompare(right, "en", { sensitivity: "base" });
}

export function isBuiltInHighlightMacro(name: string): boolean {
  return builtinMacroNameSet.has(String(name || "").trim());
}

export function getHighlightPresetDescriptor(
  presetId: HighlightMacroPresetId,
): HighlightMacroPresetDescriptor | null {
  if (presetId === "custom") return null;
  return presetDescriptorById.get(presetId) || null;
}

/** A preset's own keywords (material, object, draw); the rendering environment adds its own. */
export function resolveHighlightPresetMacros(presetId: HighlightMacroPresetId): string[] {
  return normalizeMacroTokenList(getHighlightPresetDescriptor(presetId)?.macroNames ?? []);
}

/** The preset whose keywords are the enabled set minus the rendering environment's keywords. */
export function detectHighlightMacroPresetId(values: Iterable<unknown> | null | undefined): HighlightMacroPresetId {
  const own = normalizeMacroTokenList(values).filter((name) => !RENDERING_ENVIRONMENT_KEYWORDS.has(name));
  const key = own.join("\u0000");
  for (const preset of HIGHLIGHT_MACRO_PRESETS) {
    if (resolveHighlightPresetMacros(preset.presetId).join("\u0000") === key) {
      return preset.presetId;
    }
  }
  return "custom";
}
