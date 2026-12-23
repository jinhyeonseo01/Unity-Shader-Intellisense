import { copyTreeRelativePath } from "./tree-copy-path";
import {
  copyVirtualFile,
  copyVirtualFolder,
  createVirtualFileGroup,
  createVirtualFolder,
  deleteVirtualFile,
  deleteVirtualFolder,
  getVirtualFileById,
  getVirtualFileByPath,
  getVirtualFileParentPath,
  getVirtualFolderDisplayName,
  moveVirtualFile,
  moveVirtualFolder,
  persistVirtualWorkspaceState,
  renameVirtualFile,
  renameVirtualFolder,
  renameVirtualWorkspace,
  type VirtualWorkspaceFile,
  type VirtualWorkspaceFileRemap,
} from "../state/virtual-workspace-state";
import { toWorkspaceRelativePath } from "../workspace/share-link";
import {
  confirmWorkspaceDanger,
  promptWorkspaceReplace,
  type PartialWorkspacePromptTexts,
  type WorkspaceDialogApi,
} from "../workspace/file-prompts";
import {
  buildWorkspaceTemplateFiles,
  listWorkspaceFileTemplates,
  type WorkspaceFileTemplateId,
} from "@clerin/shader-engine/shaderlab/file-templates";
import { resolveVirtualEntryName } from "../state/virtual-workspace-state";
import {
  type VirtualWorkspaceContextTarget,
  type VirtualWorkspaceDragEntry,
  type WorkspaceInlineEdit,
} from "../ui/virtual-workspace-panel";
import {
  toWorkspaceFileSelectionKey,
  toWorkspaceFolderSelectionKey,
  type VirtualWorkspaceEntryKey,
} from "../state/workspace-selection-state";
import {
  createWorkspaceClipboard,
  templateIdOfAction,
  type WorkspaceContextActionId,
} from "../workspace/context-menu";
import type { RuntimeState } from "./runtime-state";
import { commitPendingWorkspaceEdits } from "./pending-workspace-edits";
import {
  captureDeletedFolder,
  undoExplorerChanges,
  type ExplorerChange,
  type ExplorerUndoStep,
} from "../workspace/explorer-undo";
import { clearActivityNotice, setActivityNotice, type ActivityNotice } from "../viewer/activity";

type TextFn = (
  state: RuntimeState,
  key: string,
  params?: Record<string, string | number>,
) => string;

type WorkspaceRuntimeMutationsDeps = {
  text: TextFn;
  dialogApi: WorkspaceDialogApi;
  setStatus: (state: RuntimeState, text: string) => void;
  hideContextMenu: () => void;
  getTargetFolderPath: (target: VirtualWorkspaceContextTarget) => string;
  setAllWorkspaceFoldersCollapsed: (collapsed: boolean) => void;
  renderFilesList: (activeFileId: string | null) => void;
  finalizeWorkspaceMutation: (
    options: {
      statusText?: string;
      syncOptions?: {
        preferredOpenFileId?: string | null;
        fileRemaps?: VirtualWorkspaceFileRemap[];
        removedFileIds?: string[];
      };
      refreshFilesListOnly?: boolean;
    },
  ) => Promise<void>;
  resolveWorkspaceClipboardFileSource: () => VirtualWorkspaceFile | null;
  focusWorkspaceEntry: (key: VirtualWorkspaceEntryKey) => void;
  // Everything selected (no root, nothing inside a selected folder).
  resolveSelectedTargets: () => Exclude<VirtualWorkspaceContextTarget, { kind: "empty" }>[];
};

export type WorkspaceRuntimeMutationsController = {
  createWorkspaceFolderAt: (parentPath: string) => void;
  createWorkspaceFileAt: (parentPath: string, templateId?: WorkspaceFileTemplateId) => void;
  dropWorkspaceEntries: (entries: VirtualWorkspaceDragEntry[], targetFolderPath: string, mode: "move" | "copy") => Promise<void>;
  runWorkspaceContextAction: (actionId: WorkspaceContextActionId, target: VirtualWorkspaceContextTarget) => Promise<void>;
  commitInlineEdit: (name: string, refocus: boolean) => Promise<void>;
  cancelInlineEdit: (refocus: boolean) => void;
  // Types the open workspace's name on the root row (F2 on the root, or the switcher).
  renameWorkspaceInline: () => void;
  undoWorkspaceChange: () => Promise<void>;
};

// An entry a move takes along, or the entry already at the place it would land.
type MoveEntry = { kind: "file"; fileId: string; path: string } | { kind: "folder"; path: string };

function toSingleFileRemap(
  previousFileId: string,
  previousPath: string,
  file: VirtualWorkspaceFile,
): VirtualWorkspaceFileRemap[] {
  return [{ previousFileId, previousPath, file }];
}

export function createWorkspaceRuntimeMutationsController(
  state: RuntimeState,
  deps: WorkspaceRuntimeMutationsDeps,
): WorkspaceRuntimeMutationsController {
  function buildWorkspacePromptTexts(): PartialWorkspacePromptTexts {
    return {
      importExtensionTitle: deps.text(state, "layout.workspaceDialog.importExtensions.title"),
      importExtensionPrompt: (summary: string, total: number) =>
        deps.text(state, "prompt.workspace.importExtensions", { summary, entries: total }),
      actionImport: deps.text(state, "layout.workspaceDialog.action.import"),
      actionCancel: deps.text(state, "layout.workspaceDialog.action.cancel"),
      importSelectionRequired: deps.text(state, "layout.workspaceDialog.validation.importSelectionRequired"),
    };
  }

  // Explorer undo: one step per move, rename or delete, newest last.
  const UNDO_LIMIT = 50;
  const UNDO_NOTICE_MS = 10_000;
  const undoStack: ExplorerUndoStep[] = [];
  let undoNotice: ActivityNotice | null = null;

  function dismissUndoNotice(): void {
    if (undoNotice) clearActivityNotice(undoNotice);
    undoNotice = null;
  }

  function recordUndo(changes: ExplorerChange[], label: string): void {
    // A newer step makes a shown "Undo" point at something else.
    dismissUndoNotice();
    if (changes.length === 0) return;
    undoStack.push({ workspaceId: state.virtualWorkspace.activeWorkspaceId, label, changes });
    if (undoStack.length > UNDO_LIMIT) undoStack.shift();
  }

  // After a delete (it no longer asks first for one item): the toolbar offers Undo for a while.
  function offerUndo(label: string): void {
    const notice: ActivityNotice = {
      key: "status.workspace.deleted.undoable",
      params: { label },
      actionKey: "activity.action.undo",
      action: () => {
        void undoWorkspaceChange();
      },
    };
    undoNotice = notice;
    setActivityNotice(notice);
    window.setTimeout(() => {
      if (undoNotice === notice) dismissUndoNotice();
    }, UNDO_NOTICE_MS);
  }

  async function undoWorkspaceChange(): Promise<void> {
    dismissUndoNotice();
    // Steps of another workspace (switched since) are dropped.
    while (undoStack.length > 0 && undoStack[undoStack.length - 1].workspaceId !== state.virtualWorkspace.activeWorkspaceId) {
      undoStack.pop();
    }
    const step = undoStack.pop();
    if (!step) {
      deps.setStatus(state, deps.text(state, "status.workspace.undo.nothing"));
      return;
    }
    deps.hideContextMenu();
    commitPendingWorkspaceEdits(state);
    const { fileRemaps, restoredKeys } = undoExplorerChanges(state.virtualWorkspace, step.changes);
    if (restoredKeys.length > 0) {
      state.workspaceSelectedEntryKeys = new Set(restoredKeys);
      state.workspaceSelectionAnchorKey = restoredKeys[restoredKeys.length - 1];
    }
    await deps.finalizeWorkspaceMutation({
      syncOptions: { fileRemaps },
      statusText: deps.text(state, "status.workspace.undo.done", { action: step.label }),
    });
    if (restoredKeys.length > 0) deps.focusWorkspaceEntry(restoredKeys[restoredKeys.length - 1]);
  }

  // Deletes an entry and records it for undo (its text included); returns the removed file ids.
  function deleteEntryRecorded(entry: MoveEntry, changes: ExplorerChange[]): string[] {
    if (entry.kind === "file") {
      const file = getVirtualFileById(state.virtualWorkspace, entry.fileId);
      if (!file || !deleteVirtualFile(state.virtualWorkspace, entry.fileId).ok) return [];
      changes.push({ kind: "file-deleted", path: file.path, source: file.source });
      return [entry.fileId];
    }
    const captured = captureDeletedFolder(state.virtualWorkspace, entry.path);
    const removed = deleteVirtualFolder(state.virtualWorkspace, entry.path);
    if (!removed.ok) return [];
    changes.push(captured);
    return removed.removedFileIds;
  }

  // New folder and rename are typed in the tree (VS Code style): the edit is
  // state the explorer render draws as an input; Enter or leaving it commits.
  function startInlineEdit(edit: WorkspaceInlineEdit): void {
    deps.hideContextMenu();
    state.workspaceInlineEdit = edit;
    if (edit.kind === "create-folder" || edit.kind === "create-file") {
      state.virtualWorkspace.collapsedFolderPaths.delete(edit.parentPath);
    }
    deps.renderFilesList(state.documentState.currentFileId);
  }

  function renameWorkspaceInline(): void {
    startInlineEdit({ kind: "rename-workspace", draft: state.virtualWorkspace.activeWorkspaceName });
  }

  function selectEntry(key: VirtualWorkspaceEntryKey): void {
    state.workspaceSelectedEntryKeys = new Set([key]);
    state.workspaceSelectionAnchorKey = key;
  }

  function inlineEditEntryKey(edit: WorkspaceInlineEdit): VirtualWorkspaceEntryKey {
    if (edit.kind === "rename-workspace") return toWorkspaceFolderSelectionKey(state.virtualWorkspace.rootPath);
    if (edit.kind !== "rename") return toWorkspaceFolderSelectionKey(edit.parentPath);
    return edit.target.kind === "file"
      ? toWorkspaceFileSelectionKey(edit.target.fileId)
      : toWorkspaceFolderSelectionKey(edit.target.folderPath);
  }

  function cancelInlineEdit(refocus: boolean): void {
    const edit = state.workspaceInlineEdit;
    if (!edit) return;
    state.workspaceInlineEdit = null;
    deps.renderFilesList(state.documentState.currentFileId);
    if (refocus) deps.focusWorkspaceEntry(inlineEditEntryKey(edit));
  }

  async function commitInlineEdit(name: string, refocus: boolean): Promise<void> {
    const edit = state.workspaceInlineEdit;
    if (!edit) return;
    state.workspaceInlineEdit = null;
    const failed = (key: string, reason: string): void => {
      deps.renderFilesList(state.documentState.currentFileId);
      deps.setStatus(state, deps.text(state, key, { reason }));
      if (refocus) deps.focusWorkspaceEntry(inlineEditEntryKey(edit));
    };

    if (edit.kind === "create-folder") {
      const created = createVirtualFolder(state.virtualWorkspace, edit.parentPath, name);
      if (!created.ok) return failed("status.workspace.createFolder.failed", created.reason);
      const key = toWorkspaceFolderSelectionKey(created.folderPath);
      selectEntry(key);
      await deps.finalizeWorkspaceMutation({
        refreshFilesListOnly: true,
        statusText: deps.text(state, "status.workspace.createFolder.created", { path: created.folderPath }),
      });
      if (refocus) deps.focusWorkspaceEntry(key);
      return;
    }

    if (edit.kind === "create-file") {
      const fileName = resolveVirtualEntryName("file", name);
      const created = createVirtualFileGroup(state.virtualWorkspace, edit.parentPath, fileName,
        (mainName) => buildWorkspaceTemplateFiles(mainName, edit.templateId ?? undefined));
      if (!created.ok) return failed("status.workspace.createFile.failed", created.reason);
      const main = created.files[0]!;
      const key = toWorkspaceFileSelectionKey(main.fileId);
      selectEntry(key);
      await deps.finalizeWorkspaceMutation({
        syncOptions: { preferredOpenFileId: main.fileId },
        statusText: deps.text(state, "status.workspace.createFile.created", { path: main.path }),
      });
      if (refocus) deps.focusWorkspaceEntry(key);
      return;
    }

    if (edit.kind === "rename-workspace") {
      const renamed = renameVirtualWorkspace(state.virtualWorkspace, state.virtualWorkspace.activeWorkspaceId, name);
      if (!renamed.ok) return failed("status.workspace.renameWorkspace.failed", renamed.reason);
      persistVirtualWorkspaceState(state.virtualWorkspace);
      deps.renderFilesList(state.documentState.currentFileId);
      deps.setStatus(state, deps.text(state, "status.workspace.renameWorkspace.done", { name: renamed.workspace.name }));
      if (refocus) deps.focusWorkspaceEntry(inlineEditEntryKey(edit));
      return;
    }

    const target = edit.target;
    if (target.kind === "file") {
      const renamed = renameVirtualFile(state.virtualWorkspace, target.fileId, name);
      if (!renamed.ok) return failed("status.workspace.rename.failed", renamed.reason);
      const key = toWorkspaceFileSelectionKey(renamed.file.fileId);
      selectEntry(key);
      const statusText = deps.text(state, "status.workspace.renamedFile", { path: renamed.file.path });
      if (renamed.file.path !== target.filePath) {
        recordUndo([{ kind: "file-moved", from: target.filePath, to: renamed.file.path }], statusText);
      }
      await deps.finalizeWorkspaceMutation({
        syncOptions: {
          preferredOpenFileId: renamed.file.fileId,
          fileRemaps: toSingleFileRemap(target.fileId, target.filePath, renamed.file),
        },
        statusText,
      });
      if (refocus) deps.focusWorkspaceEntry(key);
      return;
    }

    const renamed = renameVirtualFolder(state.virtualWorkspace, target.folderPath, name);
    if (!renamed.ok) return failed("status.workspace.rename.failed", renamed.reason);
    const key = toWorkspaceFolderSelectionKey(renamed.folderPath);
    selectEntry(key);
    const statusText = deps.text(state, "status.workspace.renamedFolder", { path: renamed.folderPath });
    if (renamed.folderPath !== target.folderPath) {
      recordUndo([{ kind: "folder-moved", from: target.folderPath, to: renamed.folderPath }], statusText);
    }
    await deps.finalizeWorkspaceMutation({
      syncOptions: { fileRemaps: renamed.fileRemaps },
      statusText,
    });
    if (refocus) deps.focusWorkspaceEntry(key);
  }

  function createWorkspaceFolderAt(parentPath: string): void {
    const parent = parentPath || state.virtualWorkspace.selectedFolderPath || state.virtualWorkspace.rootPath;
    startInlineEdit({ kind: "create-folder", parentPath: parent, draft: "" });
  }

  // "New File..." starts empty; a template from "New from Template ▸" starts
  // with its file name, the part before the extension selected.
  function createWorkspaceFileAt(parentPath: string, templateId?: WorkspaceFileTemplateId): void {
    const parent = parentPath || state.virtualWorkspace.selectedFolderPath || state.virtualWorkspace.rootPath;
    const template = templateId ? listWorkspaceFileTemplates().find((item) => item.id === templateId) : undefined;
    const initialName = template?.defaultFileName ?? "";
    startInlineEdit({ kind: "create-file", parentPath: parent, draft: initialName, initialName, templateId: template?.id ?? null });
  }

  // The entry already where a move of `entry` into the folder would land.
  // A folder that holds the moved entry is never one to replace.
  function moveConflictOf(entry: MoveEntry, targetFolderPath: string): MoveEntry | null {
    const destination = `${targetFolderPath}/${entry.path.split("/").pop() || ""}`;
    if (entry.kind === "file") {
      const existing = getVirtualFileByPath(state.virtualWorkspace, destination);
      return existing && existing.fileId !== entry.fileId ? { kind: "file", fileId: existing.fileId, path: existing.path } : null;
    }
    if (destination === entry.path || !state.virtualWorkspace.folders.has(destination)) return null;
    if (entry.path.startsWith(`${destination}/`)) return null;
    return { kind: "folder", path: destination };
  }

  function askMoveConflict(
    conflicts: readonly MoveEntry[],
    targetFolderPath: string,
  ): Promise<"replace" | "keep-both" | null> {
    return promptWorkspaceReplace({
      dialog: deps.dialogApi,
      names: conflicts.map((conflict) => conflict.path.split("/").pop() || ""),
      folderName: getVirtualFolderDisplayName(targetFolderPath),
      text: (key, params) => deps.text(state, key, params),
    });
  }

  // Cut-paste asks like a drop. Null when cancelled, else the ids of replaced
  // files (the replacement is recorded in `changes`).
  async function replaceOnPaste(entry: MoveEntry, targetFolderPath: string, changes: ExplorerChange[]): Promise<string[] | null> {
    const conflict = moveConflictOf(entry, targetFolderPath);
    const resolution = await askMoveConflict(conflict ? [conflict] : [], targetFolderPath);
    if (!resolution) return null;
    if (resolution !== "replace" || !conflict) return [];
    commitPendingWorkspaceEdits(state);
    return deleteEntryRecorded(conflict, changes);
  }

  function toMoveEntry(entry: VirtualWorkspaceDragEntry): MoveEntry {
    return entry.kind === "file"
      ? { kind: "file", fileId: entry.fileId, path: entry.filePath }
      : { kind: "folder", path: entry.folderPath };
  }

  // Drop from the tree: every entry moves (or, with the copy key, is copied)
  // into the folder. Open tabs follow moved files; the dropped entries end up selected.
  async function dropWorkspaceEntries(
    entries: VirtualWorkspaceDragEntry[],
    targetFolderPath: string,
    mode: "move" | "copy",
  ): Promise<void> {
    const rootPath = state.virtualWorkspace.rootPath;
    const moving = mode === "move"
      ? entries.filter((entry) => (getVirtualFileParentPath(toMoveEntry(entry).path) || rootPath) !== targetFolderPath)
      : entries;
    // Name clashes are a move's question; a copy always gets a free name.
    const conflictByEntry = new Map<VirtualWorkspaceDragEntry, MoveEntry>();
    if (mode === "move") {
      for (const entry of moving) {
        const conflict = moveConflictOf(toMoveEntry(entry), targetFolderPath);
        if (conflict) conflictByEntry.set(entry, conflict);
      }
    }
    const resolution = await askMoveConflict([...conflictByEntry.values()], targetFolderPath);
    if (!resolution) return;
    if (resolution === "replace") commitPendingWorkspaceEdits(state);
    const changes: ExplorerChange[] = [];
    const fileRemaps: VirtualWorkspaceFileRemap[] = [];
    const removedFileIds: string[] = [];
    const replacedPaths = new Set<string>();
    const resultKeys: VirtualWorkspaceEntryKey[] = [];
    const resultPaths: string[] = [];
    let failure: string | null = null;
    for (const entry of moving) {
      const sourcePath = toMoveEntry(entry).path;
      const conflict = conflictByEntry.get(entry);
      // Each clash is replaced once: two dragged entries of one name keep both.
      if (resolution === "replace" && conflict && !replacedPaths.has(conflict.path)) {
        replacedPaths.add(conflict.path);
        removedFileIds.push(...deleteEntryRecorded(conflict, changes));
      }
      if (entry.kind === "file") {
        const done = mode === "move"
          ? moveVirtualFile(state.virtualWorkspace, entry.fileId, targetFolderPath)
          : copyVirtualFile(state.virtualWorkspace, entry.fileId, targetFolderPath);
        if (!done.ok) { failure = done.reason; continue; }
        if (mode === "move") {
          fileRemaps.push(...toSingleFileRemap(entry.fileId, sourcePath, done.file));
          changes.push({ kind: "file-moved", from: sourcePath, to: done.file.path });
        }
        resultKeys.push(toWorkspaceFileSelectionKey(done.file.fileId));
        resultPaths.push(done.file.path);
        continue;
      }
      if (mode === "move") {
        const moved = moveVirtualFolder(state.virtualWorkspace, entry.folderPath, targetFolderPath);
        if (!moved.ok) { failure = moved.reason; continue; }
        fileRemaps.push(...moved.fileRemaps);
        changes.push({ kind: "folder-moved", from: sourcePath, to: moved.folderPath });
        resultKeys.push(toWorkspaceFolderSelectionKey(moved.folderPath));
        resultPaths.push(moved.folderPath);
      } else {
        const copied = copyVirtualFolder(state.virtualWorkspace, entry.folderPath, targetFolderPath);
        if (!copied.ok) { failure = copied.reason; continue; }
        resultKeys.push(toWorkspaceFolderSelectionKey(copied.folderPath));
        resultPaths.push(copied.folderPath);
      }
    }
    if (resultKeys.length === 0) {
      if (failure) deps.setStatus(state, deps.text(state, "status.workspace.move.failed", { reason: failure }));
      return;
    }
    state.workspaceSelectedEntryKeys = new Set(resultKeys);
    state.workspaceSelectionAnchorKey = resultKeys[resultKeys.length - 1];
    state.virtualWorkspace.collapsedFolderPaths.delete(targetFolderPath);
    const single = resultKeys.length === 1;
    const isFile = single && resultKeys[0].startsWith("file:");
    const statusText = !single
      ? deps.text(state, mode === "move" ? "status.workspace.movedEntries" : "status.workspace.copiedEntries", {
        count: resultKeys.length,
        path: targetFolderPath,
      })
      : mode === "move"
        ? deps.text(state, isFile ? "status.workspace.movedFile" : "status.workspace.movedFolder", { path: resultPaths[0] })
        : deps.text(state, isFile ? "status.workspace.copiedFile" : "status.workspace.copiedFolder", { path: resultPaths[0] });
    recordUndo(changes, statusText);
    await deps.finalizeWorkspaceMutation({ syncOptions: { fileRemaps, removedFileIds }, statusText });
  }

  async function runWorkspaceContextAction(
    actionId: WorkspaceContextActionId,
    target: VirtualWorkspaceContextTarget,
  ): Promise<void> {
    const targetFolderPath = deps.getTargetFolderPath(target);
    if (actionId === "new-folder") {
      createWorkspaceFolderAt(targetFolderPath);
      return;
    }
    const templateId = templateIdOfAction(actionId);
    if (actionId === "new-file" || templateId) {
      createWorkspaceFileAt(targetFolderPath, templateId ?? undefined);
      return;
    }
    if (actionId === "copy-relative-path") {
      deps.hideContextMenu();
      await copyTreeRelativePath(state, deps, target.kind === "file" ? target.filePath : target.folderPath);
      return;
    }
    if (actionId === "expand-all" || actionId === "collapse-all") {
      deps.setAllWorkspaceFoldersCollapsed(actionId === "collapse-all");
      deps.renderFilesList(state.documentState.currentFileId);
      deps.setStatus(
        state,
        actionId === "collapse-all"
          ? deps.text(state, "status.workspace.folders.collapsed")
          : deps.text(state, "status.workspace.folders.expanded"),
      );
      return;
    }
    if (actionId === "copy" || actionId === "cut") {
      if (target.kind === "empty") return;
      state.workspaceClipboard = createWorkspaceClipboard(actionId, target);
      deps.hideContextMenu();
      const label = target.kind === "file"
        ? (toWorkspaceRelativePath(target.filePath) || target.filePath)
        : (toWorkspaceRelativePath(target.folderPath) || target.folderPath);
      deps.setStatus(
        state,
        actionId === "copy"
          ? deps.text(state, "status.workspace.clipboard.copied", { path: label })
          : deps.text(state, "status.workspace.clipboard.cut", { path: label }),
      );
      return;
    }
    if (actionId === "rename") {
      if (target.kind === "empty") return;
      // The root folder keeps its name: renaming it names the workspace.
      if (target.kind === "folder" && target.folderPath === state.virtualWorkspace.rootPath) {
        renameWorkspaceInline();
        return;
      }
      const currentName = (target.kind === "file" ? target.filePath : target.folderPath).split("/").pop() || "";
      startInlineEdit({ kind: "rename", target, draft: currentName });
      return;
    }
    if (actionId === "delete") {
      if (target.kind === "empty") return;
      deps.hideContextMenu();
      // The whole selection when the target is part of it (VS Code).
      const targetKey = target.kind === "file"
        ? toWorkspaceFileSelectionKey(target.fileId)
        : toWorkspaceFolderSelectionKey(target.folderPath);
      const targets = state.workspaceSelectedEntryKeys.has(targetKey) ? deps.resolveSelectedTargets() : [target];
      if (targets.length === 0) return;
      const labelOf = (entry: (typeof targets)[number]): string => {
        const path = entry.kind === "file" ? entry.filePath : entry.folderPath;
        return toWorkspaceRelativePath(path) || path;
      };
      // One item goes at once (Undo brings it back); several ask first.
      if (targets.length > 1) {
        const yes = await confirmWorkspaceDanger({
          title: deps.text(state, "context.workspace.delete"),
          description: deps.text(state, "prompt.workspace.deleteConfirmMany", {
            count: targets.length,
            names: targets.slice(0, 5).map(labelOf).join(", ") + (targets.length > 5 ? ", …" : ""),
          }),
          submitLabel: deps.text(state, "context.workspace.delete"),
          dialog: deps.dialogApi,
          texts: buildWorkspacePromptTexts(),
        });
        if (!yes) return;
      }
      commitPendingWorkspaceEdits(state);
      const changes: ExplorerChange[] = [];
      const removedFileIds: string[] = [];
      let failure: string | null = null;
      for (const entry of targets) {
        const recorded = changes.length;
        const removed = deleteEntryRecorded(
          entry.kind === "file" ? { kind: "file", fileId: entry.fileId, path: entry.filePath } : { kind: "folder", path: entry.folderPath },
          changes,
        );
        if (changes.length === recorded) failure = labelOf(entry);
        removedFileIds.push(...removed);
      }
      if (changes.length === 0) {
        deps.setStatus(state, deps.text(state, "status.workspace.delete.failed", { reason: failure || "" }));
        return;
      }
      const single = targets.length === 1;
      const label = single ? labelOf(targets[0]) : String(targets.length);
      const statusText = single
        ? deps.text(state, targets[0].kind === "file" ? "status.workspace.deletedFile" : "status.workspace.deletedFolder", { path: label })
        : deps.text(state, "status.workspace.deletedEntries", { count: targets.length });
      recordUndo(changes, statusText);
      await deps.finalizeWorkspaceMutation({ syncOptions: { removedFileIds }, statusText });
      offerUndo(single ? label : deps.text(state, "workspace.drag.count", { count: targets.length }));
      return;
    }
    if (actionId === "paste") {
      const clipboard = state.workspaceClipboard;
      deps.hideContextMenu();
      if (!clipboard) return;
      if (clipboard.kind === "file") {
        const sourceFile = deps.resolveWorkspaceClipboardFileSource();
        if (!sourceFile) {
          deps.setStatus(state, deps.text(state, "status.workspace.paste.failedSourceMissing"));
          return;
        }
        if (clipboard.mode === "copy") {
          const copied = copyVirtualFile(state.virtualWorkspace, sourceFile.fileId, targetFolderPath);
          if (!copied.ok) {
            deps.setStatus(state, deps.text(state, "status.workspace.paste.failedReason", { reason: copied.reason }));
            return;
          }
          await deps.finalizeWorkspaceMutation({
            syncOptions: { preferredOpenFileId: copied.file.fileId },
            statusText: deps.text(state, "status.workspace.pastedFile", { path: copied.file.path }),
          });
          return;
        }
        const changes: ExplorerChange[] = [];
        const removedFileIds = await replaceOnPaste({ kind: "file", fileId: sourceFile.fileId, path: sourceFile.path }, targetFolderPath, changes);
        if (!removedFileIds) return;
        const moved = moveVirtualFile(state.virtualWorkspace, sourceFile.fileId, targetFolderPath);
        if (!moved.ok) {
          deps.setStatus(state, deps.text(state, "status.workspace.paste.failedReason", { reason: moved.reason }));
          return;
        }
        state.workspaceClipboard = null;
        const statusText = deps.text(state, "status.workspace.movedFile", { path: moved.file.path });
        changes.push({ kind: "file-moved", from: sourceFile.path, to: moved.file.path });
        recordUndo(changes, statusText);
        await deps.finalizeWorkspaceMutation({
          syncOptions: {
            preferredOpenFileId: moved.file.fileId,
            fileRemaps: toSingleFileRemap(sourceFile.fileId, sourceFile.path, moved.file),
            removedFileIds,
          },
          statusText,
        });
        return;
      }
      if (clipboard.kind !== "folder") return;
      if (clipboard.mode === "copy") {
        const copied = copyVirtualFolder(state.virtualWorkspace, clipboard.path, targetFolderPath);
        if (!copied.ok) {
          deps.setStatus(state, deps.text(state, "status.workspace.paste.failedReason", { reason: copied.reason }));
          return;
        }
        await deps.finalizeWorkspaceMutation({
          syncOptions: {},
          statusText: deps.text(state, "status.workspace.pastedFolder", { path: copied.folderPath }),
        });
        return;
      }
      const changes: ExplorerChange[] = [];
      const removedFileIds = await replaceOnPaste({ kind: "folder", path: clipboard.path }, targetFolderPath, changes);
      if (!removedFileIds) return;
      const moved = moveVirtualFolder(state.virtualWorkspace, clipboard.path, targetFolderPath);
      if (!moved.ok) {
        deps.setStatus(state, deps.text(state, "status.workspace.paste.failedReason", { reason: moved.reason }));
        return;
      }
      state.workspaceClipboard = null;
      const statusText = deps.text(state, "status.workspace.movedFolder", { path: moved.folderPath });
      changes.push({ kind: "folder-moved", from: clipboard.path, to: moved.folderPath });
      recordUndo(changes, statusText);
      await deps.finalizeWorkspaceMutation({
        syncOptions: { fileRemaps: moved.fileRemaps, removedFileIds },
        statusText,
      });
      return;
    }
    if (actionId === "duplicate") {
      deps.hideContextMenu();
      if (target.kind === "file") {
        const copied = copyVirtualFile(state.virtualWorkspace, target.fileId, getVirtualFileParentPath(target.filePath));
        if (!copied.ok) {
          deps.setStatus(state, deps.text(state, "status.workspace.duplicate.failed", { reason: copied.reason }));
          return;
        }
        await deps.finalizeWorkspaceMutation({
          syncOptions: { preferredOpenFileId: copied.file.fileId },
          statusText: deps.text(state, "status.workspace.duplicatedFile", { path: copied.file.path }),
        });
        return;
      }
      if (target.kind !== "folder") return;
      const parentFolderPath = target.folderPath.includes("/")
        ? target.folderPath.slice(0, target.folderPath.lastIndexOf("/"))
        : state.virtualWorkspace.rootPath;
      const copied = copyVirtualFolder(state.virtualWorkspace, target.folderPath, parentFolderPath);
      if (!copied.ok) {
        deps.setStatus(state, deps.text(state, "status.workspace.duplicate.failed", { reason: copied.reason }));
        return;
      }
      await deps.finalizeWorkspaceMutation({
        syncOptions: {},
        statusText: deps.text(state, "status.workspace.duplicatedFolder", { path: copied.folderPath }),
      });
    }
  }

  return {
    createWorkspaceFolderAt,
    createWorkspaceFileAt,
    dropWorkspaceEntries,
    runWorkspaceContextAction,
    commitInlineEdit,
    cancelInlineEdit,
    renameWorkspaceInline,
    undoWorkspaceChange,
  };
}
