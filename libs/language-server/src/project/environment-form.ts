// The rendering environment as a form shows it: the engine's table of settings
// with the project's value and the previewed one of each.
import { ENVIRONMENT_SECTIONS, type EnvironmentField } from "@clerin/shader-engine/profile/environment-fields";
import { UNITY_PLATFORM_IDS } from "@clerin/shader-engine/unit/unity-pass-unit";
import type { ShaderProfiles } from "./shader-profiles";
import type { EnvironmentForm, EnvironmentFormField, EnvironmentValue, UnityProject } from "../protocol";

type Value = string | number | boolean;

export function environmentForm(project: UnityProject, profiles: ShaderProfiles, shader: string | null, revision: number): EnvironmentForm {
  const { platform, quality, environment, items } = profiles.environment(shader);
  const valueOf = (key: string, applied: Value | null): EnvironmentValue => {
    const item = items.find((candidate) => candidate.key === key);
    return { key, base: item ? item.base : applied, applied, scope: item?.scope ?? null };
  };
  const fieldOf = ({ group, key, label, options }: EnvironmentField): EnvironmentFormField => {
    const applied = (environment?.[group as "settings" | "scene"] as Record<string, Value> | undefined)?.[key] ?? null;
    return {
      ...valueOf(`${group}.${key}`, applied), label,
      options: options ? options.map(([value, text]) => [typeof applied === "number" ? Number(value) : value, text]) : null,
    };
  };
  // The Player's settings are the project's: a preview has no place for them.
  const sections = environment ? ENVIRONMENT_SECTIONS.filter(({ id }) => id !== "engine") : [];
  return {
    revision,
    platforms: UNITY_PLATFORM_IDS,
    qualityLevels: project.rendering.qualityLevels,
    platform: valueOf("platform", platform.id),
    quality: valueOf("quality", quality),
    sections: sections.map(({ id, title, fields }) => ({
      id, title, fields: fields.filter(({ visible }) => !visible || visible(environment!)).map(fieldOf),
    })),
  };
}
