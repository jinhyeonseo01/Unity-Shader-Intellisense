// Saved presets as files, to use them in another workspace or hand them to
// someone. A file names no project and no folder of the computer. Reading one
// changes nothing until the user has seen what it would replace.
import { randomUUID } from "node:crypto";
import path from "node:path";
import { l10n, Uri, window, workspace } from "vscode";
import type { LanguageClient } from "vscode-languageclient/node";
import {
  SHADER_FILES_REQUEST, SHADER_KEYWORDS_REQUEST, type KeywordSelection, type ShaderFileList, type ShaderKeywordsParams,
} from "@clerin/shader-language-server/protocol";
import { askAgain } from "./ask-again";
import { fileName, projectName } from "./labels";
import type { Preview, SavedPreset } from "./preview";

const FORMAT = "unity-shader-presets";
const VERSION = 1;
type SharedPreset = Omit<SavedPreset, "projectRoot">;

const keywordsIn = ({ keywords, selections }: SharedPreset) => [...keywords, ...selections.map(({ value }) => value)].filter((name) => name !== null);

export const presetsText = (presets: readonly SavedPreset[]): string => `${JSON.stringify({
  format: FORMAT, version: VERSION,
  presets: presets.map(({ id, name, shader, keywords, selections }): SharedPreset => ({ id, name, shader, keywords, selections })),
}, null, 2)}\n`;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const areKeywords = (value: unknown): value is string[] => Array.isArray(value) && value.every((name) => typeof name === "string" && /^\w+$/.test(name));
const isSelection = (value: unknown): value is KeywordSelection =>
  isRecord(value) && areKeywords(value.options) && value.options.length > 0 && (value.value === null || value.options.includes(value.value as string));

/** The presets of a file's text; `newer`: written by a later version of the format; null: no preset file, or one that is damaged. */
export function readPresets(text: string): SharedPreset[] | "newer" | null {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(file) || file.format !== FORMAT || typeof file.version !== "number") return null;
  if (file.version > VERSION) return "newer";
  if (!Array.isArray(file.presets)) return null;
  const presets = file.presets.flatMap((preset): SharedPreset[] => {
    if (!isRecord(preset)) return [];
    const { id, name, shader, keywords, selections } = preset;
    return typeof id === "string" && typeof name === "string" && name.trim() && typeof shader === "string" && areKeywords(keywords)
      && Array.isArray(selections) && selections.every(isSelection)
      ? [{ id, name: name.trim(), shader, keywords, selections: selections.map(({ options, value }) => ({ options, value })) }] : [];
  });
  return presets.length === file.presets.length ? presets : null;
}

/** Writes presets of the project the user picks, first those of `shader`. `given`: the file, without asking for it. */
export async function exportPresets(preview: Preview, projectRoot: string, shader: string | null, given?: string): Promise<void> {
  const presets = preview.presets(projectRoot).sort((a, b) => Number(b.shader === shader) - Number(a.shader === shader));
  if (!presets.length) {
    void window.showInformationMessage(l10n.t("No keywords are saved in {0} yet.", projectName(projectRoot)));
    return;
  }
  const picked = await window.showQuickPick(presets.map((preset) => ({
    label: preset.name, description: fileName(preset.shader), detail: keywordsIn(preset).join(" "), picked: preset.shader === shader || presets.length === 1, preset,
  })), { canPickMany: true, title: l10n.t("Choose the presets to write to a file") });
  if (!picked?.length) return;
  const file = given ? Uri.file(given) : await window.showSaveDialog({
    defaultUri: Uri.file(path.join(projectRoot, `${path.parse(picked[0].preset.shader).name}.shaderpresets.json`)), filters: { [l10n.t("Shader presets")]: ["json"] },
  });
  if (!file) return;
  await workspace.fs.writeFile(file, new TextEncoder().encode(presetsText(picked.map(({ preset }) => preset))));
  void window.showInformationMessage(l10n.t("Presets written to {0}: {1}", path.basename(file.fsPath), picked.length));
}

/** Adds presets of a file to those of the project. `shader`: the one in use, offered for presets of a shader the project does not have. */
export async function importPresets(client: LanguageClient, preview: Preview, projectRoot: string, shader: string | null, given?: string): Promise<void> {
  const [file] = given ? [Uri.file(given)] : await window.showOpenDialog({ filters: { [l10n.t("Shader presets")]: ["json"] } }) ?? [];
  if (!file) return;
  const read = readPresets(new TextDecoder().decode(await workspace.fs.readFile(file)));
  const name = path.basename(file.fsPath);
  if (read === null || read === "newer") {
    void window.showErrorMessage(read === null ? l10n.t("{0} is not a file of shader presets, or it is damaged. Nothing was imported.", name)
      : l10n.t("{0} was written by a newer version of the extension. Nothing was imported.", name));
    return;
  }

  // Null: the project has no such shader.
  const keywordsOf = (id: string) => askAgain<string[] | null>(client, SHADER_KEYWORDS_REQUEST, { projectRoot, shader: id } satisfies ShaderKeywordsParams);
  const targets = new Map<string, { shader: string; keywords: ReadonlySet<string> }>();
  for (const id of new Set(read.map((preset) => preset.shader))) {
    let target: string | undefined = id;
    let keywords = await keywordsOf(id);
    if (!keywords) {
      target = await pickShader(client, projectRoot, l10n.t("{0} is not in {1}. Choose the shader its presets are for.", id, projectName(projectRoot)), shader);
      keywords = target === undefined ? null : await keywordsOf(target);
    }
    if (target === undefined || !keywords) return;
    targets.set(id, { shader: target, keywords: new Set(keywords) });
  }

  const taken = new Set<string>();
  const found = read.map((preset) => {
    const { shader: target, keywords } = targets.get(preset.shader)!;
    // Two shaders of the file can have become one.
    let label = preset.name;
    for (let count = 2; taken.has(`${target} ${label}`); count++) label = `${preset.name} ${count}`;
    taken.add(`${target} ${label}`);
    const mine = preview.presets(projectRoot, target);
    const replaced = mine.find(({ id }) => id === preset.id) ?? mine.find((other) => other.name === label);
    const unknown = keywordsIn(preset).filter((keyword) => !keywords.has(keyword));
    return { name: label, target, preset, replaced, unknown };
  });
  // What needs a look comes first, and what would be lost is not picked.
  const weight = ({ replaced, unknown }: (typeof found)[number]) => (replaced ? 2 : 0) + (unknown.length ? 1 : 0);
  const picked = await window.showQuickPick(found.sort((a, b) => weight(b) - weight(a)).map((item) => ({
    label: item.name, description: fileName(item.target), picked: !item.replaced, item,
    detail: [
      ...(item.replaced ? [`$(warning) ${l10n.t("replaces your preset {0}", item.replaced.name)}`] : []),
      ...(item.unknown.length ? [`$(warning) ${l10n.t("not in the shader: {0}", item.unknown.join(" "))}`] : []),
      keywordsIn(item.preset).join(" "),
    ].filter(Boolean).join(" · "),
  })), { canPickMany: true, title: l10n.t("Choose the presets to import") });
  if (!picked?.length) return;
  for (const { item: { name: label, target, preset: { id, keywords, selections }, replaced } } of picked) {
    // Another shader or project can have the preset the file was written from.
    const free = preview.presets().some((other) => other.id === id) ? randomUUID() : id;
    await preview.savePreset({ id: replaced?.id ?? free, name: label, projectRoot, shader: target, keywords, selections });
  }
  void window.showInformationMessage(l10n.t("Presets imported: {0}", picked.length));
}

/** A .shader of the project, `current` first; undefined when the list is dismissed. */
export async function pickShader(client: LanguageClient, projectRoot: string, title: string, current: string | null): Promise<string | undefined> {
  const lists = await client.sendRequest<ShaderFileList[]>(SHADER_FILES_REQUEST);
  const shaders = (lists.find((list) => list.projectRoot === projectRoot)?.roots ?? [])
    .flatMap(({ id, files }) => files.filter((file) => /\.shader$/i.test(file)).map((file) => `${id}/${file}`));
  const items = [...(current ? [current] : []), ...shaders.filter((id) => id !== current)].map((id) => ({ label: fileName(id), description: id, id }));
  return (await window.showQuickPick(items, { matchOnDescription: true, title }))?.id;
}
