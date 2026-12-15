// R11 rendering environment state (2026-12-02): platform, URP settings, scene
// assumptions and engine settings, plus per-keyword overrides from the
// individual keyword tab. `highlightEnabledMacros` stays the effective set the
// UI reads (forward pass); the analysis profile is built from the environment
// per pass kind (profile tokens, unity-pass-unit.ts).
import {
  DEFAULT_UNITY_PLATFORM,
  UNITY_PLATFORM_IDS,
  UNITY_SETTING_DEFAULTS,
  passKeywordToken,
  platformToken,
  settingToken,
  type UnityPassKind,
  type UnitySettings,
} from "../../../analysis-core/unit/unity-pass-unit";
import { resolveHighlightPresetMacros, type HighlightMacroPresetId } from "../highlight-macro-controls";
import {
  DEFAULT_SCENE_ASSUMPTIONS,
  MOBILE_TEMPLATE_SETTINGS,
  PC_TEMPLATE_SETTINGS,
  RENDERING_ENVIRONMENT_KEYWORDS,
  resolveRenderingKeywords,
  type RenderingEnvironmentSettings,
  type SceneAssumptions,
} from "../../../analysis-core/profile/rendering-environment";

const RENDERING_ENVIRONMENT_STORAGE_KEY = "shader-ide.renderingEnvironment.v1";

// Everything the environment can turn on is off: no URP keyword at all.
const ALL_OFF_SETTINGS: RenderingEnvironmentSettings = {
  ...PC_TEMPLATE_SETTINGS,
  renderingPath: "forward", mainLightPerPixel: false, additionalLights: "disabled", renderingLayers: false,
  lightCookies: false, mixedLighting: false, reflectionProbeBlending: false, reflectionProbeBoxProjection: false,
  reflectionProbeAtlas: false, shEvaluation: "per-pixel", mainLightShadows: false, additionalLightShadows: false,
  softShadows: false, ssao: false, exposure: false,
};

/**
 * Environment presets: the URP template assets (PC_RPAsset, Mobile_RPAsset),
 * the PC asset on each rendering path, and everything off. Any other value
 * is "custom". Material and object keywords are the keyword presets'.
 */
export const RENDERING_QUALITY_PRESETS = {
  pc: PC_TEMPLATE_SETTINGS,
  "pc-forward": { ...PC_TEMPLATE_SETTINGS, renderingPath: "forward" },
  "pc-deferred": { ...PC_TEMPLATE_SETTINGS, renderingPath: "deferred" },
  "pc-deferred-plus": { ...PC_TEMPLATE_SETTINGS, renderingPath: "deferred-plus" },
  mobile: MOBILE_TEMPLATE_SETTINGS,
  off: ALL_OFF_SETTINGS,
} as const satisfies Record<string, RenderingEnvironmentSettings>;
export type RenderingQualityPresetId = keyof typeof RENDERING_QUALITY_PRESETS | "custom";

export type RenderingEnvironmentState = {
  platform: string;
  settings: RenderingEnvironmentSettings;
  scene: SceneAssumptions;
  engine: Required<UnitySettings>;
  /** Keyword tab choices that differ from the environment: name -> on/off. */
  overrides: Record<string, boolean>;
};

const RENDERING_PASS_KINDS: readonly UnityPassKind[] = ["forward", "gbuffer", "depth-normals", "other"];

export function createDefaultRenderingEnvironment(): RenderingEnvironmentState {
  return {
    platform: DEFAULT_UNITY_PLATFORM,
    settings: { ...PC_TEMPLATE_SETTINGS },
    scene: { ...DEFAULT_SCENE_ASSUMPTIONS },
    engine: { ...UNITY_SETTING_DEFAULTS },
    overrides: {},
  };
}

// Stored values are merged field by field over the defaults; a value of the
// wrong type (older or edited storage) keeps the default.
function mergeKnown<T extends Record<string, unknown>>(defaults: T, stored: unknown): T {
  const out: Record<string, unknown> = { ...defaults };
  if (!stored || typeof stored !== "object") return out as T;
  for (const [key, value] of Object.entries(stored as Record<string, unknown>)) {
    if (key in defaults && typeof value === typeof defaults[key]) out[key] = value;
  }
  return out as T;
}

export function parseRenderingEnvironment(raw: unknown): RenderingEnvironmentState {
  const defaults = createDefaultRenderingEnvironment();
  if (!raw || typeof raw !== "object") return defaults;
  const stored = raw as Partial<Record<keyof RenderingEnvironmentState, unknown>>;
  const overrides: Record<string, boolean> = {};
  if (stored.overrides && typeof stored.overrides === "object") {
    for (const [name, on] of Object.entries(stored.overrides as Record<string, unknown>)) {
      if (RENDERING_ENVIRONMENT_KEYWORDS.has(name) && typeof on === "boolean") overrides[name] = on;
    }
  }
  return {
    platform: typeof stored.platform === "string" && UNITY_PLATFORM_IDS.includes(stored.platform) ? stored.platform : defaults.platform,
    settings: mergeKnown(defaults.settings, stored.settings),
    scene: mergeKnown(defaults.scene, stored.scene),
    engine: mergeKnown(defaults.engine, stored.engine),
    overrides,
  };
}

export function readStoredRenderingEnvironment(): RenderingEnvironmentState {
  try {
    const raw = window.localStorage.getItem(RENDERING_ENVIRONMENT_STORAGE_KEY);
    return parseRenderingEnvironment(raw ? JSON.parse(raw) : null);
  } catch {
    return createDefaultRenderingEnvironment();
  }
}

export function persistRenderingEnvironment(environment: RenderingEnvironmentState): void {
  try {
    window.localStorage.setItem(RENDERING_ENVIRONMENT_STORAGE_KEY, JSON.stringify(environment));
  } catch {
    // Storage may be unavailable; the environment still applies for this tab.
  }
}

export function detectRenderingQualityPresetId(settings: RenderingEnvironmentSettings): RenderingQualityPresetId {
  for (const [id, preset] of Object.entries(RENDERING_QUALITY_PRESETS)) {
    if (Object.entries(preset).every(([key, value]) => settings[key as keyof RenderingEnvironmentSettings] === value)) {
      return id as RenderingQualityPresetId;
    }
  }
  return "custom";
}

/** Keywords the environment enables in a pass kind, before overrides. */
function environmentBaseKeywords(environment: RenderingEnvironmentState, kind: UnityPassKind): Set<string> {
  return resolveRenderingKeywords(environment, environment.platform, kind);
}

/** Keywords the environment enables in a pass kind, with the keyword tab's overrides. */
export function environmentKeywords(environment: RenderingEnvironmentState, kind: UnityPassKind): Set<string> {
  const out = environmentBaseKeywords(environment, kind);
  for (const [name, on] of Object.entries(environment.overrides)) {
    if (on) out.add(name);
    else out.delete(name);
  }
  return out;
}

/** The effective keyword set the UI shows: the user's other keywords plus the environment (forward pass). */
export function enabledMacrosWithEnvironment(enabled: Iterable<string>, environment: RenderingEnvironmentState): Set<string> {
  const out = new Set([...enabled].filter((name) => !RENDERING_ENVIRONMENT_KEYWORDS.has(name)));
  for (const name of environmentKeywords(environment, "forward")) out.add(name);
  return out;
}

/** Overrides that make the environment give `enabled` for its own keywords (forward pass). */
export function overridesFromEnabled(enabled: ReadonlySet<string>, environment: RenderingEnvironmentState): Record<string, boolean> {
  const base = environmentBaseKeywords(environment, "forward");
  const overrides: Record<string, boolean> = {};
  for (const name of RENDERING_ENVIRONMENT_KEYWORDS) {
    if (enabled.has(name) !== base.has(name)) overrides[name] = enabled.has(name);
  }
  return overrides;
}

/**
 * Keyword list sent as the analysis profile: the user's other keywords, the
 * environment's keywords (common to every pass kind as plain names, the rest
 * as `KEYWORD@kind`), and platform / setting tokens when not the default.
 */
export function profileKeywordTokens(enabled: Iterable<string>, environment: RenderingEnvironmentState): string[] {
  const out = new Set([...enabled].filter((name) => !RENDERING_ENVIRONMENT_KEYWORDS.has(name)));
  const byKind = RENDERING_PASS_KINDS.map((kind) => [kind, environmentKeywords(environment, kind)] as const);
  const all = new Set(byKind.flatMap(([, names]) => [...names]));
  for (const name of all) {
    if (byKind.every(([, names]) => names.has(name))) out.add(name);
    else for (const [kind, names] of byKind) if (names.has(name)) out.add(passKeywordToken(name, kind));
  }
  if (environment.platform !== DEFAULT_UNITY_PLATFORM) out.add(platformToken(environment.platform));
  for (const [name, value] of Object.entries(environment.engine) as Array<[keyof UnitySettings, string]>) {
    if (value !== UNITY_SETTING_DEFAULTS[name]) out.add(settingToken(name, value));
  }
  return [...out].sort();
}

/** Applying a keyword preset: its own keywords plus the environment's; the environment stays as it is. */
export function presetSelection(
  environment: RenderingEnvironmentState,
  presetId: HighlightMacroPresetId,
): { environment: RenderingEnvironmentState; enabledMacros: Set<string> } {
  return { environment, enabledMacros: enabledMacrosWithEnvironment(resolveHighlightPresetMacros(presetId), environment) };
}
