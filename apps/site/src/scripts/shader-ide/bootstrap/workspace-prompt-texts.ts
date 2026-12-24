import type { PartialWorkspacePromptTexts } from "../workspace/file-prompts";
import type { TextFn } from "./controller-types";
import type { RuntimeState } from "./runtime-state-types";

/** The words of the workspace dialogs in the page's language. */
export function workspacePromptTexts(state: RuntimeState, text: TextFn): PartialWorkspacePromptTexts {
  return {
    importExtensionTitle: text(state, "layout.workspaceDialog.importExtensions.title"),
    importExtensionPrompt: (summary, total) => text(state, "prompt.workspace.importExtensions", { summary, entries: total }),
    actionImport: text(state, "layout.workspaceDialog.action.import"),
    actionCancel: text(state, "layout.workspaceDialog.action.cancel"),
    importSelectionRequired: text(state, "layout.workspaceDialog.validation.importSelectionRequired"),
  };
}
