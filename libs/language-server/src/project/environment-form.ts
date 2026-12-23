// The rendering environment as a form shows it: the engine's table of settings
// with the project's value and the previewed one of each.
import { ENVIRONMENT_SECTIONS, type EnvironmentField } from "@clerin/shader-engine/profile/environment-fields";
import { UNITY_PLATFORM_IDS } from "@clerin/shader-engine/unit/unity-pass-unit";
import type { ShaderProfiles } from "./shader-profiles";
import { unknownSettings } from "./urp-source";
import type { EnvironmentForm, EnvironmentFormField, EnvironmentValue, QualitySummary, UnityProject } from "../protocol";

type Value = string | number | boolean;

const RENDERING_PATHS = new Map(ENVIRONMENT_SECTIONS.flatMap(({ fields }) => fields).find(({ key }) => key === "renderingPath")!.options!);

function qualitySummary(profiles: ShaderProfiles, name: string): QualitySummary | null {
  const settings = profiles.level(name)?.environment?.settings;
  if (!settings) return null;
  const { renderingPath, mainLightShadows, cascadeCount, softShadows, ssao } = settings;
  return { renderingPath: RENDERING_PATHS.get(renderingPath) ?? renderingPath, shadowCascades: mainLightShadows ? cascadeCount : 0, softShadows, ssao };
}

export async function environmentForm(project: UnityProject, profiles: ShaderProfiles, shader: string | null, revision: number): Promise<EnvironmentForm> {
  const unknown = await unknownSettings(project);
  const { platform, quality, environment, items } = profiles.environment(shader);
  const valueOf = (key: string, applied: Value | null): EnvironmentValue => {
    const item = items.find((candidate) => candidate.key === key);
    // Another quality level is as the files have it.
    const saved = items.some((candidate) => candidate.key === "quality") ? undefined : profiles.savedValue(key);
    return { key, base: item ? item.base : applied, applied, scope: item?.scope ?? null, ...(saved === undefined ? {} : { saved }) };
  };
  const fieldOf = ({ group, key, label, options }: EnvironmentField): EnvironmentFormField => {
    const applied = (environment?.[group as "settings" | "scene"] as Record<string, Value> | undefined)?.[key] ?? null;
    return {
      ...valueOf(`${group}.${key}`, applied), label,
      ...(group === "settings" && unknown.has(key) ? { unknown: true } : {}),
      options: options ? options.map(([value, text]) => [typeof applied === "number" ? Number(value) : value, text]) : null,
    };
  };
  // The Player's settings are the project's: a preview has no place for them.
  const sections = environment ? ENVIRONMENT_SECTIONS.filter(({ id }) => id !== "engine") : [];
  return {
    revision,
    platforms: UNITY_PLATFORM_IDS,
    qualityLevels: profiles.rendering.qualityLevels.map((name) => ({ name, summary: qualitySummary(profiles, name) })),
    platform: valueOf("platform", platform.id),
    quality: valueOf("quality", quality),
    sections: sections.map(({ id, title, fields }) => ({
      id, title, fields: fields.filter(({ visible }) => !visible || visible(environment!)).map(fieldOf),
    })),
  };
}
