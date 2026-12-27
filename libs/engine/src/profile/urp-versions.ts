// The versions of URP whose rules from settings to keywords are known, and
// which one a project gets. This is the only place that compares versions: a
// rule never asks for one, so that conditions of versions do not pile up in
// the rules, and a version that is no longer supported goes with its entry.
import {
  ENVIRONMENT_FIELDS, fieldValues, settingAt, type EnvironmentField, type EnvironmentSection, type SeenEnvironment, type SettingValue, type SomeEnvironmentValues,
} from "./environment-fields";
import { decals, lighting, others, rendererFeatures, renderingPath, ruleFrame, shadows, type KeywordRule } from "./environment-rules";
import type { RenderingEnvironment, RenderingPassKind } from "./rendering-environment";

const TOPICS = ["renderingPath", "lighting", "shadows", "rendererFeatures", "decals", "others"] as const;
/** A rule for each topic, and what they go by together. */
export type UrpRules = { frame: typeof ruleFrame } & Record<(typeof TOPICS)[number], KeywordRule>;

export type UrpVersion = {
  /** The minor version. */
  version: string;
  rules: UrpRules;
  /**
   * The settings it does not have, each with the value that comes to the same
   * as not having it. Every version lists its own, and none takes over those
   * of another: a setting that the newest has no more, the older ones have.
   */
  absent: Pick<SomeEnvironmentValues, "settings" | "scene">;
  /** The choices it does not have of the settings it has, likewise. */
  absentOptions: Partial<Record<EnvironmentField["key"], readonly SettingValue[]>>;
};

const newest: UrpVersion = {
  version: "17.7",
  rules: { frame: ruleFrame, renderingPath, lighting, shadows, rendererFeatures, decals, others },
  absent: {},
  absentOptions: {},
};

/** Newest first. An older version takes the rules of the newest and names those that differ: `{ ...newest.rules, shadows: shadows_17_7 }`. */
export const URP_VERSIONS: readonly UrpVersion[] = [newest];
export const NEWEST_URP = newest;

/**
 * Of the measured minor versions, newest first, the one whose rules a version
 * gets: its own, the nearest, or the newest for a version that is not known.
 * `minor`: the version's own, null when it is not known.
 */
export function nearestMeasured(version: string | null | undefined, measured: readonly string[]): { minor: string | null; used: string } {
  const minor = /^\d+\.\d+/.exec(version ?? "")?.[0] ?? null;
  if (minor === null) return { minor, used: measured[0] };
  const number = (of: string) => of.split(".").reduce((sum, part) => sum * 1000 + Number(part), 0);
  const distance = (of: string) => Math.abs(number(of) - number(minor));
  return { minor, used: measured.reduce((best, next) => (distance(next) < distance(best) ? next : best)) };
}

/** The rules a project with that version of URP gets. */
export function urpVersionOf(version: string | null | undefined): UrpVersion {
  const { used } = nearestMeasured(version, URP_VERSIONS.map((known) => known.version));
  return URP_VERSIONS.find((known) => known.version === used)!;
}

/** A setting as that version has it, with the choices it has there; null when it does not have it. */
export function fieldIn({ absent, absentOptions }: UrpVersion, field: EnvironmentField): EnvironmentField | null {
  if (settingAt(absent, field.key) !== undefined) return null;
  const without = absentOptions[field.key];
  return without ? { ...field, options: field.options?.filter(([value]) => !without.includes(value)) } : field;
}

/** The settings of that version that can change keywords; the Player settings change defines only. */
export const keywordFields = (urp: UrpVersion): EnvironmentField[] =>
  ENVIRONMENT_FIELDS.filter(({ key }) => !key.startsWith("engine.")).flatMap((field) => fieldIn(urp, field) ?? []);

/** The fields of a section that the version has and that mean something under these values. */
export function visibleFields(urp: UrpVersion, { fields }: EnvironmentSection, { settings, platform }: SeenEnvironment): EnvironmentField[] {
  const seen = { settings: { ...settings, ...urp.absent.settings }, platform };
  return fields.filter(({ visible }) => !visible || visible(seen)).flatMap((field) => fieldIn(urp, field) ?? []);
}

/** Whether that version has a setting with that key, which can have the value. */
export function acceptedIn(urp: UrpVersion, key: string, value: unknown): boolean {
  const known = ENVIRONMENT_FIELDS.find((field) => field.key === key);
  const field = known && fieldIn(urp, known);
  return !!field && (fieldValues(field) as unknown[]).includes(value);
}

/** The environment without what that version does not have. */
function environmentIn({ absent }: UrpVersion, { settings, scene }: RenderingEnvironment): RenderingEnvironment {
  return { settings: { ...settings, ...absent.settings }, scene: { ...scene, ...absent.scene } };
}

/** The global keywords that version of URP turns on for one pass of a frame in this environment. */
export function resolveRenderingKeywords(environment: RenderingEnvironment, platform: string, pass: RenderingPassKind, urp: UrpVersion): Set<string> {
  const out = new Set<string>();
  const frame = urp.rules.frame(environmentIn(urp, environment), platform, pass);
  for (const topic of TOPICS) urp.rules[topic](frame, (...names) => names.forEach((name) => out.add(name)));
  return out;
}
