// The rendering environment's settings as an editor shows them: sections in
// the order of the URP Asset inspector, under Unity's own labels, with the
// values each setting takes. The scene assumptions are not Unity settings, so
// they have no label here; whoever shows them names them.
import type { RenderingEnvironment } from "./rendering-environment";

type FieldValues = Pick<RenderingEnvironment, "settings">;
export type EnvironmentField = {
  group: "settings" | "scene" | "engine";
  key: string;
  label: string | null;
  /** Value and label of each choice; a field without them is a switch. */
  options?: ReadonlyArray<readonly [string, string]>;
  /** False while another setting makes this one mean nothing. */
  visible?: (values: FieldValues) => boolean;
};
export type EnvironmentSection = { id: string; title: string | null; fields: readonly EnvironmentField[] };

const S = (key: keyof RenderingEnvironment["settings"], label: string, options?: EnvironmentField["options"], visible?: EnvironmentField["visible"]): EnvironmentField =>
  ({ group: "settings", key, label, options, visible });
const deferred = ({ settings }: FieldValues) => settings.renderingPath === "deferred" || settings.renderingPath === "deferred-plus";
const hasDecal = ({ settings }: FieldValues) => settings.decal !== "none";

export const ENVIRONMENT_SECTIONS: readonly EnvironmentSection[] = [
  {
    id: "rendering",
    title: "Rendering",
    fields: [
      S("renderingPath", "Rendering Path", [["forward", "Forward"], ["forward-plus", "Forward+"], ["deferred", "Deferred"], ["deferred-plus", "Deferred+"]]),
      S("accurateGbufferNormals", "Accurate G-buffer normals", undefined, deferred),
    ],
  },
  {
    id: "lighting",
    title: "Lighting",
    fields: [
      S("mainLightPerPixel", "Main Light: Per Pixel"),
      S("additionalLights", "Additional Lights", [["disabled", "Disabled"], ["per-vertex", "Per Vertex"], ["per-pixel", "Per Pixel"]]),
      S("renderingLayers", "Use Rendering Layers"),
      S("lightCookies", "Light Cookies"),
      S("mixedLighting", "Mixed Lighting"),
      S("reflectionProbeBlending", "Reflection Probe Blending"),
      S("reflectionProbeBoxProjection", "Reflection Probe Box Projection"),
      S("reflectionProbeAtlas", "Reflection Probe Atlas"),
      S("adaptiveProbeVolumes", "Light Probe System: Adaptive Probe Volumes"),
      S("probeVolumeShBands", "SH Bands", [["1", "L1"], ["2", "L2"]], ({ settings }) => settings.adaptiveProbeVolumes),
      S("shEvaluation", "SH Evaluation Mode", [["auto", "Auto"], ["per-vertex", "Per Vertex"], ["mixed", "Mixed"], ["per-pixel", "Per Pixel"]]),
    ],
  },
  {
    id: "shadows",
    title: "Shadows",
    fields: [
      S("mainLightShadows", "Main Light: Cast Shadows"),
      S("cascadeCount", "Cascade Count", [["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"]], ({ settings }) => settings.mainLightShadows),
      S("additionalLightShadows", "Additional Lights: Cast Shadows"),
      S("softShadows", "Soft Shadows"),
      S("softShadowQuality", "Soft Shadow Quality", [["low", "Low"], ["medium", "Medium"], ["high", "High"]], ({ settings }) => settings.softShadows),
    ],
  },
  {
    id: "features",
    title: "Renderer Features",
    fields: [
      S("ssao", "Screen Space Ambient Occlusion"),
      S("ssaoAfterOpaque", "SSAO: After Opaque", undefined, ({ settings }) => settings.ssao),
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
    fields: [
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
    fields: [
      { group: "engine", key: "colorSpace", label: "Color Space", options: [["linear", "Linear"], ["gamma", "Gamma"]] },
      { group: "engine", key: "lightmapEncoding", label: "Lightmap Encoding", options: [["low", "Low Quality"], ["normal", "Normal Quality"], ["high", "High Quality"]] },
      { group: "engine", key: "normalMapEncoding", label: "Normal Map Encoding", options: [["xyz", "XYZ"], ["dxt5nm", "DXT5nm-style"]] },
      { group: "engine", key: "shaderPrecision", label: "Shader Precision Model", options: [["platformDefault", "Platform default"], ["unified", "Unified"]] },
    ],
  },
  {
    id: "scene",
    title: null,
    fields: [
      ...(["mainLightCastsShadows", "mainLightSoftShadows", "additionalLightsVisible", "additionalLightsCastShadows", "cookieLights"] as const)
        .map((key): EnvironmentField => ({ group: "scene", key, label: null })),
      {
        group: "scene", key: "mixedLighting", label: null,
        options: [["none", "—"], ["baked-indirect", "Baked Indirect"], ["subtractive", "Subtractive"], ["shadowmask", "Shadowmask"], ["distance-shadowmask", "Distance Shadowmask"]],
      },
      {
        group: "scene", key: "fog", label: null,
        options: [["none", "—"], ["linear", "Linear"], ["exp", "Exponential"], ["exp2", "Exponential Squared"]],
      },
      {
        group: "scene", key: "fogVolume", label: null,
        options: [["none", "—"], ["analytic", "Analytic"], ["volumetric", "Volumetric"]],
        visible: ({ settings }) => settings.volumetricFog,
      },
      { group: "scene", key: "msaa", label: null },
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
