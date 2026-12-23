// How many variants Unity makes of a pass, by stage (measured,
// tests/variant-count.unity.json).

import type { PragmaRecord } from "../preprocess/preprocessor";
import { UNITY_SHORTCUT_PRAGMA_KEYWORDS } from "../unit/unity-pass-unit";
import type { KeywordGroup } from "./build-profile";

export type StageVariants = {
  stage: string;
  /** The combinations the groups allow. */
  declared: bigint;
  /** With only the `shader_feature` combinations that are used. */
  estimate: bigint;
};

const STAGE_PRAGMAS = new Set(["vertex", "fragment", "hull", "domain", "geometry"]);

/** The stages a program compiles, and its pragmas that make variants of their own, which `variantStages` cannot count. */
export function programStages(pragmas: readonly PragmaRecord[]): { stages: string[]; uncounted: string[] } {
  const directives = pragmas.filter(({ honored }) => honored).map(({ text }) => text.trim().split(/\s+/)[0]);
  return { stages: directives.filter((name) => STAGE_PRAGMAS.has(name)),
    uncounted: directives.filter((name) => UNITY_SHORTCUT_PRAGMA_KEYWORDS[name] || name === "surface") };
}

/** Groups that share keywords are counted one combination at a time up to this many. */
const MAX_LISTED = 4096;

/**
 * `used`: the pass's keywords as each material has them, and as it has them
 * without any turned on, which Unity makes whether or not a material uses it.
 * What Unity removes by its settings (fog, instancing, lightmaps) is counted.
 */
export function variantStages(groups: readonly KeywordGroup[], stages: readonly string[], used: readonly ReadonlySet<string>[]): StageVariants[] {
  return stages.map((stage) => {
    const own = groups.filter((group) => group.kind !== "dynamic_branch" && (group.stage === "all" || group.stage === stage));
    const features = own.filter(({ kind }) => kind === "shader_feature").flatMap(({ options }) => options);
    const kept = new Set(used.map((on) => features.filter((keyword) => on.has(keyword)).sort().join(" ")));
    return {
      stage, declared: combinations(own), estimate: combinations(own.filter(({ kind }) => kind === "multi_compile")) * BigInt(kept.size),
    };
  });
}

/** The different keyword sets the groups allow together. */
function combinations(groups: readonly KeywordGroup[]): bigint {
  let count = 1n;
  const left = new Set(groups);
  for (const first of left) {
    // Groups without a common keyword are chosen independently of each other.
    const linked = new Set([first]);
    const names = new Set<string>();
    for (const group of linked) {
      left.delete(group);
      for (const option of group.options) if (option !== "_") names.add(option);
      for (const other of left) if (other.options.some((option) => names.has(option))) linked.add(other);
    }
    count *= BigInt(distinct([...linked]));
  }
  return count;
}

function distinct(groups: readonly KeywordGroup[]): number {
  const product = groups.reduce((total, { options }) => total * options.length, 1);
  if (groups.length === 1 || product > MAX_LISTED) return product;
  let sets = new Map<string, readonly string[]>([["", []]]);
  for (const { options } of groups) {
    const next = new Map<string, readonly string[]>();
    for (const set of sets.values()) for (const option of options) {
      const on = option === "_" || set.includes(option) ? set : [...set, option].sort();
      next.set(on.join(" "), on);
    }
    sets = next;
  }
  return sets.size;
}
