// The rendering environment's settings as an editor shows them: by where Unity
// decides them, under Unity's own labels, with the values each setting takes.
// The scene assumptions are not Unity settings, so they have no label here;
// whoever shows them names them.
import { settingChangesDefines, type UnitySettings } from "../unit/unity-pass-unit";
import type { RenderingEnvironment } from "./rendering-environment";

/** What the fields set: the rendering environment, and in `engine` the Player settings, which change defines and not keywords. */
export type EnvironmentValues = RenderingEnvironment & { engine: Required<UnitySettings> };
/** Some of them, such as those a user changed. */
export type SomeEnvironmentValues = { [Group in keyof EnvironmentValues]?: Partial<EnvironmentValues[Group]> };
export type SettingValue = string | number | boolean;
type KeyOf<Group extends keyof EnvironmentValues> = `${Group}.${keyof EnvironmentValues[Group] & string}`;
type Seen = Pick<RenderingEnvironment, "settings"> & { platform: string };

export type EnvironmentField = {
  /** The group in `EnvironmentValues` and the name in it. */
  key: KeyOf<"settings"> | KeyOf<"scene"> | KeyOf<"engine">;
  label: string | null;
  /** Value and label of each choice; a field without them is a switch. */
  options?: ReadonlyArray<readonly [string | number, string]>;
  /** False while another setting or the platform makes this one mean nothing. */
  visible?: (seen: Seen) => boolean;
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

type More = Pick<EnvironmentField, "options" | "visible" | "brief">;
const setting = (name: keyof EnvironmentValues["settings"], label: string, more: More = {}): EnvironmentField => ({ key: `settings.${name}`, label, ...more });
const player = (name: keyof UnitySettings, label: string, options: EnvironmentField["options"], brief?: string): EnvironmentField =>
  ({ key: `engine.${name}`, label, options, brief, visible: ({ platform }) => settingChangesDefines(platform, name) });
const assumed = (name: keyof EnvironmentValues["scene"], more: More = {}): EnvironmentField => ({ key: `scene.${name}`, label: null, ...more });
const deferred = ({ settings }: Seen) => settings.renderingPath === "deferred" || settings.renderingPath === "deferred-plus";
const hasDecal = ({ settings }: Seen) => settings.decal !== "none";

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
      setting("cascadeCount", "Cascade Count", { options: [[1, "1"], [2, "2"], [3, "3"], [4, "4"]], visible: ({ settings }) => settings.mainLightShadows, brief: "Cascades" }),
      setting("softShadows", "Soft Shadows", { brief: "Soft Shadows" }),
      setting("softShadowQuality", "Soft Shadow Quality", { options: [["low", "Low"], ["medium", "Medium"], ["high", "High"]], visible: ({ settings }) => settings.softShadows }),
      setting("renderingLayers", "Use Rendering Layers"),
      setting("lightCookies", "Light Cookies"),
      setting("mixedLighting", "Mixed Lighting"),
      setting("reflectionProbeBlending", "Reflection Probe Blending"),
      setting("reflectionProbeBoxProjection", "Reflection Probe Box Projection"),
      setting("reflectionProbeAtlas", "Reflection Probe Atlas"),
      setting("adaptiveProbeVolumes", "Light Probe System: Adaptive Probe Volumes"),
      setting("probeVolumeShBands", "SH Bands", { options: [[1, "L1"], [2, "L2"]], visible: ({ settings }) => settings.adaptiveProbeVolumes }),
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
      setting("screenSpaceShadows", "Screen Space Shadows", { brief: "Screen Space Shadows" }),
      setting("screenSpaceReflection", "Screen Space Reflection", { brief: "Screen Space Reflection" }),
      setting("screenSpaceReflectionAfterOpaque", "Screen Space Reflection: After Opaque", { visible: ({ settings }) => settings.screenSpaceReflection }),
      setting("decal", "Decal: Technique", { options: [["none", "—"], ["automatic", "Automatic"], ["dbuffer", "DBuffer"], ["screen-space", "Screen Space"]], brief: "Decal" }),
      setting("decalSurfaceData", "Decal: Surface Data", { options: [["albedo", "Albedo"], ["albedo-normal", "Albedo Normal"], ["albedo-normal-maos", "Albedo Normal MAOS"]], visible: ({ settings }) => settings.decal === "dbuffer" }),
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
      assumed("ssao", { options: [["none", "—"], ["before-opaque", "Before Opaque"], ["after-opaque", "After Opaque"]], visible: ({ settings }) => settings.ssao }),
      assumed("screenSpaceReflection", {
        options: [["none", "—"], ["opaque", "Opaques Only"], ["opaque-and-transparent", "Opaques And Transparents"]], visible: ({ settings }) => settings.screenSpaceReflection,
      }),
    ],
  },
];

export const ENVIRONMENT_FIELDS: readonly EnvironmentField[] = ENVIRONMENT_SECTIONS.flatMap(({ fields }) => fields);
const BY_KEY: ReadonlyMap<string, EnvironmentField> = new Map(ENVIRONMENT_FIELDS.map((field) => [field.key, field]));

/** The value a field has, by its key; undefined where the values lack it. */
export function settingAt(values: SomeEnvironmentValues, key: string): SettingValue | undefined {
  const [group, name] = key.split(".");
  return (values as Record<string, Record<string, SettingValue> | undefined>)[group]?.[name];
}

/** The values with another one for a field, by its key. */
export function withSetting<Values extends SomeEnvironmentValues>(values: Values, key: string, value: SettingValue): Values {
  const [group, name] = key.split(".") as [keyof EnvironmentValues, string];
  return { ...values, [group]: { ...values[group], [name]: value } };
}

/** The values a field can have. */
export const fieldValues = ({ options }: EnvironmentField): SettingValue[] => options?.map(([value]) => value) ?? [true, false];
export const optionLabel = ({ options }: EnvironmentField, value: SettingValue) => options?.find(([option]) => option === value)?.[1] ?? String(value);
/** Whether a value turns its setting off. */
export const isOff = (value: SettingValue) => value === false || value === "none" || value === "disabled";

/** Whether there is a field with that key, and it can have the value. */
export function environmentFieldAccepts(key: string, value: unknown): boolean {
  const field = BY_KEY.get(key);
  return field !== undefined && (fieldValues(field) as unknown[]).includes(value);
}

/** The fields of a section that mean something under these values. */
export const visibleFields = ({ fields }: EnvironmentSection, seen: Seen) => fields.filter(({ visible }) => !visible || visible(seen));

/** A part of the line that sums up a section. `label`: null for the name the field has where it is shown; `value`: null for a switch. */
export type EnvironmentBrief = { key: string; label: string | null; value: string | null };

/** What sums up a section while it is folded: its main settings, but for those that are off. */
export function environmentBrief(fields: readonly EnvironmentField[], values: SomeEnvironmentValues): EnvironmentBrief[] {
  return fields.flatMap((field) => {
    const value = settingAt(values, field.key);
    if (field.brief === undefined || value === undefined || isOff(value)) return [];
    return [{ key: field.key, label: field.brief, value: field.options ? optionLabel(field, value) : null }];
  });
}
