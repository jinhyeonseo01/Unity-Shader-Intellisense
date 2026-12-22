// The keywords the material inspectors of URP's shaders set for the usual
// surface settings, as Unity measured them (tools/oracle/material-defaults-oracle.mjs).

import measured from "../../data/urp-material-presets.json" with { type: "json" };

/** In the order a list shows them. A shader without a setting has no preset for it. */
export const URP_PRESET_IDS = [
  "default", "alphaClip", "transparentAlpha", "transparentPremultiply", "transparentAdditive", "transparentMultiply",
  "specularWorkflow", "normalMap", "detailMap", "emission",
] as const;
export type UrpPresetId = (typeof URP_PRESET_IDS)[number];

export type UrpPresets = {
  /** The URP version they were measured in: the project's, or the nearest one there is. */
  version: string;
  presets: Partial<Record<UrpPresetId, string[]>>;
};

const VERSIONS: Record<string, { shaders: Record<string, UrpPresets["presets"]> }> = measured;

function distance(a: string, b: string): number {
  const parts = (version: string) => [0, 1, 2].map((index) => Number.parseInt(version.split(".")[index] ?? "0", 10) || 0);
  const [from, to] = [parts(a), parts(b)];
  return from.reduce((sum, part, index) => sum + Math.abs(part - to[index]) * 1000 ** (2 - index), 0);
}

/** The presets of one of URP's shaders; null for any other shader. */
export function urpPresets(shader: string, urpVersion: string): UrpPresets | null {
  const versions = Object.keys(VERSIONS).filter((version) => VERSIONS[version].shaders[shader]);
  if (!versions.length) return null;
  const version = versions.reduce((best, next) => (distance(next, urpVersion) < distance(best, urpVersion) ? next : best));
  return { version, presets: VERSIONS[version].shaders[shader] };
}
