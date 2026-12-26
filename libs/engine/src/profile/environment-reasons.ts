// Why the rendering environment has a keyword on or off: each setting is tried
// with its other values, and those that change the keyword are the reason.
import { DEFAULT_UNITY_PLATFORM } from "../unit/unity-pass-unit";
import { ENVIRONMENT_FIELDS, fieldValues, optionLabel, settingAt, withSetting } from "./environment-fields";
import type { RenderingEnvironment, RenderingPassKind } from "./rendering-environment";
import { fieldIn, resolveRenderingKeywords, type UrpVersion } from "./urp-versions";

/**
 * A setting that decides a keyword, by its `key` in the environment, or the
 * `platform`. `label`: Unity's, null where Unity has none. `values`: for a
 * keyword that is off, those that alone would turn it on, a choice's label or
 * whether a switch is on; for one that is on, none but the platform's id.
 * `main`: one of the first two, before what is assumed of the scene, for where
 * all do not fit.
 */
export type KeywordReason = { key: string; label: string | null; values: (string | boolean)[]; main: boolean };

// The Player settings switch defines, not keywords.
const FIELDS = ENVIRONMENT_FIELDS.filter(({ key }) => !key.startsWith("engine."));

/**
 * Of a keyword group in that kind of pass: what has `value` on, or for null
 * what alone would turn one of the options on. Empty when no single setting
 * decides it.
 */
export function keywordReasons(environment: RenderingEnvironment, platform: string, pass: RenderingPassKind, urp: UrpVersion) {
  const now = resolveRenderingKeywords(environment, platform, pass, urp);
  const onDefault = resolveRenderingKeywords(environment, DEFAULT_UNITY_PLATFORM, pass, urp);
  const tried = FIELDS.flatMap((field) => fieldIn(urp, field) ?? []).map((field) => ({
    field,
    others: fieldValues(field).filter((value) => value !== settingAt(environment, field.key))
      .map((value) => ({ value, keywords: resolveRenderingKeywords(withSetting(environment, field.key, value), platform, pass, urp) })),
  }));
  return (options: readonly string[], value: string | null): KeywordReason[] => {
    if (value !== null && !now.has(value)) return [];
    const found = tried.flatMap(({ field, others }) => {
      const { key, label } = field;
      // A switch that is off is not what turned a keyword on.
      if (value !== null) return others.some((other) => other.value !== true && !other.keywords.has(value)) ? [{ key, label, values: [] }] : [];
      const values = others.filter(({ keywords }) => options.some((option) => keywords.has(option)))
        .map((other) => (typeof other.value === "boolean" ? other.value : optionLabel(field, other.value)));
      return values.length ? [{ key, label, values }] : [];
    });
    const byPlatform = value !== null && !onDefault.has(value) ? [{ key: "platform", label: null, values: [platform] }] : [];
    const reasons = [...byPlatform, ...found];
    const settings = reasons.filter(({ key }) => !key.startsWith("scene."));
    const main: readonly unknown[] = (settings.length ? settings : reasons).slice(0, 2);
    return reasons.map((reason) => ({ ...reason, main: main.includes(reason) }));
  };
}
