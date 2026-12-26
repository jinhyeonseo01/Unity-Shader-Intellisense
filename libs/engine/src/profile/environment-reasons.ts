// Why the rendering environment has a keyword on or off: each setting is tried
// with its other values, and those that change the keyword are the reason.
import { DEFAULT_UNITY_PLATFORM } from "../unit/unity-pass-unit";
import { ENVIRONMENT_SECTIONS, fieldValues, optionLabel } from "./environment-fields";
import { resolveRenderingKeywords, type RenderingEnvironment, type RenderingPassKind } from "./rendering-environment";

/**
 * A setting that decides a keyword, by its `key` in the environment or
 * `platform`. `label`: Unity's, null where Unity has none. `values`: for a
 * keyword that is off, those that alone would turn it on, a choice's label or
 * whether a switch is on; for one that is on, none. `main`: one of the first
 * two, before what is assumed of the scene, for where all do not fit.
 */
export type KeywordReason = { key: string; label: string | null; values: (string | boolean)[]; main: boolean };

type Change = { key: string; label: string | null; value: string | boolean; turnedOn: boolean; keywords: ReadonlySet<string> };

function changesOf(environment: RenderingEnvironment, platform: string, pass: RenderingPassKind): Change[] {
  return ENVIRONMENT_SECTIONS.flatMap(({ fields }) => fields).flatMap((field) => {
    const { group, key, label } = field;
    if (group === "engine") return []; // They switch defines, not keywords.
    const current = (environment[group] as Record<string, unknown>)[key];
    return fieldValues(field).filter((value) => value !== current).map((value): Change => ({
      key: `${group}.${key}`, label, value: typeof value === "boolean" ? value : optionLabel(field, value), turnedOn: value === true,
      keywords: resolveRenderingKeywords({ ...environment, [group]: { ...environment[group], [key]: value } }, platform, pass),
    }));
  });
}

/**
 * Of a keyword group in that kind of pass: what has `value` on, or for null
 * what alone would turn one of the options on. Empty when no single setting
 * decides it.
 */
export function keywordReasons(environment: RenderingEnvironment, platform: string, pass: RenderingPassKind) {
  const now = resolveRenderingKeywords(environment, platform, pass);
  const changes = changesOf(environment, platform, pass);
  const onDefault = platform === DEFAULT_UNITY_PLATFORM ? null : resolveRenderingKeywords(environment, DEFAULT_UNITY_PLATFORM, pass);
  return (options: readonly string[], value: string | null): KeywordReason[] => {
    if (value !== null && !now.has(value)) return [];
    const reasons = new Map<string, Omit<KeywordReason, "main">>();
    if (value !== null && onDefault && !onDefault.has(value)) reasons.set("platform", { key: "platform", label: null, values: [] });
    for (const { key, label, value: other, turnedOn, keywords } of changes) {
      // A switch that is off is not what turned a keyword on.
      if (value !== null ? turnedOn || keywords.has(value) : !options.some((option) => keywords.has(option))) continue;
      const reason = reasons.get(key) ?? { key, label, values: [] };
      if (value === null) reason.values.push(other);
      reasons.set(key, reason);
    }
    const found = [...reasons.values()];
    const settings = found.filter(({ key }) => !key.startsWith("scene."));
    const main = (settings.length ? settings : found).slice(0, 2);
    return found.map((reason) => ({ ...reason, main: main.includes(reason) }));
  };
}
