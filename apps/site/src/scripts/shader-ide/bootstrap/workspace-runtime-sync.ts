import type { ViewerManifest } from "../types";
import {
  getVirtualFileById,
  isVirtualFileId,
  listVirtualWorkspaceFiles,
  persistVirtualWorkspaceState,
  type VirtualWorkspaceFile,
  type VirtualWorkspaceFileRemap,
} from "../state/virtual-workspace-state";
import {
  removeWorkspaceSelectionFileId,
  remapWorkspaceSelectionFileIds,
} from "../state/workspace-selection-state";
import { safeSessionStorageRemove, type ViewerTabCursor } from "../state/session-storage";
import { isQuickStartTabId } from "./quick-start";
import type { RuntimeState } from "./runtime-state-types";
import { traceRuntime } from "../runtime-trace";
import { disposeModelForFile, getLiveModelForFile, tryGetModelFileId } from "./model-registry";
import type { OpenFileFn } from "./controller-types";

export type WorkspaceRuntimeSyncOptions = {
  preferredOpenFileId?: string | null;
  fileRemaps?: VirtualWorkspaceFileRemap[];
  removedFileIds?: string[];
  ignoreOpenFileFailure?: boolean;
  suppressGeneratedFallback?: boolean;
};

export type WorkspaceRuntimeSyncController = {
  syncVirtualWorkspaceRuntime: (options?: WorkspaceRuntimeSyncOptions) => Promise<void>;
  registerVirtualWorkspaceFiles: () => void;
  finalizeWorkspaceMutation: (
    options: {
      statusText?: string;
      syncOptions?: WorkspaceRuntimeSyncOptions;
      refreshFilesListOnly?: boolean;
    },
  ) => Promise<void>;
};

type WorkspaceRuntimeSyncDeps = {
  openFile: OpenFileFn;
  refreshWorkspaceIncludeGraph: () => Promise<void>;
  renderTabStrip: () => void;
  renderFilesList: (activeFileId: string | null) => void;
  syncActiveFileQueryParam: (fileId: string | null) => void;
  persistSessionSnapshot: (pageId?: RuntimeState["workbenchState"]["activePageId"], options?: { resume?: boolean }) => void;
  activateQuickStartTab: (options?: { ensureTab?: boolean; focusEditor?: boolean }) => void;
  hideContextMenu: () => void;
  setStatus: (text: string) => void;
};

function toVirtualFileEntry(file: VirtualWorkspaceFile): ViewerManifest["files"][number] {
  return {
    fileId: file.fileId,
    filePath: file.path,
    displayPath: file.path,
    language: file.language,
    lineCount: Math.max(1, String(file.source || "").split(/\r?\n/).length),
  } as ViewerManifest["files"][number];
}

export function createWorkspaceRuntimeSyncController(
  state: RuntimeState,
  deps: WorkspaceRuntimeSyncDeps,
): WorkspaceRuntimeSyncController {
  function applyFileRemapsToState(fileRemaps: VirtualWorkspaceFileRemap[]): void {
    if (fileRemaps.length === 0) return;
    const remapMap = new Map<string, string>(fileRemaps.map((item) => [item.previousFileId, item.file.fileId]));
    state.workbenchState.openTabFileIds = state.workbenchState.openTabFileIds.map((fileId) => remapMap.get(fileId) || fileId);
    state.workbenchState.activeTabFileId = state.workbenchState.activeTabFileId
      ? (remapMap.get(state.workbenchState.activeTabFileId) || state.workbenchState.activeTabFileId)
      : null;
    state.documentState.currentFileId = remapMap.get(state.documentState.currentFileId || "") || state.documentState.currentFileId;
    state.navBack = state.navBack.map((entry) => ({
      ...entry,
      fileId: remapMap.get(entry.fileId) || entry.fileId,
    }));
    state.navForward = state.navForward.map((entry) => ({
      ...entry,
      fileId: remapMap.get(entry.fileId) || entry.fileId,
    }));
    if (state.currentNav) {
      state.currentNav = {
        ...state.currentNav,
        fileId: remapMap.get(state.currentNav.fileId) || state.currentNav.fileId,
      };
    }
    if (state.tabCursorByFileId.size > 0) {
      const next = new Map<string, ViewerTabCursor>();
      for (const [fileId, cursor] of state.tabCursorByFileId.entries()) {
        next.set(remapMap.get(fileId) || fileId, cursor);
      }
      state.tabCursorByFileId = next;
    }
    const selectionState = {
      selectedEntryKeys: state.workspaceSelectedEntryKeys,
      anchorKey: state.workspaceSelectionAnchorKey,
    };
    remapWorkspaceSelectionFileIds(selectionState, remapMap);
    state.workspaceSelectedEntryKeys = selectionState.selectedEntryKeys;
    state.workspaceSelectionAnchorKey = selectionState.anchorKey;
  }

  async function dropRuntimeFile(fileId: string): Promise<void> {
    if (!isVirtualFileId(fileId)) return;

    const timer = state.updateTimers.get(fileId);
    if (timer) {
      window.clearTimeout(timer);
      state.updateTimers.delete(fileId);
    }
    state.updateInFlightByFileId.delete(fileId);
    state.filePayloadPromises.delete(fileId);
    state.documentState.filePayloadCache.delete(fileId);
    state.tabCursorByFileId.delete(fileId);
    state.virtualIncludeEdgesBySource.delete(fileId);
    state.fileViewByFileId.delete(fileId);
    safeSessionStorageRemove(state.documentState.sessionStoragePrefix + fileId);

    const model = getLiveModelForFile(state, fileId);
    if (model) {
      if (state.editor.getModel() === model) {
        state.editor.setModel(null);
      }
      disposeModelForFile(state, fileId);
    }

    state.documentState.filesById.delete(fileId);
    state.workbenchState.openTabFileIds = state.workbenchState.openTabFileIds.filter((tabFileId) => tabFileId !== fileId);
    if (state.workbenchState.activeTabFileId === fileId) {
      state.workbenchState.activeTabFileId = null;
    }
    if (state.documentState.currentFileId === fileId) {
      state.documentState.currentFileId = null;
    }
    state.navBack = state.navBack.filter((entry) => entry.fileId !== fileId);
    state.navForward = state.navForward.filter((entry) => entry.fileId !== fileId);
    if (state.currentNav?.fileId === fileId) {
      state.currentNav = null;
    }
    // A file that replaced this one under the same id keeps its selection.
    if (getVirtualFileById(state.virtualWorkspace, fileId)) return;
    const selectionState = {
      selectedEntryKeys: state.workspaceSelectedEntryKeys,
      anchorKey: state.workspaceSelectionAnchorKey,
    };
    removeWorkspaceSelectionFileId(selectionState, fileId);
    state.workspaceSelectedEntryKeys = selectionState.selectedEntryKeys;
    state.workspaceSelectionAnchorKey = selectionState.anchorKey;
  }

  async function syncVirtualWorkspaceRuntime(options?: WorkspaceRuntimeSyncOptions): Promise<void> {
    traceRuntime("workspace", "sync-runtime-start", {
      preferredOpenFileId: options?.preferredOpenFileId || null,
      fileRemapCount: options?.fileRemaps?.length || 0,
      removedFileCount: options?.removedFileIds?.length || 0,
    });
    // Deleted files go before the remaps: a moved file can take a replaced file's
    // id (Replace on a name clash), and must not inherit its tab state or model.
    for (const fileId of options?.removedFileIds || []) {
      // eslint-disable-next-line no-await-in-loop
      await dropRuntimeFile(fileId);
    }
    const remaps = options?.fileRemaps || [];
    applyFileRemapsToState(remaps);

    const virtualFiles = listVirtualWorkspaceFiles(state.virtualWorkspace);
    const liveVirtualIds = new Set(virtualFiles.map((file) => file.fileId));
    const removed = new Set<string>();
    for (const remap of remaps) {
      if (remap.previousFileId !== remap.file.fileId) {
        removed.add(remap.previousFileId);
      }
    }

    for (const fileId of state.documentState.filesById.keys()) {
      if (!isVirtualFileId(fileId)) continue;
      if (!liveVirtualIds.has(fileId)) {
        removed.add(fileId);
      }
    }

    for (const fileId of removed) {
      // eslint-disable-next-line no-await-in-loop
      await dropRuntimeFile(fileId);
    }

    for (const file of virtualFiles) {
      state.documentState.filesById.set(file.fileId, toVirtualFileEntry(file));
    }

    state.workbenchState.openTabFileIds = state.workbenchState.openTabFileIds
      .filter((fileId) => isQuickStartTabId(fileId) || state.documentState.filesById.has(fileId));
    if (
      state.workbenchState.activeTabFileId
      && !isQuickStartTabId(state.workbenchState.activeTabFileId)
      && !state.documentState.filesById.has(state.workbenchState.activeTabFileId)
    ) {
      state.workbenchState.activeTabFileId = state.workbenchState.openTabFileIds[0] || null;
    }

    deps.renderTabStrip();
    deps.renderFilesList(state.documentState.currentFileId);
    deps.hideContextMenu();

    const preferred = options?.preferredOpenFileId && state.documentState.filesById.has(options.preferredOpenFileId)
      ? options.preferredOpenFileId
      : null;
    if (preferred) {
      await deps.openFile(state, preferred);
      return;
    }

    const current = state.documentState.currentFileId;
    if (current && state.documentState.filesById.has(current)) {
      const editorModel = state.editor.getModel();
      const currentModelFileId = editorModel ? tryGetModelFileId(state, editorModel) : null;
      if (currentModelFileId !== current) {
        await deps.openFile(state, current, state.currentNav?.line, state.currentNav?.col);
        return;
      }
      deps.syncActiveFileQueryParam(current);
      deps.persistSessionSnapshot(undefined, { resume: true });
      return;
    }

    const workspaceFallback = state.workbenchState.activeTabFileId
      || state.workbenchState.openTabFileIds[0]
      || null;
    const fallback = workspaceFallback
      || (options?.suppressGeneratedFallback
        ? null
        : (state.manifest.initialFileId || state.manifest.files[0]?.fileId || null));
    if (isQuickStartTabId(fallback)) {
      deps.activateQuickStartTab({ ensureTab: false });
      return;
    }
    if (fallback && state.documentState.filesById.has(fallback)) {
      try {
        await deps.openFile(state, fallback);
      } catch (error) {
        if (!options?.ignoreOpenFileFailure) {
          throw error;
        }
        console.warn("[shader-ide] workspace runtime fallback open failed", { fileId: fallback, error });
        deps.syncActiveFileQueryParam(state.documentState.currentFileId);
        deps.persistSessionSnapshot(undefined, { resume: true });
      }
      return;
    }
    deps.persistSessionSnapshot(undefined, { resume: true });
    traceRuntime("workspace", "sync-runtime-complete", {
      currentFileId: state.documentState.currentFileId,
      openTabCount: state.workbenchState.openTabFileIds.length,
      virtualFileCount: virtualFiles.length,
    });
  }

  function registerVirtualWorkspaceFiles(): void {
    for (const file of listVirtualWorkspaceFiles(state.virtualWorkspace)) {
      state.documentState.filesById.set(file.fileId, toVirtualFileEntry(file));
    }
  }

  async function finalizeWorkspaceMutation(
    options: {
      statusText?: string;
      syncOptions?: WorkspaceRuntimeSyncOptions;
      refreshFilesListOnly?: boolean;
    },
  ): Promise<void> {
    persistVirtualWorkspaceState(state.virtualWorkspace);
    if (options.syncOptions) {
      await deps.refreshWorkspaceIncludeGraph();
      await syncVirtualWorkspaceRuntime(options.syncOptions);
    } else if (options.refreshFilesListOnly) {
      deps.renderFilesList(state.documentState.currentFileId);
      deps.hideContextMenu();
    }
    if (options.statusText) {
      deps.setStatus(options.statusText);
    }
  }

  return {
    syncVirtualWorkspaceRuntime,
    registerVirtualWorkspaceFiles,
    finalizeWorkspaceMutation,
  };
}
