// The versions of URP whose rules from settings to keywords are known, and
// which one a project gets. This is the only place that compares versions: a
// rule never asks for one, so that conditions of versions do not pile up in
// the rules, and a version that is no longer supported goes with its entry.
import { decals, lighting, others, rendererFeatures, renderingPath, ruleFrame, shadows, type KeywordRule } from "./environment-rules";
import type { RenderingEnvironment, RenderingPassKind } from "./rendering-environment";

const TOPICS = ["renderingPath", "lighting", "shadows", "rendererFeatures", "decals", "others"] as const;
/** A rule for each topic, and what they go by together. */
export type UrpRules = { frame: typeof ruleFrame } & Record<(typeof TOPICS)[number], KeywordRule>;

export type UrpVersion = {
  /** The minor version. */
  version: string;
  rules: UrpRules;
};

const newest: UrpVersion = {
  version: "17.7",
  rules: { frame: ruleFrame, renderingPath, lighting, shadows, rendererFeatures, decals, others },
};

/** Newest first. An older version takes the rules of the newest and names those that differ. */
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

/** The global keywords that version of URP turns on for one pass of a frame in this environment. */
export function resolveRenderingKeywords(environment: RenderingEnvironment, platform: string, pass: RenderingPassKind, { rules }: UrpVersion): Set<string> {
  const out = new Set<string>();
  const frame = rules.frame(environment, platform, pass);
  for (const topic of TOPICS) rules[topic](frame, (...names) => names.forEach((name) => out.add(name)));
  return out;
}
