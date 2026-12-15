// Explorer undo (Ctrl+Z in the tree, the "Undo" after a delete): each move,
// rename or delete records what it changed, and undo applies the inverse.
// Inverses, not snapshots: a file edited after it was moved keeps the edit
// when the move is undone. A deleted file comes back with the text it had.
import {
  createVirtualFile,
  ensureVirtualFolder,
  getVirtualFileByPath,
  getVirtualFileParentPath,
  listVirtualWorkspaceFiles,
  listVirtualWorkspaceFolders,
  relocateVirtualFile,
  relocateVirtualFolder,
  type VirtualWorkspaceFileRemap,
  type VirtualWorkspaceState,
} from "../state/virtual-workspace-state";
import {
  toWorkspaceFileSelectionKey,
  toWorkspaceFolderSelectionKey,
  type VirtualWorkspaceEntryKey,
} from "../state/workspace-selection-state";

export type ExplorerChange =
  | { kind: "file-moved"; from: string; to: string }
  | { kind: "folder-moved"; from: string; to: string }
  | { kind: "file-deleted"; path: string; source: string }
  | { kind: "folder-deleted"; path: string; folders: string[]; files: Array<{ path: string; source: string }> };

export type ExplorerUndoStep = {
  workspaceId: string;
  // The status text of the action, for "Undone: …".
  label: string;
  changes: ExplorerChange[];
};

/** A folder about to be deleted: it, the folders and the files (with their text) below it. */
export function captureDeletedFolder(state: VirtualWorkspaceState, folderPath: string): ExplorerChange {
  const inside = (path: string): boolean => path.startsWith(`${folderPath}/`);
  return {
    kind: "folder-deleted",
    path: folderPath,
    folders: listVirtualWorkspaceFolders(state).filter(inside),
    files: listVirtualWorkspaceFiles(state)
      .filter((file) => inside(file.path))
      .map((file) => ({ path: file.path, source: file.source })),
  };
}

function restoreFile(state: VirtualWorkspaceState, path: string, source: string): string | null {
  const parent = getVirtualFileParentPath(path);
  ensureVirtualFolder(state, parent);
  const created = createVirtualFile(state, parent, path.split("/").pop() || "", source);
  return created.ok ? created.file.fileId : null;
}

/** Applies the inverse of each change, last first. Returns how open tabs follow
 *  and the restored entries (to select). Changes the tree no longer matches
 *  (a file deleted since) are skipped. */
export function undoExplorerChanges(
  state: VirtualWorkspaceState,
  changes: readonly ExplorerChange[],
): { fileRemaps: VirtualWorkspaceFileRemap[]; restoredKeys: VirtualWorkspaceEntryKey[] } {
  const fileRemaps: VirtualWorkspaceFileRemap[] = [];
  const restoredKeys: VirtualWorkspaceEntryKey[] = [];
  for (const change of [...changes].reverse()) {
    if (change.kind === "file-moved") {
      const file = getVirtualFileByPath(state, change.to);
      if (!file) continue;
      const moved = relocateVirtualFile(state, file.fileId, change.from);
      if (!moved.ok) continue;
      fileRemaps.push({ previousFileId: moved.previousFileId, previousPath: moved.previousPath, file: moved.file });
      restoredKeys.push(toWorkspaceFileSelectionKey(moved.file.fileId));
      continue;
    }
    if (change.kind === "folder-moved") {
      const moved = relocateVirtualFolder(state, change.to, change.from);
      if (!moved.ok) continue;
      fileRemaps.push(...moved.fileRemaps);
      restoredKeys.push(toWorkspaceFolderSelectionKey(moved.folderPath));
      continue;
    }
    if (change.kind === "file-deleted") {
      const fileId = restoreFile(state, change.path, change.source);
      if (fileId) restoredKeys.push(toWorkspaceFileSelectionKey(fileId));
      continue;
    }
    ensureVirtualFolder(state, change.path);
    for (const folder of change.folders) ensureVirtualFolder(state, folder);
    for (const file of change.files) restoreFile(state, file.path, file.source);
    restoredKeys.push(toWorkspaceFolderSelectionKey(change.path));
  }
  return { fileRemaps, restoredKeys };
}
