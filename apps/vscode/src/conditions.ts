// The names a file's conditions test that are no keywords, as the commands,
// the editor and the sidebar give them a value.
import { l10n, QuickPickItemKind, window } from "vscode";
import type { ConditionContext, DefiningPass, PreviewChange, SetPreviewParams } from "@clerin/shader-language-server/protocol";
import { fileName } from "./labels";

/** `document`: the text it was chosen on, if any. */
export type ConditionTarget = {
  projectRoot: string; file: string; condition: ConditionContext; passes: DefiningPass[]; document?: SetPreviewParams["document"];
};

/** What a name stands for; null where nothing defines it. */
export const valueText = (value: string | null) => (value === null ? l10n.t("Not defined") : value === "" ? l10n.t("Defined, empty") : value);

/** What a name is without a previewed value. */
export const unsetText = ({ fallback }: Pick<ConditionContext, "fallback">) => (fallback === null ? valueText(null) : l10n.t("Default ({0})", valueText(fallback)));

/** `QUALITY = 2`, for each name a change sets. */
export const definesText = (defines: Record<string, string | null>) =>
  Object.entries(defines).map(([name, value]) => (value === null ? `${name}: ${valueText(null)}` : `${name} = ${value}`)).join(", ");

export const definesChange = ({ projectRoot, file, condition: { name } }: Pick<ConditionTarget, "projectRoot" | "file" | "condition">, value: string | null): PreviewChange =>
  ({ kind: "defines", projectRoot, file, set: { [name]: value } });

/** The values to offer besides none: those that change a test, and the one it has. */
export const offeredValues = ({ values, given }: ConditionContext): string[] => (given === null || values.includes(given) ? values : [...values, given]);

export const passText = ({ shader, label }: DefiningPass, file: string) => (shader === file ? label : `${fileName(shader)} › ${label}`);

export const passChange = (projectRoot: string, file: string, { shader, subShader, pass, name }: DefiningPass): PreviewChange =>
  ({ kind: "host", projectRoot, file, host: { shader, subShader, pass, name } });

/** Any text that can stand after `#define NAME`; undefined when it is dismissed. */
export async function enterValue({ name, given, fallback }: ConditionContext): Promise<string | undefined> {
  const text = await window.showInputBox({
    prompt: l10n.t("What {0} stands for, as after #define {0}", name),
    value: given ?? fallback ?? "",
    validateInput: (value) => (/\\|\p{C}/u.test(value) || value.length > 200 ? l10n.t("Enter one line without a backslash, 200 characters at most.") : undefined),
  });
  return text?.trim();
}

/** The change the user picks for a name; undefined when it is dismissed. */
export async function pickCondition(target: ConditionTarget): Promise<PreviewChange | undefined> {
  const { projectRoot, file, condition, passes } = target;
  type Choice = { label: string; description?: string; kind?: QuickPickItemKind; change?: PreviewChange; enter?: true };
  const choices: Choice[] = [
    ...passes.map((pass) => ({ label: l10n.t("Show the file in {0}", passText(pass, file)), description: l10n.t("that pass defines it"), change: passChange(projectRoot, file, pass) })),
    ...(passes.length ? [{ label: "", kind: QuickPickItemKind.Separator }] : []),
    { label: unsetText(condition), description: condition.given === null ? l10n.t("now") : "", change: definesChange(target, null) },
    ...offeredValues(condition).map((value) => ({ label: valueText(value), description: value === condition.given ? l10n.t("now") : "", change: definesChange(target, value) })),
    { label: l10n.t("Enter a value…"), enter: true },
  ];
  const picked = await window.showQuickPick(choices, { placeHolder: l10n.t("Value of {0} while {1} is shown", condition.name, fileName(file)) });
  if (!picked?.enter) return picked?.change;
  const value = await enterValue(condition);
  return value === undefined ? undefined : definesChange(target, value);
}
