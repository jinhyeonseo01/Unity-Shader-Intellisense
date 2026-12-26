// The rendering environment's settings as an editor shows them: sections in
// the order of the URP Asset inspector, under Unity's own labels, with the
// values each setting takes. The scene assumptions are not Unity settings, so
// they have no label here; whoever shows them names them.
import { settingChangesDefines, type UnitySettings } from "../unit/unity-pass-unit";
import type { RenderingEnvironment } from "./rendering-environment";

/** Where Unity keeps a setting: for the platform, a quality level, the whole project or the scene. */
export type EnvironmentOwner = "platform" | "urpAsset" | "renderer" | "rendererFeatures" | "quality" | "graphics" | "player" | "lights" | "volumes";

type FieldValues = Pick<RenderingEnvironment, "settings"> & { platform: string };
export type EnvironmentField = {
  group: "settings" | "scene" | "engine";
  key: string;
  owner: EnvironmentOwner;
  label: string | null;
  /** Value and label of each choice; a field without them is a switch. */
  options?: ReadonlyArray<readonly [string, string]>;
  /** False while another setting or the platform makes this one mean nothing. */
  visible?: (values: FieldValues) => boolean;
};
export type EnvironmentSection = { id: string; title: string | null; fields: readonly EnvironmentField[] };

const settingOf = (owner: EnvironmentOwner) =>
  (key: keyof RenderingEnvironment["settings"], label: string, options?: EnvironmentField["options"], visible?: EnvironmentField["visible"]): EnvironmentField =>
    ({ group: "settings", key, owner, label, options, visible });
const asset = settingOf("urpAsset");
const renderer = settingOf("renderer");
const feature = settingOf("rendererFeatures");
const quality = settingOf("quality");
const graphics = settingOf("graphics");
const player = (key: keyof UnitySettings, label: string, options: EnvironmentField["options"]): EnvironmentField =>
  ({ group: "engine", key, owner: "player", label, options, visible: ({ platform }) => settingChangesDefines(platform, key) });
const deferred = ({ settings }: FieldValues) => settings.renderingPath === "deferred" || settings.renderingPath === "deferred-plus";
const hasDecal = ({ settings }: FieldValues) => settings.decal !== "none";

export const ENVIRONMENT_SECTIONS: readonly EnvironmentSection[] = [
  {
    id: "rendering",
    title: "Rendering",
    fields: [
      renderer("renderingPath", "Rendering Path", [["forward", "Forward"], ["forward-plus", "Forward+"], ["deferred", "Deferred"], ["deferred-plus", "Deferred+"]]),
      renderer("accurateGbufferNormals", "Accurate G-buffer normals", undefined, deferred),
      asset("msaa", "Anti Aliasing (MSAA)"),
    ],
  },
  {
    id: "lighting",
    title: "Lighting",
    fields: [
      asset("mainLightPerPixel", "Main Light: Per Pixel"),
      asset("additionalLights", "Additional Lights", [["disabled", "Disabled"], ["per-vertex", "Per Vertex"], ["per-pixel", "Per Pixel"]]),
      asset("renderingLayers", "Use Rendering Layers"),
      asset("lightCookies", "Light Cookies"),
      asset("mixedLighting", "Mixed Lighting"),
      asset("reflectionProbeBlending", "Reflection Probe Blending"),
      asset("reflectionProbeBoxProjection", "Reflection Probe Box Projection"),
      asset("reflectionProbeAtlas", "Reflection Probe Atlas"),
      asset("adaptiveProbeVolumes", "Light Probe System: Adaptive Probe Volumes"),
      asset("probeVolumeShBands", "SH Bands", [["1", "L1"], ["2", "L2"]], ({ settings }) => settings.adaptiveProbeVolumes),
      asset("shEvaluation", "SH Evaluation Mode", [["auto", "Auto"], ["per-vertex", "Per Vertex"], ["mixed", "Mixed"], ["per-pixel", "Per Pixel"]]),
    ],
  },
  {
    id: "shadows",
    title: "Shadows",
    fields: [
      asset("mainLightShadows", "Main Light: Cast Shadows"),
      asset("cascadeCount", "Cascade Count", [["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"]], ({ settings }) => settings.mainLightShadows),
      asset("additionalLightShadows", "Additional Lights: Cast Shadows"),
      asset("softShadows", "Soft Shadows"),
      asset("softShadowQuality", "Soft Shadow Quality", [["low", "Low"], ["medium", "Medium"], ["high", "High"]], ({ settings }) => settings.softShadows),
    ],
  },
  {
    id: "features",
    title: "Renderer Features",
    fields: [
      feature("ssao", "Screen Space Ambient Occlusion"),
      feature("ssaoAfterOpaque", "SSAO: After Opaque", undefined, ({ settings }) => settings.ssao),
      feature("screenSpaceShadows", "Screen Space Shadows"),
      feature("screenSpaceReflection", "Screen Space Reflection"),
      feature("screenSpaceReflectionAfterOpaque", "Screen Space Reflection: After Opaque", undefined, ({ settings }) => settings.screenSpaceReflection),
      feature("decal", "Decal: Technique", [["none", "—"], ["automatic", "Automatic"], ["dbuffer", "DBuffer"], ["screen-space", "Screen Space"]]),
      feature("decalSurfaceData", "Decal: Surface Data", [["albedo", "Albedo"], ["albedo-normal", "Albedo Normal"], ["albedo-normal-maos", "Albedo Normal MAOS"]], hasDecal),
      feature("decalLayers", "Decal: Use Rendering Layers", undefined, hasDecal),
      feature("volumetricFog", "Volumetric Fog"),
    ],
  },
  {
    id: "other",
    title: "Other",
    fields: [
      asset("gpuResidentDrawer", "GPU Resident Drawer"),
      quality("shadowmaskMode", "Shadowmask Mode", [["shadowmask", "Shadowmask"], ["distance-shadowmask", "Distance Shadowmask"]], ({ settings }) => settings.mixedLighting),
      quality("billboardsFaceCameraPosition", "Billboards Face Camera Position"),
      graphics("lightmapBicubicSampling", "Lightmap Sampling: Bicubic"),
      graphics("reflectionProbeRotation", "Reflection Probe Rotation"),
      graphics("exposure", "Use Exposure"),
      graphics("lightFalloff", "Light Falloff", [["inverse-squared", "Inverse Squared"], ["quadratic", "Quadratic"]]),
      settingOf("platform")("xrMobile", "XR: mobile (Quest, HoloLens)"),
    ],
  },
  {
    id: "engine",
    title: "Player · Graphics",
    fields: [
      player("colorSpace", "Color Space", [["linear", "Linear"], ["gamma", "Gamma"]]),
      player("lightmapEncoding", "Lightmap Encoding", [["low", "Low Quality"], ["normal", "Normal Quality"], ["high", "High Quality"]]),
      player("normalMapEncoding", "Normal Map Encoding", [["xyz", "XYZ"], ["dxt5nm", "DXT5nm-style"]]),
      player("shaderPrecision", "Shader Precision Model", [["platformDefault", "Platform default"], ["unified", "Unified"]]),
    ],
  },
  {
    id: "scene",
    title: null,
    fields: [
      ...(["mainLightCastsShadows", "mainLightSoftShadows", "additionalLightsVisible", "additionalLightsCastShadows", "cookieLights"] as const)
        .map((key): EnvironmentField => ({ group: "scene", key, owner: "lights", label: null })),
      {
        group: "scene", key: "mixedLighting", owner: "lights", label: null,
        options: [["none", "—"], ["baked-indirect", "Baked Indirect"], ["subtractive", "Subtractive"], ["shadowmask", "Shadowmask"]],
      },
      {
        group: "scene", key: "fog", owner: "volumes", label: null,
        options: [["none", "—"], ["linear", "Linear"], ["exp", "Exponential"], ["exp2", "Exponential Squared"]],
      },
      {
        group: "scene", key: "fogVolume", owner: "volumes", label: null,
        options: [["none", "—"], ["analytic", "Analytic"], ["volumetric", "Volumetric"]],
        visible: ({ settings }) => settings.volumetricFog,
      },
      {
        group: "scene", key: "screenSpaceReflection", owner: "volumes", label: null,
        options: [["none", "—"], ["opaque", "Opaques Only"], ["opaque-and-transparent", "Opaques And Transparents"]],
        visible: ({ settings }) => settings.screenSpaceReflection,
      },
    ],
  },
];

const FIELDS = new Map(ENVIRONMENT_SECTIONS.flatMap(({ fields }) => fields.map((field) => [`${field.group}.${field.key}`, field] as const)));

/** Whether a setting can have the value. */
export function environmentFieldAccepts(group: EnvironmentField["group"], key: string, value: unknown): boolean {
  const field = FIELDS.get(`${group}.${key}`);
  if (!field) return false;
  if (!field.options) return typeof value === "boolean";
  const numeric = field.options.every(([option]) => /^\d+$/.test(option));
  return typeof value === (numeric ? "number" : "string") && field.options.some(([option]) => option === String(value));
}
