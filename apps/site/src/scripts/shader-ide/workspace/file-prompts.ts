import type { ViewerTextKey } from "../i18n-types";

export type WorkspaceImportExtensionCandidate = {
  extension: string;
};

export type WorkspaceDialogTone = "default" | "danger";

export type WorkspaceDialogSelectOption = {
  value: string;
  label: string;
  description?: string;
};

export type WorkspaceDialogInputRequest = {
  title: string;
  description?: string;
  defaultValue?: string;
  placeholder?: string;
  submitLabel: string;
  cancelLabel: string;
  tone?: WorkspaceDialogTone;
  allowBackdropCancel?: boolean;
  validate?: (value: string) => string | null;
};

export type WorkspaceDialogSelectRequest = {
  title: string;
  description?: string;
  options: readonly WorkspaceDialogSelectOption[];
  defaultValue?: string | readonly string[];
  multiple?: boolean;
  submitLabel: string;
  cancelLabel: string;
  tone?: WorkspaceDialogTone;
  allowBackdropCancel?: boolean;
  validate?: (value: string | string[]) => string | null;
};

export type WorkspaceDialogConfirmRequest = {
  title: string;
  description?: string;
  submitLabel: string;
  cancelLabel: string;
  tone?: WorkspaceDialogTone;
  allowBackdropCancel?: boolean;
};

// Two answers and Cancel, e.g. Replace / Keep Both / Cancel.
export type WorkspaceDialogChoiceRequest = {
  title: string;
  description?: string;
  submitLabel: string;
  alternateLabel: string;
  cancelLabel: string;
  tone?: WorkspaceDialogTone;
  allowBackdropCancel?: boolean;
};

export type WorkspaceDialogAlertRequest = {
  title: string;
  description?: string;
  submitLabel: string;
  tone?: WorkspaceDialogTone;
  allowBackdropCancel?: boolean;
};

export type WorkspaceDialogApi = {
  openInput: (request: WorkspaceDialogInputRequest) => Promise<string | null>;
  openSelect: (request: WorkspaceDialogSelectRequest) => Promise<string | string[] | null>;
  openConfirm: (request: WorkspaceDialogConfirmRequest) => Promise<boolean>;
  openChoice: (request: WorkspaceDialogChoiceRequest) => Promise<"submit" | "alternate" | null>;
  openAlert: (request: WorkspaceDialogAlertRequest) => Promise<void>;
};

export type WorkspacePromptTexts = {
  importExtensionTitle: string;
  importExtensionPrompt: (summary: string, total: number) => string;
  actionImport: string;
  actionCancel: string;
  importSelectionRequired: string;
};

export type PartialWorkspacePromptTexts = Partial<WorkspacePromptTexts>;

function defaultPromptTexts(): WorkspacePromptTexts {
  return {
    importExtensionTitle: "Choose extensions to import",
    importExtensionPrompt: (summary: string, total: number) =>
      `Readable entries: ${total}\nExtensions: ${summary}`,
    actionImport: "Import",
    actionCancel: "Cancel",
    importSelectionRequired: "Select at least one extension to import.",
  };
}

function resolvePromptTexts(texts?: PartialWorkspacePromptTexts): WorkspacePromptTexts {
  return {
    ...defaultPromptTexts(),
    ...(texts || {}),
  };
}

function requireDialogApi(dialog?: WorkspaceDialogApi): WorkspaceDialogApi {
  if (dialog) return dialog;
  throw new Error("Workspace dialog API is not configured.");
}

function normalizeTrimmedValue(value: string): string {
  return String(value || "").trim();
}

export async function confirmWorkspaceDanger(
  options: {
    title: string;
    description?: string;
    submitLabel: string;
    cancelLabel?: string;
    dialog?: WorkspaceDialogApi;
    allowBackdropCancel?: boolean;
    texts?: PartialWorkspacePromptTexts;
  },
): Promise<boolean> {
  const texts = resolvePromptTexts(options.texts);
  return requireDialogApi(options.dialog).openConfirm({
    title: options.title,
    description: options.description,
    submitLabel: options.submitLabel,
    cancelLabel: options.cancelLabel || texts.actionCancel,
    tone: "danger",
    allowBackdropCancel: options.allowBackdropCancel ?? true,
  });
}

export async function promptWorkspaceTextInput(
  options: {
    title: string;
    description?: string;
    defaultValue?: string;
    placeholder?: string;
    submitLabel: string;
    cancelLabel?: string;
    allowBackdropCancel?: boolean;
    dialog?: WorkspaceDialogApi;
    texts?: PartialWorkspacePromptTexts;
    validate?: (value: string) => string | null;
  },
): Promise<string | null> {
  const texts = resolvePromptTexts(options.texts);
  const value = await requireDialogApi(options.dialog).openInput({
    title: options.title,
    description: options.description,
    defaultValue: options.defaultValue,
    placeholder: options.placeholder,
    submitLabel: options.submitLabel,
    cancelLabel: options.cancelLabel || texts.actionCancel,
    allowBackdropCancel: options.allowBackdropCancel ?? false,
    validate: options.validate,
  });
  if (value === null) return null;
  const normalized = normalizeTrimmedValue(value);
  return normalized ? normalized : null;
}

// VS Code asks once for all of an operation's name clashes (a move, a drop of
// outside files): replace them, keep both (the new entry gets a numbered name),
// or cancel. No clash: keep both, without asking.
export async function promptWorkspaceReplace(
  options: {
    dialog: WorkspaceDialogApi;
    names: readonly string[];
    folderName: string;
    text: (key: ViewerTextKey, params?: Record<string, string | number>) => string;
  },
): Promise<"replace" | "keep-both" | null> {
  const { names, folderName: folder, text } = options;
  if (names.length === 0) return "keep-both";
  const answer = await options.dialog.openChoice({
    title: text("prompt.workspace.replace.title"),
    description: names.length === 1
      ? text("prompt.workspace.replace.one", { name: names[0], folder })
      : text("prompt.workspace.replace.many", { count: names.length, folder }),
    submitLabel: text("prompt.workspace.replace.replace"),
    alternateLabel: text("prompt.workspace.replace.keepBoth"),
    cancelLabel: text("layout.workspaceDialog.action.cancel"),
    tone: "danger",
  });
  return answer === "submit" ? "replace" : answer === "alternate" ? "keep-both" : null;
}

// Prompt is intentionally centralized so future UX replacement (modal/select UI)
// only changes this module and not workspace import flow.
export async function promptWorkspaceImportExtensions(
  candidates: ReadonlyArray<WorkspaceImportExtensionCandidate>,
  dialog?: WorkspaceDialogApi,
  partialTexts: PartialWorkspacePromptTexts = defaultPromptTexts(),
): Promise<Set<string> | null> {
  const texts = resolvePromptTexts(partialTexts);
  const dialogApi = requireDialogApi(dialog);
  const counts = new Map<string, number>();
  for (const candidate of candidates) {
    const ext = String(candidate.extension || "").toLowerCase().trim();
    if (!ext) continue;
    counts.set(ext, (counts.get(ext) || 0) + 1);
  }
  const available = [...counts.keys()].sort((a, b) => a.localeCompare(b));
  if (available.length === 0) return null;

  const summary = available.map((ext) => `.${ext}(${counts.get(ext) || 0})`).join(", ");
  const selected = await dialogApi.openSelect({
    title: texts.importExtensionTitle,
    description: texts.importExtensionPrompt(summary, candidates.length),
    options: available.map((ext) => ({
      value: ext,
      label: `.${ext}`,
      description: `${counts.get(ext) || 0}`,
    })),
    defaultValue: [...available],
    multiple: true,
    submitLabel: texts.actionImport,
    cancelLabel: texts.actionCancel,
    allowBackdropCancel: true,
    validate: (value) => {
      const selections = Array.isArray(value) ? value : [];
      return selections.length > 0 ? null : texts.importSelectionRequired;
    },
  });
  if (!Array.isArray(selected) || selected.length === 0) return null;
  return new Set<string>(selected);
}
