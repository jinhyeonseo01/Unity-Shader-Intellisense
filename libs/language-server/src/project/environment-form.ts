// The rendering environment as a form shows it: the engine's table of settings
// with the project's value and the previewed one of each, and the project's
// file that has them.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  ENVIRONMENT_FIELDS, ENVIRONMENT_SECTIONS, environmentBrief, optionLabel, settingAt, visibleFields, type EnvironmentField, type SettingValue,
} from "@clerin/shader-engine/profile/environment-fields";
import { PC_TEMPLATE_SETTINGS } from "@clerin/shader-engine/profile/rendering-environment";
import { environmentIn, fieldIn } from "@clerin/shader-engine/profile/urp-versions";
import { UNITY_PLATFORM_IDS } from "@clerin/shader-engine/unit/unity-pass-unit";
import type { ShaderProfiles } from "./shader-profiles";
import { unknownSettings } from "./urp-source";
import type { EnvironmentForm, EnvironmentFormField, EnvironmentFormSection, EnvironmentValue, QualitySummary, UnityProject } from "../protocol";

const RENDERING_PATH = ENVIRONMENT_FIELDS.find(({ key }) => key === "settings.renderingPath")!;

function qualitySummary(profiles: ShaderProfiles, name: string): QualitySummary | null {
  const environment = profiles.level(name)?.environment;
  if (!environment) return null;
  const { renderingPath, mainLightShadows, cascadeCount, softShadows, ssao } = environment.settings;
  return { renderingPath: optionLabel(RENDERING_PATH, renderingPath), shadowCascades: mainLightShadows ? cascadeCount : 0, softShadows, ssao: ssao && environment.scene.ssao !== "none" };
}

/** The file of the project with the settings of a section, by the section's id. */
function sectionFiles(project: UnityProject, profiles: ShaderProfiles): (id: string) => EnvironmentFormSection["file"] {
  // Settings that stand in for files that cannot be read are in no file.
  if (project.standalone || profiles.rendering.source === "preset") return () => null;
  const { pipelineAsset, renderer, globalSettings, volumeProfile } = profiles.environment();
  const files: Record<string, string | null> = {
    urpAsset: pipelineAsset, renderer, quality: "ProjectSettings/QualitySettings.asset",
    graphics: globalSettings ?? "ProjectSettings/GraphicsSettings.asset", player: "ProjectSettings/ProjectSettings.asset", volumes: volumeProfile,
  };
  return (id) => {
    const file = files[id];
    const full = file && path.join(project.root, file);
    return full && fs.existsSync(full) ? { id: file, uri: pathToFileURL(full).href } : null;
  };
}

export async function environmentForm(project: UnityProject, profiles: ShaderProfiles, revision: number): Promise<EnvironmentForm> {
  const unknownNames = await unknownSettings(project);
  const { platform, quality, environment, engine, items, unknownValues } = profiles.environment();
  const values = { ...environment, engine };
  const fileOf = sectionFiles(project, profiles);
  const valueOf = (key: string, applied: SettingValue | null): EnvironmentValue => {
    const item = items.find((candidate) => candidate.key === key);
    // Another quality level is as the files have it.
    const saved = items.some((candidate) => candidate.key === "quality") ? undefined : profiles.savedValue(key);
    return { key, base: item ? item.base : applied, applied, previewed: item !== undefined, ...(saved === undefined ? {} : { saved }) };
  };
  const fieldOf = ({ key, label, options }: EnvironmentField): EnvironmentFormField => ({
    ...valueOf(key, settingAt(values, key) ?? null), label,
    ...(unknownNames.has(key) ? { unknown: "name" } : unknownValues.includes(key) ? { unknown: "value" } : {}),
    options: options ? options.map(([value, text]) => [value, text]) : null,
  });
  const seen = { settings: environment ? environmentIn(profiles.urp, environment).settings : PC_TEMPLATE_SETTINGS, platform: platform.id };
  const sections = ENVIRONMENT_SECTIONS.flatMap((section): EnvironmentFormSection[] => {
    const { id, scope, title } = section;
    // Without URP only the Player settings change a shader.
    const fields = visibleFields(section, seen).flatMap((field) => fieldIn(profiles.urp, field) ?? []).filter(({ key }) => settingAt(values, key) !== undefined);
    return fields.length ? [{ id, scope, title, fields: fields.map(fieldOf), brief: environmentBrief(fields, values), file: fileOf(id) }] : [];
  });
  return {
    revision,
    platforms: UNITY_PLATFORM_IDS,
    qualityLevels: profiles.rendering.qualityLevels.map((name) => ({ name, summary: qualitySummary(profiles, name) })),
    platform: valueOf("platform", platform.id),
    quality: valueOf("quality", quality),
    volumeProfile: profiles.rendering.source === "project" && environment
      ? valueOf("volumeProfile", items.find(({ key }) => key === "volumeProfile")?.applied ?? null) : null,
    sections,
  };
}
