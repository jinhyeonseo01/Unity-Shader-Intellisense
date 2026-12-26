// The rendering environment's controls, by where Unity decides them, and how
// the settings behind an environment keyword read. The environment tab draws
// them (highlight-preprocess-ui-environment.ts); the keyword list says the
// reasons (highlight-preprocess-ui-macros.ts).
import type { UnitySettings } from "@clerin/shader-engine/unit/unity-pass-unit";
import { ENVIRONMENT_SECTIONS, type EnvironmentField, type EnvironmentScope } from "@clerin/shader-engine/profile/environment-fields";
import type { KeywordReason } from "@clerin/shader-engine/profile/environment-reasons";
import type { RenderingEnvironmentSettings, SceneAssumptions } from "@clerin/shader-engine/profile/rendering-environment";
import type { RenderingEnvironmentState } from "./rendering-environment-state";
import type { RuntimeState } from "./runtime-state-types";
import type { TextFn } from "./controller-types";

type Values = Record<string, string | number | boolean>;
export type Group = EnvironmentField["group"];
/** A field with its label: Unity's, or an i18n key for the scene rows (labelKey). */
export type Control = Omit<EnvironmentField, "label"> & { label: string; labelKey?: boolean };
export type Section = { id: string; scope: EnvironmentScope; title: string; titleKey?: boolean; controls: Control[] };

export const SECTIONS: readonly Section[] = ENVIRONMENT_SECTIONS.map(({ id, scope, title, fields }) => ({
  id,
  scope,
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

/** "On · Soft Shadows +1", or what would turn a keyword that is off on ("" without a reason). `full` names all of them. */
export function keywordReasonText(state: RuntimeState, text: TextFn, reasons: readonly KeywordReason[], on: boolean): { short: string; full: string } {
  if (reasons.length === 0) return { short: "", full: "" };
  const off = text(state, "layout.highlightSettings.state.off");
  const nameOf = ({ key, label, values }: KeywordReason) => {
    if (key === "platform") return `${text(state, "layout.highlightSettings.environment.platform")}: ${state.renderingEnvironment.platform}`;
    const name = label ?? text(state, `layout.highlightSettings.environment.${key}` as never);
    return values.length === 0 || values[0] === true ? name : `${name}: ${values.map((value) => (value === false ? off : value)).join(" / ")}`;
  };
  const sentence = (list: string) => text(state, on ? "layout.highlightSettings.environment.source" : "layout.highlightSettings.environment.source.off", { list });
  const main = reasons.filter((reason) => reason.main);
  const more = reasons.length - main.length;
  return { short: sentence(main.map(nameOf).join(", ") + (more ? ` +${more}` : "")), full: sentence(reasons.map(nameOf).join(", ")) };
}
