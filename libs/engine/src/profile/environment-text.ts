// How the summary of a section and the reasons of a keyword read, for all who
// show them. The words that are not Unity's come from them, in the user's
// language. It stands apart from the rules, so that a page can have it without
// their data.
import type { EnvironmentBrief } from "./environment-fields";
import type { KeywordReason } from "./environment-reasons";

/** `nameOf`: of a setting Unity has no name for, by its key, and of `platform`. */
export type SettingWords = { nameOf: (key: string) => string; off: string };

/** "Forward+, Cascades 4": empty while all of the main settings are off. */
export const briefText = (brief: readonly EnvironmentBrief[], { nameOf }: Pick<SettingWords, "nameOf">) =>
  brief.map(({ key, label, value }) => [label ?? nameOf(key), value].filter(Boolean).join(" ")).join(", ");

/** The settings in a line. `short`: the main ones, and how many more there are; `full`: all of them. */
export function reasonsText(reasons: readonly KeywordReason[], { nameOf, off }: SettingWords): { short: string; full: string } {
  const list = (some: readonly KeywordReason[]) => some.map(({ key, label, values }) => {
    const name = label ?? nameOf(key);
    // That a switch is on goes without saying.
    return values.length === 0 || values[0] === true ? name : `${name}: ${values.map((value) => (value === false ? off : value)).join(" / ")}`;
  }).join(", ");
  const main = reasons.filter((reason) => reason.main);
  const more = reasons.length - main.length;
  return { short: list(main) + (more ? ` +${more}` : ""), full: list(reasons) };
}
