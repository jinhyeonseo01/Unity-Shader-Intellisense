import { KEYWORD_SECTIONS, type KeywordSectionId } from "@clerin/shader-engine/profile/keyword-catalog";
import { RENDERING_ENVIRONMENT_KEYWORDS } from "@clerin/shader-engine/profile/rendering-environment";
export const HIGHLIGHT_EXTERNAL_MACRO_STORAGE_KEY = "shader-ide.highlight.externalMacros.v1";
// 3: keyword lists hold `#pragma` keywords only (platform defines removed),
// presets select one option per keyword group.
export const HIGHLIGHT_EXTERNAL_MACRO_SCHEMA_VERSION = 3;
export const HIGHLIGHT_MACRO_EXPORT_FILE_NAME = "shader-ide-highlight-macros.json";
export const DEFAULT_HIGHLIGHT_MACRO_PRESET_ID = "lit-default";

export const HIGHLIGHT_MACRO_TOKEN_REGEX = /^[A-Za-z_][A-Za-z0-9_]*$/;

export type HighlightMacroSectionId =
  | "current-context"
  | KeywordSectionId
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

export type PersistedHighlightMacroSettings = {
  schemaVersion: number;
  selectedPresetId: string;
  enabledMacros: string[];
  savedCustomMacros?: string[];
  // Keyword JSON export (schema 3): the rendering environment the keywords came from.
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

export const HIGHLIGHT_BUILTIN_MACRO_NAMES = KEYWORD_SECTIONS.flatMap(({ names }) => [...names]);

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
