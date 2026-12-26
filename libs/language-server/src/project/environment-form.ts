// The rendering environment as a form shows it: the engine's table of settings
// with the project's value and the previewed one of each, and the project's
// file that has them.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ENVIRONMENT_SECTIONS, environmentBrief, type EnvironmentField } from "@clerin/shader-engine/profile/environment-fields";
import { PC_TEMPLATE_SETTINGS } from "@clerin/shader-engine/profile/rendering-environment";
import { UNITY_PLATFORM_IDS } from "@clerin/shader-engine/unit/unity-pass-unit";
import type { ShaderProfiles } from "./shader-profiles";
import { unknownSettings } from "./urp-source";
import type { EnvironmentForm, EnvironmentFormField, EnvironmentFormSection, EnvironmentValue, QualitySummary, UnityProject } from "../protocol";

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
  const { platform, quality, pipelineAsset, renderer, globalSettings, environment, engine, items } = profiles.environment();
  const valueOf = (key: string, applied: Value | null): EnvironmentValue => {
    const item = items.find((candidate) => candidate.key === key);
    // Another quality level is as the files have it.
    const saved = items.some((candidate) => candidate.key === "quality") ? undefined : profiles.savedValue(key);
    return { key, base: item ? item.base : applied, applied, previewed: item !== undefined, ...(saved === undefined ? {} : { saved }) };
  };
  const appliedValue = ({ group, key }: EnvironmentField) => ({ ...environment, engine }[group] as Record<string, Value> | undefined)?.[key] ?? null;
  const fieldOf = (field: EnvironmentField): EnvironmentFormField => {
    const { group, key, label, options } = field;
    const applied = appliedValue(field);
    return {
      ...valueOf(`${group}.${key}`, applied), label,
      ...(group === "settings" && unknown.has(key) ? { unknown: true } : {}),
      options: options ? options.map(([value, text]) => [typeof applied === "number" ? Number(value) : value, text]) : null,
    };
  };
  // Without URP only the Player settings change a shader.
  const values = { settings: environment?.settings ?? PC_TEMPLATE_SETTINGS, platform: platform.id };
  // Settings that stand in for files that cannot be read are in no file.
  const files: Record<string, string | null> = project.standalone || profiles.rendering.source === "preset" ? {} : {
    urpAsset: pipelineAsset, renderer, quality: "ProjectSettings/QualitySettings.asset",
    graphics: globalSettings ?? "ProjectSettings/GraphicsSettings.asset", player: "ProjectSettings/ProjectSettings.asset",
  };
  const fileOf = (id: string): EnvironmentFormSection["file"] => {
    const file = files[id];
    const full = file && path.join(project.root, file);
    return full && fs.existsSync(full) ? { id: file, uri: pathToFileURL(full).href } : null;
  };
  const sections = ENVIRONMENT_SECTIONS.map(({ id, scope, title, fields }) => {
    const shown = fields.filter(({ group, visible }) => (environment || group === "engine") && (!visible || visible(values)));
    return { id, scope, title, fields: shown.map(fieldOf), brief: environmentBrief(shown, appliedValue), file: fileOf(id) };
  });
  return {
    revision,
    platforms: UNITY_PLATFORM_IDS,
    qualityLevels: profiles.rendering.qualityLevels.map((name) => ({ name, summary: qualitySummary(profiles, name) })),
    platform: valueOf("platform", platform.id),
    quality: valueOf("quality", quality),
    sections: sections.filter(({ fields }) => fields.length),
  };
}
