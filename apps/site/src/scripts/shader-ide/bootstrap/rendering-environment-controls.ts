// The rendering environment's controls (URP Asset inspector
// order, Unity labels) and which of them an environment keyword comes from.
// The environment tab draws them (highlight-preprocess-ui-environment.ts); the
// keyword list shows the sources (highlight-preprocess-ui-macros.ts).
import { DEFAULT_UNITY_PLATFORM, type UnitySettings } from "../../../analysis-core/unit/unity-pass-unit";
import type { RenderingEnvironmentSettings, SceneAssumptions } from "../../../analysis-core/profile/rendering-environment";
import type { HighlightTextFn } from "./highlight-preprocess-ui";
import { environmentKeywords, type RenderingEnvironmentState } from "./rendering-environment-state";
import type { RuntimeState } from "./runtime-state";

export type Group = "settings" | "scene" | "engine";
type Values = Record<string, string | number | boolean>;
export type Control = {
  group: Group;
  key: string;
  label: string; // Unity label, or an i18n key for scene rows (labelKey)
  labelKey?: boolean;
  options?: ReadonlyArray<readonly [string, string]>; // value -> label; absent: a switch
  visible?: (env: RenderingEnvironmentState) => boolean;
};
export type Section = { id: string; title: string; titleKey?: boolean; controls: Control[] };

const S = (key: keyof RenderingEnvironmentSettings, label: string, options?: Control["options"], visible?: Control["visible"]): Control =>
  ({ group: "settings", key, label, options, visible });
const deferred = (env: RenderingEnvironmentState) => env.settings.renderingPath === "deferred" || env.settings.renderingPath === "deferred-plus";
const hasDecal = (env: RenderingEnvironmentState) => env.settings.decal !== "none";

export const SECTIONS: readonly Section[] = [
  {
    id: "rendering",
    title: "Rendering",
    controls: [
      S("renderingPath", "Rendering Path", [["forward", "Forward"], ["forward-plus", "Forward+"], ["deferred", "Deferred"], ["deferred-plus", "Deferred+"]]),
      S("accurateGbufferNormals", "Accurate G-buffer normals", undefined, deferred),
    ],
  },
  {
    id: "lighting",
    title: "Lighting",
    controls: [
      S("mainLightPerPixel", "Main Light: Per Pixel"),
      S("additionalLights", "Additional Lights", [["disabled", "Disabled"], ["per-vertex", "Per Vertex"], ["per-pixel", "Per Pixel"]]),
      S("renderingLayers", "Use Rendering Layers"),
      S("lightCookies", "Light Cookies"),
      S("mixedLighting", "Mixed Lighting"),
      S("reflectionProbeBlending", "Reflection Probe Blending"),
      S("reflectionProbeBoxProjection", "Reflection Probe Box Projection"),
      S("reflectionProbeAtlas", "Reflection Probe Atlas"),
      S("adaptiveProbeVolumes", "Light Probe System: Adaptive Probe Volumes"),
      S("probeVolumeShBands", "SH Bands", [["1", "L1"], ["2", "L2"]], (env) => env.settings.adaptiveProbeVolumes),
      S("shEvaluation", "SH Evaluation Mode", [["auto", "Auto"], ["per-vertex", "Per Vertex"], ["mixed", "Mixed"], ["per-pixel", "Per Pixel"]]),
    ],
  },
  {
    id: "shadows",
    title: "Shadows",
    controls: [
      S("mainLightShadows", "Main Light: Cast Shadows"),
      S("cascadeCount", "Cascade Count", [["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"]], (env) => env.settings.mainLightShadows),
      S("additionalLightShadows", "Additional Lights: Cast Shadows"),
      S("softShadows", "Soft Shadows"),
      S("softShadowQuality", "Soft Shadow Quality", [["low", "Low"], ["medium", "Medium"], ["high", "High"]], (env) => env.settings.softShadows),
    ],
  },
  {
    id: "features",
    title: "Renderer Features",
    controls: [
      S("ssao", "Screen Space Ambient Occlusion"),
      S("ssaoAfterOpaque", "SSAO: After Opaque", undefined, (env) => env.settings.ssao),
      S("screenSpaceShadows", "Screen Space Shadows"),
      S("decal", "Decal: Technique", [["none", "—"], ["automatic", "Automatic"], ["dbuffer", "DBuffer"], ["screen-space", "Screen Space"]]),
      S("decalSurfaceData", "Decal: Surface Data", [["albedo", "Albedo"], ["albedo-normal", "Albedo Normal"], ["albedo-normal-maos", "Albedo Normal MAOS"]], hasDecal),
      S("decalLayers", "Decal: Use Rendering Layers", undefined, hasDecal),
      S("volumetricFog", "Volumetric Fog"),
    ],
  },
  {
    id: "other",
    title: "Other",
    controls: [
      S("gpuResidentDrawer", "GPU Resident Drawer"),
      S("lightmapBicubicSampling", "Lightmap Sampling: Bicubic"),
      S("reflectionProbeRotation", "Reflection Probe Rotation"),
      S("exposure", "Use Exposure"),
      S("lightFalloff", "Light Falloff", [["inverse-squared", "Inverse Squared"], ["quadratic", "Quadratic"]]),
      S("xrMobile", "XR: mobile (Quest, HoloLens)"),
    ],
  },
  {
    id: "engine",
    title: "Player · Graphics",
    controls: [
      { group: "engine", key: "colorSpace", label: "Color Space", options: [["linear", "Linear"], ["gamma", "Gamma"]] },
      { group: "engine", key: "lightmapEncoding", label: "Lightmap Encoding", options: [["low", "Low Quality"], ["normal", "Normal Quality"], ["high", "High Quality"]] },
      { group: "engine", key: "normalMapEncoding", label: "Normal Map Encoding", options: [["xyz", "XYZ"], ["dxt5nm", "DXT5nm-style"]] },
      { group: "engine", key: "shaderPrecision", label: "Shader Precision Model", options: [["platformDefault", "Platform default"], ["unified", "Unified"]] },
    ],
  },
  {
    id: "scene",
    title: "layout.highlightSettings.environment.section.scene",
    titleKey: true,
    controls: [
      ...(["mainLightCastsShadows", "mainLightSoftShadows", "additionalLightsVisible", "additionalLightsCastShadows", "cookieLights"] as const)
        .map((key): Control => ({ group: "scene", key, label: `layout.highlightSettings.environment.scene.${key}`, labelKey: true })),
      {
        group: "scene", key: "mixedLighting", label: "layout.highlightSettings.environment.scene.mixedLighting", labelKey: true,
        options: [["none", "—"], ["baked-indirect", "Baked Indirect"], ["subtractive", "Subtractive"], ["shadowmask", "Shadowmask"], ["distance-shadowmask", "Distance Shadowmask"]],
      },
      {
        group: "scene", key: "fog", label: "layout.highlightSettings.environment.scene.fog", labelKey: true,
        options: [["none", "—"], ["linear", "Linear"], ["exp", "Exponential"], ["exp2", "Exponential Squared"]],
      },
      {
        group: "scene", key: "fogVolume", label: "layout.highlightSettings.environment.scene.fogVolume", labelKey: true,
        options: [["none", "—"], ["analytic", "Analytic"], ["volumetric", "Volumetric"]],
        visible: (env) => env.settings.volumetricFog,
      },
      { group: "scene", key: "msaa", label: "layout.highlightSettings.environment.scene.msaa", labelKey: true },
    ],
  },
];

export function valuesOf(env: RenderingEnvironmentState, group: Group): Values {
  return (group === "settings" ? env.settings : group === "scene" ? env.scene : env.engine) as unknown as Values;
}

export function withValue(env: RenderingEnvironmentState, group: Group, key: string, value: string | number | boolean): RenderingEnvironmentState {
  if (group === "settings") return { ...env, settings: { ...env.settings, [key]: value } as RenderingEnvironmentSettings };
  if (group === "scene") return { ...env, scene: { ...env.scene, [key]: value } as SceneAssumptions };
  return { ...env, engine: { ...env.engine, [key]: value } as Required<UnitySettings> };
}

/** What turned an environment keyword on (forward pass). */
export type KeywordSource =
  | { kind: "override" }
  | { kind: "platform"; platform: string }
  | { kind: "control"; control: Control };

/**
 * For each keyword the environment enables in the forward pass, what turned
 * it on: the switches that are on and the choices whose other values would
 * turn it off, and the platform when the default platform would. An override
 * from the keyword tab is its only source.
 */
export function environmentKeywordSources(env: RenderingEnvironmentState): Map<string, KeywordSource[]> {
  const keywords = environmentKeywords(env, "forward");
  const sources = new Map<string, KeywordSource[]>([...keywords].map((name) => [name, []]));
  const add = (lost: Iterable<string>, source: KeywordSource) => {
    for (const name of lost) {
      const list = sources.get(name);
      if (list && env.overrides[name] !== true && !list.includes(source)) list.push(source);
    }
  };
  const lostIn = (other: RenderingEnvironmentState) => {
    const kept = environmentKeywords(other, "forward");
    return [...keywords].filter((name) => !kept.has(name));
  };
  for (const name of keywords) if (env.overrides[name] === true) sources.get(name)!.push({ kind: "override" });
  if (env.platform !== DEFAULT_UNITY_PLATFORM) {
    add(lostIn({ ...env, platform: DEFAULT_UNITY_PLATFORM }), { kind: "platform", platform: env.platform });
  }
  for (const section of SECTIONS) {
    for (const control of section.controls) {
      if (control.group === "engine") continue; // engine settings switch defines, not keywords
      const current = valuesOf(env, control.group)[control.key];
      const alternatives = control.options
        ? control.options.map(([value]) => (typeof current === "number" ? Number(value) : value)).filter((value) => value !== current)
        : current === true ? [false] : []; // a switch that is off turns nothing on
      const source: KeywordSource = { kind: "control", control };
      for (const value of alternatives) add(lostIn(withValue(env, control.group, control.key, value)), source);
    }
  }
  return sources;
}

/** "Rendering Path, Main Light: Cast Shadows" for a keyword's sources ("" when none). */
export function keywordSourceText(state: RuntimeState, text: HighlightTextFn, sources: readonly KeywordSource[] | undefined): string {
  return (sources ?? []).map((source) => {
    if (source.kind === "override") return text(state, "layout.highlightSettings.environment.source.override");
    if (source.kind === "platform") return `${text(state, "layout.highlightSettings.environment.platform")}: ${source.platform}`;
    return source.control.labelKey ? text(state, source.control.label as never) : source.control.label;
  }).join(", ");
}
