// The keywords a shader is analyzed under, in the layers that decide them: the
// rendering environment, then the material, then what the user previews on
// top. A preview picks one option of a keyword group, so it takes the whole
// group: the options the layers below turned on there go off. A material kept
// with such picks (a preset the user saved) has them in its own layer.

import { splitProfileKeywords } from "../unit/unity-pass-unit";
import type { KeywordGroup } from "./build-profile";

/**
 * One group's previewed value: `options` are the group's keywords (without
 * "_"), `value` the one that is on, or null for none. Leaving a group out
 * makes it follow the layers below, which is not the same as null.
 */
export type KeywordSelection = { options: string[]; value: string | null };

export type KeywordLayers = {
  /** Profile tokens of the rendering environment. */
  environment: readonly string[];
  /** The keywords the material turns on. */
  material: readonly string[];
  /** The groups the material has a pick of its own for, over the environment. */
  materialSelections?: readonly KeywordSelection[];
  selections: readonly KeywordSelection[];
};

/** The layer a group's value comes from. `default`: no layer turned an option on, so Unity takes the group's first one. */
export type KeywordSource = "default" | "environment" | "material" | "preview";
export type KeywordValue = {
  /** The keyword that is on, or null when the group is off. */
  value: string | null;
  source: KeywordSource;
  /** Options the same layers turned on too, which Unity does not use. */
  displaced: string[];
};
export type KeywordGroupValue = { base: KeywordValue; applied: KeywordValue };

const nameOf = (token: string) => (token.startsWith("@") ? null : token.split("@")[0]);

/** The profile tokens of all layers. */
export function layeredKeywords({ environment, material, materialSelections = [], selections }: KeywordLayers): string[] {
  let tokens = [...environment, ...material];
  for (const { options, value } of [...materialSelections, ...selections]) {
    tokens = tokens.filter((token) => !options.includes(nameOf(token) ?? ""));
    if (value !== null) tokens.push(value);
  }
  return [...new Set(tokens)].sort();
}

/** The selections with one added: it replaces those that share an option with it. */
export function withSelection(selections: readonly KeywordSelection[], added: KeywordSelection): KeywordSelection[] {
  return [...withoutSelection(selections, added.options), added];
}

/** The selections without those about any of the options. */
export function withoutSelection(selections: readonly KeywordSelection[], options: readonly string[]): KeywordSelection[] {
  return selections.filter((selection) => !selection.options.some((option) => options.includes(option)));
}

/** A group's value without the preview and with it, in the pass of that name. */
export function keywordGroupValue(group: Pick<KeywordGroup, "options">, layers: KeywordLayers, passName: string | null): KeywordGroupValue {
  const inPass = (tokens: readonly string[]) => new Set(splitProfileKeywords(tokens, passName).keywords);
  const material = inPass(layers.material);
  const pickIn = (selections: readonly KeywordSelection[] = []) =>
    selections.filter(({ options }) => options.some((option) => group.options.includes(option))).at(-1);
  // `picks`: the selections that decide the group, the last layer first.
  const valueOf = (from: KeywordLayers, picks: { pick: KeywordSelection | undefined; source: KeywordSource }[]): KeywordValue => {
    const enabled = inPass(layeredKeywords(from));
    const [value, ...displaced] = group.options.filter((option) => enabled.has(option));
    if (value !== undefined) {
      const source = picks.find(({ pick }) => pick?.value === value)?.source ?? (material.has(value) ? "material" : "environment");
      return { value, source, displaced };
    }
    // Off by choice, unless the group cannot be off.
    const canBeOff = group.options.includes("_");
    const chosen = canBeOff ? picks.find(({ pick }) => pick)?.source : undefined;
    return { value: canBeOff ? null : group.options[0], source: chosen ?? "default", displaced: [] };
  };
  const own = { pick: pickIn(layers.materialSelections), source: "material" as const };
  const base = valueOf({ ...layers, selections: [] }, [own]);
  const pick = pickIn(layers.selections);
  return { base, applied: pick ? valueOf(layers, [{ pick, source: "preview" }, own]) : base };
}
