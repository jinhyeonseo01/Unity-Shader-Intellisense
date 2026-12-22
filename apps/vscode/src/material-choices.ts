// The materials a shader can be shown with, for the list and the sidebar.
import { l10n } from "vscode";
import type { MaterialSlot, ProjectShaderMaterials, ShaderContext } from "@clerin/shader-language-server/protocol";
import { fileName, presetName } from "./labels";
import type { SavedPreset } from "./preview";

export type MaterialChoice = { label: string; description: string; slot: MaterialSlot };
export type MaterialSection = { title: string | null; choices: MaterialChoice[] };

/** `found`: the project's materials; null while the index cannot tell. */
export function materialSections({ project, material }: ShaderContext, saved: SavedPreset[], found: ProjectShaderMaterials | null): MaterialSection[] {
  const sections: MaterialSection[] = [
    { title: null, choices: [{ label: l10n.t("New material"), description: l10n.t("the keywords a new material starts with"), slot: { kind: "new" } }] },
    { title: l10n.t("URP presets"), choices: (material?.presets ?? []).map((id) => ({ label: presetName(id), description: "", slot: { kind: "preset", id } })) },
    { title: l10n.t("Saved by you"), choices: saved.map(({ id, name, keywords, selections }) => ({
      label: name, description: [...keywords, ...selections.map(({ value }) => value)].filter(Boolean).join(" "), slot: { kind: "saved", id, name, keywords, selections },
    })) },
    { title: found?.complete === false ? l10n.t("Project materials, some could not be read") : l10n.t("Project materials"),
      choices: (found?.materials ?? []).map(({ guid, fileId, name, path }) => ({
        label: name ?? fileName(path), description: path, slot: { kind: "project", guid, fileId, name: name ?? fileName(path) },
      })) },
  ];
  // A folder outside a project has no index to find materials with.
  return sections.filter(({ choices }, at) => choices.length || (at === 3 && !project.standalone && found === null));
}

/** Tells the materials of a shader apart. */
export function materialKey(slot: MaterialSlot): string {
  switch (slot.kind) {
    case "new": return "new";
    case "preset":
    case "saved": return `${slot.kind}:${slot.id}`;
    case "project": return `project:${slot.guid}:${slot.fileId}`;
  }
}
