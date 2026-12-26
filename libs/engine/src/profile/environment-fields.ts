// The rendering environment's settings as an editor shows them: by where Unity
// decides them, under Unity's own labels, with the values each setting takes.
// The scene assumptions are not Unity settings, so they have no label here;
// whoever shows them names them.
import { settingChangesDefines, type UnitySettings } from "../unit/unity-pass-unit";
import type { RenderingEnvironment } from "./rendering-environment";

type Value = string | number | boolean;
type FieldValues = Pick<RenderingEnvironment, "settings"> & { platform: string };
export type EnvironmentField = {
  group: "settings" | "scene" | "engine";
  key: string;
  label: string | null;
  /** Value and label of each choice; a field without them is a switch. */
  options?: ReadonlyArray<readonly [string, string]>;
  /** False while another setting or the platform makes this one mean nothing. */
  visible?: (values: FieldValues) => boolean;
  /**
   * The name before the value in the line that sums up a section, empty for a
   * value that says enough; null: the name the field has where it is shown.
   * A field without it is not in the line.
   */
  brief?: string | null;
};
/** What a section's settings are decided for: the platform, a quality level, the whole project or the scene. */
export type EnvironmentScope = "platform" | "level" | "project" | "scene";
/** `title`: Unity's name of the place, null where Unity has none. */
export type EnvironmentSection = { id: string; scope: EnvironmentScope; title: string | null; fields: readonly EnvironmentField[] };

const setting = (key: keyof RenderingEnvironment["settings"], label: string, more: Pick<EnvironmentField, "options" | "visible" | "brief"> = {}): EnvironmentField =>
  ({ group: "settings", key, label, ...more });
const player = (key: keyof UnitySettings, label: string, options: EnvironmentField["options"], brief?: string): EnvironmentField =>
  ({ group: "engine", key, label, options, brief, visible: ({ platform }) => settingChangesDefines(platform, key) });
const assumed = (key: keyof RenderingEnvironment["scene"], more: Pick<EnvironmentField, "options" | "visible" | "brief"> = {}): EnvironmentField =>
  ({ group: "scene", key, label: null, ...more });
const deferred = ({ settings }: FieldValues) => settings.renderingPath === "deferred" || settings.renderingPath === "deferred-plus";
const hasDecal = ({ settings }: FieldValues) => settings.decal !== "none";

export const ENVIRONMENT_SECTIONS: readonly EnvironmentSection[] = [
  { id: "platform", scope: "platform", title: null, fields: [setting("xrMobile", "XR: mobile (Quest, HoloLens)")] },
  {
    id: "urpAsset",
    scope: "level",
    title: "URP Asset",
    fields: [
      setting("gpuResidentDrawer", "GPU Resident Drawer", { brief: "GPU Resident Drawer" }),
      setting("msaa", "Anti Aliasing (MSAA)"),
      setting("mainLightPerPixel", "Main Light: Per Pixel"),
      setting("mainLightShadows", "Main Light: Cast Shadows"),
      setting("additionalLights", "Additional Lights", { options: [["disabled", "Disabled"], ["per-vertex", "Per Vertex"], ["per-pixel", "Per Pixel"]], brief: "Additional Lights" }),
      setting("additionalLightShadows", "Additional Lights: Cast Shadows"),
      setting("cascadeCount", "Cascade Count", { options: [["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"]], visible: ({ settings }) => settings.mainLightShadows, brief: "Cascades" }),
      setting("softShadows", "Soft Shadows", { brief: "Soft Shadows" }),
      setting("softShadowQuality", "Soft Shadow Quality", { options: [["low", "Low"], ["medium", "Medium"], ["high", "High"]], visible: ({ settings }) => settings.softShadows }),
      setting("renderingLayers", "Use Rendering Layers"),
      setting("lightCookies", "Light Cookies"),
      setting("mixedLighting", "Mixed Lighting"),
      setting("reflectionProbeBlending", "Reflection Probe Blending"),
      setting("reflectionProbeBoxProjection", "Reflection Probe Box Projection"),
      setting("reflectionProbeAtlas", "Reflection Probe Atlas"),
      setting("adaptiveProbeVolumes", "Light Probe System: Adaptive Probe Volumes"),
      setting("probeVolumeShBands", "SH Bands", { options: [["1", "L1"], ["2", "L2"]], visible: ({ settings }) => settings.adaptiveProbeVolumes }),
      setting("shEvaluation", "SH Evaluation Mode", { options: [["auto", "Auto"], ["per-vertex", "Per Vertex"], ["mixed", "Mixed"], ["per-pixel", "Per Pixel"]] }),
    ],
  },
  {
    id: "renderer",
    scope: "level",
    title: "Renderer",
    fields: [
      setting("renderingPath", "Rendering Path", { options: [["forward", "Forward"], ["forward-plus", "Forward+"], ["deferred", "Deferred"], ["deferred-plus", "Deferred+"]], brief: "" }),
      setting("accurateGbufferNormals", "Accurate G-buffer normals", { visible: deferred }),
    ],
  },
  {
    id: "rendererFeatures",
    scope: "level",
    title: "Renderer Features",
    fields: [
      setting("ssao", "Screen Space Ambient Occlusion", { brief: "SSAO" }),
      setting("ssaoAfterOpaque", "SSAO: After Opaque", { visible: ({ settings }) => settings.ssao }),
      setting("screenSpaceShadows", "Screen Space Shadows", { brief: "Screen Space Shadows" }),
      setting("screenSpaceReflection", "Screen Space Reflection", { brief: "Screen Space Reflection" }),
      setting("screenSpaceReflectionAfterOpaque", "Screen Space Reflection: After Opaque", { visible: ({ settings }) => settings.screenSpaceReflection }),
      setting("decal", "Decal: Technique", { options: [["none", "—"], ["automatic", "Automatic"], ["dbuffer", "DBuffer"], ["screen-space", "Screen Space"]], brief: "Decal" }),
      setting("decalSurfaceData", "Decal: Surface Data", { options: [["albedo", "Albedo"], ["albedo-normal", "Albedo Normal"], ["albedo-normal-maos", "Albedo Normal MAOS"]], visible: hasDecal }),
      setting("decalLayers", "Decal: Use Rendering Layers", { visible: hasDecal }),
      setting("volumetricFog", "Volumetric Fog", { brief: "Volumetric Fog" }),
    ],
  },
  {
    id: "quality",
    scope: "level",
    title: "Quality",
    fields: [
      setting("shadowmaskMode", "Shadowmask Mode", { options: [["shadowmask", "Shadowmask"], ["distance-shadowmask", "Distance Shadowmask"]], visible: ({ settings }) => settings.mixedLighting, brief: "" }),
      setting("billboardsFaceCameraPosition", "Billboards Face Camera Position"),
    ],
  },
  {
    id: "graphics",
    scope: "project",
    title: "Graphics",
    fields: [
      setting("exposure", "Use Exposure", { brief: "Exposure" }),
      setting("lightFalloff", "Light Falloff", { options: [["inverse-squared", "Inverse Squared"], ["quadratic", "Quadratic"]], brief: "" }),
      setting("lightmapBicubicSampling", "Lightmap Sampling: Bicubic"),
      setting("reflectionProbeRotation", "Reflection Probe Rotation"),
    ],
  },
  {
    id: "player",
    scope: "project",
    title: "Player",
    fields: [
      player("colorSpace", "Color Space", [["linear", "Linear"], ["gamma", "Gamma"]], ""),
      player("lightmapEncoding", "Lightmap Encoding", [["low", "Low Quality"], ["normal", "Normal Quality"], ["high", "High Quality"]]),
      player("normalMapEncoding", "Normal Map Encoding", [["xyz", "XYZ"], ["dxt5nm", "DXT5nm-style"]]),
      player("shaderPrecision", "Shader Precision Model", [["platformDefault", "Platform default"], ["unified", "Unified"]]),
    ],
  },
  {
    id: "lights",
    scope: "scene",
    title: null,
    fields: [
      assumed("mainLightCastsShadows", { brief: null }),
      assumed("mainLightSoftShadows"),
      assumed("additionalLightsVisible", { brief: null }),
      assumed("additionalLightsCastShadows"),
      assumed("cookieLights", { brief: null }),
      assumed("mixedLighting", { options: [["none", "—"], ["baked-indirect", "Baked Indirect"], ["subtractive", "Subtractive"], ["shadowmask", "Shadowmask"]], brief: "" }),
    ],
  },
  {
    id: "volumes",
    scope: "scene",
    title: null,
    fields: [
      assumed("fog", { options: [["none", "—"], ["linear", "Linear"], ["exp", "Exponential"], ["exp2", "Exponential Squared"]], brief: null }),
      assumed("fogVolume", { options: [["none", "—"], ["analytic", "Analytic"], ["volumetric", "Volumetric"]], visible: ({ settings }) => settings.volumetricFog, brief: null }),
      assumed("screenSpaceReflection", {
        options: [["none", "—"], ["opaque", "Opaques Only"], ["opaque-and-transparent", "Opaques And Transparents"]], visible: ({ settings }) => settings.screenSpaceReflection,
      }),
    ],
  },
];

/** A part of the line that sums up a section. `label`: null for the name the field has where it is shown; `value`: null for a switch. */
export type EnvironmentBrief = { key: string; label: string | null; value: string | null };

/** What sums up a section while it is folded: its main settings, but for those that are off. */
export function environmentBrief(fields: readonly EnvironmentField[], valueOf: (field: EnvironmentField) => Value | null | undefined): EnvironmentBrief[] {
  return fields.flatMap((field) => {
    const { group, key, brief: label, options } = field;
    const value = valueOf(field);
    if (label === undefined || value === undefined || value === null || value === false || value === "none" || value === "disabled") return [];
    return [{ key: `${group}.${key}`, label, value: options ? optionLabel(field, value) : null }];
  });
}

export const optionLabel = ({ options }: EnvironmentField, value: Value) => options?.find(([option]) => option === String(value))?.[1] ?? String(value);
/** The values a field can have, as an environment has them. */
export const fieldValues = ({ options }: EnvironmentField): Value[] =>
  (options ? options.map(([value]) => (/^\d+$/.test(value) ? Number(value) : value)) : [true, false]);

const FIELDS = new Map(ENVIRONMENT_SECTIONS.flatMap(({ fields }) => fields.map((field) => [`${field.group}.${field.key}`, field] as const)));

/** Whether a setting can have the value. */
export function environmentFieldAccepts(group: EnvironmentField["group"], key: string, value: unknown): boolean {
  const field = FIELDS.get(`${group}.${key}`);
  return field !== undefined && (fieldValues(field) as unknown[]).includes(value);
}
