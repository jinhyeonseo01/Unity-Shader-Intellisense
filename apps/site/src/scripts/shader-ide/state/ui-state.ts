export type ViewerUiState = {
  filesQuery: string;
  isEditable: boolean;
};

export function parseCollapsedDataset(value: string | null | undefined, fallback: boolean): boolean {
  if (typeof value !== "string" || value.trim() === "") return fallback;
  const normalized = value.trim().toLowerCase();
  if (normalized === "true" || normalized === "1") return true;
  if (normalized === "false" || normalized === "0") return false;
  return fallback;
}

export function createInitialUiState(root: HTMLElement): ViewerUiState {
  // Which side view shows (files, outline, tools) lives in ui/side-views.ts.
  return {
    filesQuery: "",
    // The IDE defaults to view mode; only Workspaces page can effectively apply this override.
    isEditable: parseCollapsedDataset(root.dataset.initialEditable, false),
  };
}
