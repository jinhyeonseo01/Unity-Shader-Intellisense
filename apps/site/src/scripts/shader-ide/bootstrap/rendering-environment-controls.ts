// The rendering environment's controls (URP Asset inspector
// order, Unity labels) and which of them an environment keyword comes from.
// The environment tab draws them (highlight-preprocess-ui-environment.ts); the
// keyword list shows the sources (highlight-preprocess-ui-macros.ts).
import { DEFAULT_UNITY_PLATFORM, type UnitySettings } from "@clerin/shader-engine/unit/unity-pass-unit";
import { ENVIRONMENT_SECTIONS, type EnvironmentField } from "@clerin/shader-engine/profile/environment-fields";
import type { RenderingEnvironmentSettings, SceneAssumptions } from "@clerin/shader-engine/profile/rendering-environment";
import type { HighlightTextFn } from "./highlight-preprocess-ui";
import { environmentKeywords, type RenderingEnvironmentState } from "./rendering-environment-state";
import type { RuntimeState } from "./runtime-state";

type Values = Record<string, string | number | boolean>;
export type Group = EnvironmentField["group"];
/** A field with its label: Unity's, or an i18n key for the scene rows (labelKey). */
export type Control = Omit<EnvironmentField, "label"> & { label: string; labelKey?: boolean };
export type Section = { id: string; title: string; titleKey?: boolean; controls: Control[] };

export const SECTIONS: readonly Section[] = ENVIRONMENT_SECTIONS.map(({ id, title, fields }) => ({
  id,
  ...(title === null ? { title: `layout.highlightSettings.environment.section.${id}`, titleKey: true } : { title }),
  controls: fields.map((field): Control => ({
    ...field,
    ...(field.label === null
      ? { label: `layout.highlightSettings.environment.${field.group}.${field.key}`, labelKey: true } : { label: field.label }),
  })),
}));

export function valuesOf(env: RenderingEnvironmentState, group: Group): Values {
  return (group === "settings" ? env.settings : group === "scene" ? env.scene : env.engine) as unknown as Values;
}

export function withValue(env: RenderingEnvironmentState, group: Group, key: string, value: string | number | boolean): RenderingEnvironmentState {
  if (group === "settings") return { ...env, settings: { ...env.settings, [key]: value } as RenderingEnvironmentSettings };
  if (group === "scene") return { ...env, scene: { ...env.scene, [key]: value } as SceneAssumptions };
  return { ...env, engine: { ...env.engine, [key]: value } as Required<UnitySettings> };
}

/** What turned an environment keyword on (forward pass). */
export type KeywordSource =
  | { kind: "override" }
  | { kind: "platform"; platform: string }
  | { kind: "control"; control: Control };

/**
 * For each keyword the environment enables in the forward pass, what turned
 * it on: the switches that are on and the choices whose other values would
 * turn it off, and the platform when the default platform would. An override
 * from the keyword tab is its only source.
 */
export function environmentKeywordSources(env: RenderingEnvironmentState): Map<string, KeywordSource[]> {
  const keywords = environmentKeywords(env, "forward");
  const sources = new Map<string, KeywordSource[]>([...keywords].map((name) => [name, []]));
  const add = (lost: Iterable<string>, source: KeywordSource) => {
    for (const name of lost) {
      const list = sources.get(name);
      if (list && env.overrides[name] !== true && !list.includes(source)) list.push(source);
    }
  };
  const lostIn = (other: RenderingEnvironmentState) => {
    const kept = environmentKeywords(other, "forward");
    return [...keywords].filter((name) => !kept.has(name));
  };
  for (const name of keywords) if (env.overrides[name] === true) sources.get(name)!.push({ kind: "override" });
  if (env.platform !== DEFAULT_UNITY_PLATFORM) {
    add(lostIn({ ...env, platform: DEFAULT_UNITY_PLATFORM }), { kind: "platform", platform: env.platform });
  }
  for (const section of SECTIONS) {
    for (const control of section.controls) {
      if (control.group === "engine") continue; // engine settings switch defines, not keywords
      const current = valuesOf(env, control.group)[control.key];
      const alternatives = control.options
        ? control.options.map(([value]) => (typeof current === "number" ? Number(value) : value)).filter((value) => value !== current)
        : current === true ? [false] : []; // a switch that is off turns nothing on
      const source: KeywordSource = { kind: "control", control };
      for (const value of alternatives) add(lostIn(withValue(env, control.group, control.key, value)), source);
    }
  }
  return sources;
}

/** "Rendering Path, Main Light: Cast Shadows" for a keyword's sources ("" when none). */
export function keywordSourceText(state: RuntimeState, text: HighlightTextFn, sources: readonly KeywordSource[] | undefined): string {
  return (sources ?? []).map((source) => {
    if (source.kind === "override") return text(state, "layout.highlightSettings.environment.source.override");
    if (source.kind === "platform") return `${text(state, "layout.highlightSettings.environment.platform")}: ${source.platform}`;
    return source.control.labelKey ? text(state, source.control.label as never) : source.control.label;
  }).join(", ");
}
