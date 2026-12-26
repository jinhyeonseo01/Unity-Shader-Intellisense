// The rendering environment as a form shows it: the engine's table of settings
// with the project's value and the previewed one of each.
import { ENVIRONMENT_SECTIONS, type EnvironmentField } from "@clerin/shader-engine/profile/environment-fields";
import { PC_TEMPLATE_SETTINGS } from "@clerin/shader-engine/profile/rendering-environment";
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

export async function environmentForm(project: UnityProject, profiles: ShaderProfiles, revision: number): Promise<EnvironmentForm> {
  const unknown = await unknownSettings(project);
  const { platform, quality, environment, engine, items } = profiles.environment();
  const valueOf = (key: string, applied: Value | null): EnvironmentValue => {
    const item = items.find((candidate) => candidate.key === key);
    // Another quality level is as the files have it.
    const saved = items.some((candidate) => candidate.key === "quality") ? undefined : profiles.savedValue(key);
    return { key, base: item ? item.base : applied, applied, previewed: item !== undefined, ...(saved === undefined ? {} : { saved }) };
  };
  const fieldOf = ({ group, key, label, options }: EnvironmentField): EnvironmentFormField => {
    const applied = ({ ...environment, engine }[group] as Record<string, Value> | undefined)?.[key] ?? null;
    return {
      ...valueOf(`${group}.${key}`, applied), label,
      ...(group === "settings" && unknown.has(key) ? { unknown: true } : {}),
      options: options ? options.map(([value, text]) => [typeof applied === "number" ? Number(value) : value, text]) : null,
    };
  };
  // Without URP only the Player settings change a shader.
  const values = { settings: environment?.settings ?? PC_TEMPLATE_SETTINGS, platform: platform.id };
  const sections = ENVIRONMENT_SECTIONS.map(({ id, title, fields }) => ({
    id, title, fields: fields.filter(({ group, visible }) => (environment || group === "engine") && (!visible || visible(values))).map(fieldOf),
  }));
  return {
    revision,
    platforms: UNITY_PLATFORM_IDS,
    qualityLevels: profiles.rendering.qualityLevels.map((name) => ({ name, summary: qualitySummary(profiles, name) })),
    platform: valueOf("platform", platform.id),
    quality: valueOf("quality", quality),
    sections: sections.filter(({ fields }) => fields.length),
  };
}
