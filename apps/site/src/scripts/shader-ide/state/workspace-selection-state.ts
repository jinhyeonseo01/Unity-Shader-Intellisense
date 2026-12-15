import type { VirtualWorkspaceState } from "./virtual-workspace-state";

export type VirtualWorkspaceEntryKey = `folder:${string}` | `file:${string}`;

export type WorkspaceSelectionState = {
  selectedEntryKeys: Set<VirtualWorkspaceEntryKey>;
  anchorKey: VirtualWorkspaceEntryKey | null;
};

export type WorkspaceSelectionSummary = {
  total: number;
  fileCount: number;
  folderCount: number;
};

export function toWorkspaceFolderSelectionKey(folderPath: string): VirtualWorkspaceEntryKey {
  return `folder:${folderPath}`;
}

export function toWorkspaceFileSelectionKey(fileId: string): VirtualWorkspaceEntryKey {
  return `file:${fileId}`;
}

function isWorkspaceSelectionKeyValid(workspace: VirtualWorkspaceState, key: VirtualWorkspaceEntryKey): boolean {
  if (key.startsWith("folder:")) {
    return workspace.folders.has(key.slice("folder:".length));
  }
  if (key.startsWith("file:")) {
    return workspace.filesById.has(key.slice("file:".length));
  }
  return false;
}

export function normalizeWorkspaceSelectionState(
  workspace: VirtualWorkspaceState,
  selection: WorkspaceSelectionState,
  fallbackFolderPath?: string,
): void {
  // Selection can contain stale keys after rename/move/delete; compact it before each render/use.
  const nextSelected = new Set<VirtualWorkspaceEntryKey>();
  for (const key of selection.selectedEntryKeys) {
    if (isWorkspaceSelectionKeyValid(workspace, key)) {
      nextSelected.add(key);
    }
  }

  if (nextSelected.size === 0) {
    const fallback = fallbackFolderPath || workspace.selectedFolderPath || workspace.rootPath;
    nextSelected.add(toWorkspaceFolderSelectionKey(fallback));
  }

  selection.selectedEntryKeys = nextSelected;

  if (!selection.anchorKey || !isWorkspaceSelectionKeyValid(workspace, selection.anchorKey)) {
    selection.anchorKey = nextSelected.values().next().value || null;
  }
}

export function resolveWorkspaceSelectionGesture(
  orderedKeys: VirtualWorkspaceEntryKey[],
  currentSelection: ReadonlySet<VirtualWorkspaceEntryKey>,
  currentAnchor: VirtualWorkspaceEntryKey | null,
  clickedKey: VirtualWorkspaceEntryKey,
  options: { toggle: boolean; range: boolean },
): WorkspaceSelectionState {
  // Explorer-style precedence: Shift(range) > Ctrl/Cmd(toggle) > single replace.
  const clickedIndex = orderedKeys.indexOf(clickedKey);

  if (options.range && clickedIndex >= 0) {
    const anchor = currentAnchor && orderedKeys.includes(currentAnchor) ? currentAnchor : clickedKey;
    const anchorIndex = orderedKeys.indexOf(anchor);
    if (anchorIndex >= 0) {
      const start = Math.min(anchorIndex, clickedIndex);
      const end = Math.max(anchorIndex, clickedIndex);
      const selectedEntryKeys = new Set<VirtualWorkspaceEntryKey>();
      for (let index = start; index <= end; index += 1) {
        selectedEntryKeys.add(orderedKeys[index]);
      }
      return { selectedEntryKeys, anchorKey: anchor };
    }
  }

  if (options.toggle) {
    const selectedEntryKeys = new Set<VirtualWorkspaceEntryKey>(currentSelection);
    if (selectedEntryKeys.has(clickedKey)) {
      selectedEntryKeys.delete(clickedKey);
    } else {
      selectedEntryKeys.add(clickedKey);
    }
    if (selectedEntryKeys.size === 0) {
      selectedEntryKeys.add(clickedKey);
    }
    return { selectedEntryKeys, anchorKey: clickedKey };
  }

  return {
    selectedEntryKeys: new Set<VirtualWorkspaceEntryKey>([clickedKey]),
    anchorKey: clickedKey,
  };
}

export function remapWorkspaceSelectionFileIds(
  selection: WorkspaceSelectionState,
  remapMap: Map<string, string>,
): void {
  const remapped = new Set<VirtualWorkspaceEntryKey>();
  for (const key of selection.selectedEntryKeys) {
    if (!key.startsWith("file:")) {
      remapped.add(key);
      continue;
    }
    const fileId = key.slice("file:".length);
    remapped.add(toWorkspaceFileSelectionKey(remapMap.get(fileId) || fileId));
  }
  selection.selectedEntryKeys = remapped;

  if (selection.anchorKey?.startsWith("file:")) {
    const fileId = selection.anchorKey.slice("file:".length);
    selection.anchorKey = toWorkspaceFileSelectionKey(remapMap.get(fileId) || fileId);
  }
}

export function removeWorkspaceSelectionFileId(
  selection: WorkspaceSelectionState,
  fileId: string,
): void {
  const key = toWorkspaceFileSelectionKey(fileId);
  selection.selectedEntryKeys.delete(key);
  if (selection.anchorKey === key) {
    selection.anchorKey = null;
  }
}

export function summarizeWorkspaceSelection(selectedEntryKeys: ReadonlySet<VirtualWorkspaceEntryKey>): WorkspaceSelectionSummary {
  let fileCount = 0;
  let folderCount = 0;
  for (const key of selectedEntryKeys) {
    if (key.startsWith("file:")) fileCount += 1;
    if (key.startsWith("folder:")) folderCount += 1;
  }
  return {
    total: fileCount + folderCount,
    fileCount,
    folderCount,
  };
}
