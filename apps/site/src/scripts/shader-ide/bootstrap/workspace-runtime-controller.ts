import type { MonacoModel } from "./runtime-state-types";
import type { ViewerFilePayload } from "../types";
import type { ViewerContextActionId } from "../viewer/context-menu";
import {
  getWorkspaceContextTargetFolderPath as getWorkspaceContextTargetFolderPathCore,
  type WorkspaceContextActionId,
} from "../workspace/context-menu";
import { Check, CopyPlus, Download, FileCode, FolderPlus, PencilLine, Plus, Trash2, Upload } from "lucide";
import {
  buildWorkspaceTemplateFiles,
  listWorkspaceFileTemplates,
  type WorkspaceFileTemplateId,
} from "../workspace/file-templates";
import { showContextMenu } from "../../shared/ui/context-menu";
import type { IconNode } from "../../shared/ui/lucide-icon";
import type { WorkspaceSharePayloadV1 } from "../workspace/share-link";
import {
  createNamedVirtualWorkspace,
  createVirtualFileGroup,
  deleteVirtualWorkspace,
  duplicateVirtualWorkspace,
  uniqueWorkspaceName,
  type VirtualWorkspaceSummary,
  getVirtualFileById,
  getVirtualFileByPath,
  isVirtualFileId,
  listVirtualWorkspaceSummaries,
  onVirtualWorkspaceSaveResult,
  onVirtualWorkspaceStoreChanged,
  syncVirtualWorkspaceFromStore,
  countVirtualWorkspaceBackupsFromLoad,
  listVirtualWorkspaceBackups,
  listVirtualWorkspaceFolders,
  listVirtualWorkspaceFiles,
  persistVirtualWorkspaceState,
  renameVirtualWorkspace,
  resetVirtualWorkspaceState,
  setVirtualWorkspaceLastOpenFileId,
  switchVirtualWorkspace,
  type VirtualWorkspaceFile,
  type VirtualWorkspaceFileRemap,
} from "../state/virtual-workspace-state";
import {
  safeSessionStorageRemove,
  toWorkbenchSessionStorageKey,
} from "../state/session-storage";
import { toWorkspaceFileSelectionKey, toWorkspaceFolderSelectionKey, type VirtualWorkspaceEntryKey } from "../state/workspace-selection-state";
import { persistAnalysisBridgeSettings } from "./settings";
import type { VirtualWorkspaceContextTarget } from "../ui/virtual-workspace-panel";
import { traceRuntime } from "../runtime-trace";
import {
  confirmWorkspaceDanger,
  promptWorkspaceTextInput,
  type WorkspaceDialogApi,
} from "../workspace/file-prompts";
import { createWorkspaceRuntimeSelectionContextController } from "./workspace-runtime-selection-context";
import { createWorkspaceRuntimeSyncController } from "./workspace-runtime-sync";
import { createWorkspaceRuntimeTransferController } from "./workspace-runtime-transfer";
import { createWorkspaceRuntimeMutationsController } from "./workspace-runtime-mutations";
import type { RuntimeState } from "./runtime-state";
import { commitPendingWorkspaceEdits } from "./pending-workspace-edits";
import { getLiveModelForFile } from "./model-registry";
import { clearActivityNotice, setActivityNotice, type ActivityNotice } from "../viewer/activity";
import { isExternalFileDrag, isTreeFilesDrag, readTreeFilesDrag } from "../workspace/dropped-files";

type TextFn = (
  state: RuntimeState,
  key: string,
  params?: Record<string, string | number>,
) => string;

type OpenFileFn = (state: RuntimeState, fileId: string, focusLine?: number, focusCol?: number) => Promise<void>;
type LoadFilePayloadFn = (state: RuntimeState, fileId: string) => Promise<ViewerFilePayload>;
type PersistSessionFn = (
  pageId?: RuntimeState["workbenchState"]["activePageId"],
  options?: { resume?: boolean },
) => void;

type WorkspaceSwitcherMenuActionId =
  | `switch:${string}`
  | "new-workspace"
  | "new-empty-workspace"
  | "new-starter-workspace"
  | "new-zip-workspace"
  | "duplicate-workspace"
  | "rename-workspace"
  | "delete-workspace";

// A new workspace can start with one shader to edit.
const STARTER_TEMPLATE_ID = "shader-urp-unlit" satisfies WorkspaceFileTemplateId;

export type WorkspaceShareSnapshot = {
  encodedPayload: string;
  preferredFileId: string | null;
  fileCount: number;
  rawBytes: number;
  compressedBytes: number;
};

// Replaces only the span between the common start and end of the two texts,
// as one undoable edit; the cursor outside that span keeps its place.
function replaceChangedModelText(
  state: RuntimeState,
  model: Pick<MonacoModel, "getValue" | "getPositionAt" | "pushEditOperations">,
  text: string,
): void {
  const current = model.getValue();
  if (current === text) return;
  let start = 0;
  while (start < current.length && start < text.length && current[start] === text[start]) start += 1;
  let endCurrent = current.length;
  let endText = text.length;
  while (endCurrent > start && endText > start && current[endCurrent - 1] === text[endText - 1]) {
    endCurrent -= 1;
    endText -= 1;
  }
  const range = state.monaco.Range.fromPositions(model.getPositionAt(start), model.getPositionAt(endCurrent));
  model.pushEditOperations([], [{ range, text: text.slice(start, endText) }], () => null);
}

export type WorkspaceRuntimeSyncOptions = {
  preferredOpenFileId?: string | null;
  fileRemaps?: VirtualWorkspaceFileRemap[];
  removedFileIds?: string[];
  ignoreOpenFileFailure?: boolean;
  suppressGeneratedFallback?: boolean;
};

export type WorkspaceRuntimeControllerDeps = {
  text: TextFn;
  dialogApi: WorkspaceDialogApi;
  setStatus: (state: RuntimeState, text: string) => void;
  openFile: OpenFileFn;
  loadFilePayload: LoadFilePayloadFn;
  refreshWorkspaceIncludeGraph: (state: RuntimeState) => Promise<void>;
  triggerFileDownload: (fileName: string, content: string, mimeType?: string) => void;
  renderTabStrip: () => void;
  renderFilesList: (activeFileId: string | null) => void;
  syncActiveFileQueryParam: (fileId: string | null) => void;
  persistSessionSnapshot: PersistSessionFn;
  clearEditWorkspaceRestoreState: () => void;
  activateQuickStartTab: (options?: { ensureTab?: boolean; focusEditor?: boolean }) => void;
  activateWorkspacePageForEditing: (fileId?: string) => boolean;
  isEditWorkspacePageActive: () => boolean;
  showFileInGraph: (fileId: string) => void;
};

export type WorkspaceRuntimeController = {
  registerUiBindings: () => void;
  hideContextMenu: () => void;
  isCurrentFileLocalizableVirtual: () => boolean;
  isEditorEditableContext: () => boolean;
  updateWorkspaceSelectionBadge: () => void;
  renderWorkspaceFilesPanel: (activeFileId: string | null) => void;
  registerVirtualWorkspaceFiles: () => void;
  resolveSharedWorkspaceFileId: (pathOrId: string) => string | null;
  buildWorkspaceShareSnapshot: () => WorkspaceShareSnapshot;
  applyWorkspaceSharePayload: (
    payload: WorkspaceSharePayloadV1,
  ) => { restored: boolean; preferredFileId: string | null; fileCount: number; workspaceName: string };
  syncVirtualWorkspaceRuntime: (options?: WorkspaceRuntimeSyncOptions) => Promise<void>;
  resetWorkspaceData: () => Promise<void>;
  importWorkspaceZip: (file: File) => Promise<void>;
  exportWorkspaceZip: () => void;
  showViewerFileContextMenu: (fileId: string, point: { x: number; y: number }, options: { canOpen: boolean }) => void;
  runViewerContextAction: (actionId: ViewerContextActionId, fileId: string) => Promise<void>;
};

export function createWorkspaceRuntimeController(
  state: RuntimeState,
  deps: WorkspaceRuntimeControllerDeps,
): WorkspaceRuntimeController {
  function getTargetFolderPath(target: VirtualWorkspaceContextTarget): string {
    return getWorkspaceContextTargetFolderPathCore(
      target,
      state.virtualWorkspace.selectedFolderPath || state.virtualWorkspace.rootPath,
    );
  }

  function setAllWorkspaceFoldersCollapsed(collapsed: boolean): void {
    const rootPath = state.virtualWorkspace.rootPath;
    state.virtualWorkspace.collapsedFolderPaths.clear();
    if (!collapsed) return;
    for (const folderPath of listVirtualWorkspaceFolders(state.virtualWorkspace)) {
      if (folderPath === rootPath) continue;
      state.virtualWorkspace.collapsedFolderPaths.add(folderPath);
    }
    persistVirtualWorkspaceState(state.virtualWorkspace);
  }

  function clearVirtualWorkspaceBridgeState(): void {
    state.analysisBridgeSettingsByFileId = new Map(
      [...state.analysisBridgeSettingsByFileId.entries()].filter(([fileId]) => !isVirtualFileId(fileId)),
    );
    state.analysisBridgeResolvedStateByFileId = new Map(
      [...state.analysisBridgeResolvedStateByFileId.entries()].filter(([fileId]) => !isVirtualFileId(fileId)),
    );
    persistAnalysisBridgeSettings(state.manifest.versionDir, state.analysisBridgeSettingsByFileId);
  }

  function resetWorkspaceSelectionState(): void {
    const folderKey = toWorkspaceFolderSelectionKey(
      state.virtualWorkspace.selectedFolderPath || state.virtualWorkspace.rootPath,
    );
    state.workspaceClipboard = null;
    state.workspaceSelectedEntryKeys = new Set([folderKey]);
    state.workspaceSelectionAnchorKey = folderKey;
  }

  function suggestNextWorkspaceName(): string {
    const existingNames = new Set(
      listVirtualWorkspaceSummaries(state.virtualWorkspace)
        .map((summary) => normalizeWorkspaceNameCandidate(summary.name).toLowerCase())
        .filter((name) => !!name),
    );
    for (let index = 1; index <= 9999; index += 1) {
      const candidate = deps.text(state, "workspace.switcher.defaultName", { index });
      if (!existingNames.has(candidate.trim().toLowerCase())) {
        return candidate;
      }
    }
    return deps.text(state, "workspace.switcher.defaultName", { index: Date.now() });
  }

  function normalizeWorkspaceNameCandidate(value: string): string {
    return String(value || "").trim().replace(/\s+/g, " ");
  }

  function validateWorkspaceName(value: string, excludeWorkspaceId?: string): string | null {
    const normalized = normalizeWorkspaceNameCandidate(value);
    if (!normalized) {
      return deps.text(state, "layout.workspaceDialog.validation.required");
    }
    const lower = normalized.toLowerCase();
    const conflict = listVirtualWorkspaceSummaries(state.virtualWorkspace)
      .some((summary) => summary.workspaceId !== excludeWorkspaceId && normalizeWorkspaceNameCandidate(summary.name).toLowerCase() === lower);
    return conflict ? deps.text(state, "workspace.switcher.validation.duplicate") : null;
  }

  // Set when the ZIP picker was opened for a new workspace (not the open one).
  let zipIntoNewWorkspace = false;

  // intoNewWorkspace: the picked ZIP fills a new workspace named after it (see the input's change).
  function openZipPicker(intoNewWorkspace: boolean): void {
    zipIntoNewWorkspace = intoNewWorkspace;
    state.layout.filesZipInputEl.value = "";
    state.layout.filesZipInputEl.click();
  }

  // Explorer "More" menu: actions too rare for their own icon (VS Code keeps these in "...").
  function showWorkspaceMoreMenu(anchorEl: HTMLElement): void {
    const rect = anchorEl.getBoundingClientRect();
    selection.hideContextMenu();
    showContextMenu<"load-zip" | "export-zip">({
      menuEl: state.layout.workspaceContextMenuEl,
      actions: [
        { id: "load-zip", label: deps.text(state, "layout.workspaceAction.loadZip.title"), enabled: true, icon: Upload as IconNode },
        { id: "export-zip", label: deps.text(state, "layout.workspaceAction.exportZip.title"), enabled: true, icon: Download as IconNode },
      ],
      point: { x: rect.right, y: rect.bottom + 4 },
      onAction: (actionId) => {
        if (actionId === "load-zip") {
          openZipPicker(false);
          return;
        }
        transfer.exportWorkspaceZip();
      },
    });
  }

  // "5 minutes ago", "yesterday": how long since a workspace last changed.
  function formatWorkspaceAge(updatedAt: string): string {
    const then = Date.parse(updatedAt);
    if (!Number.isFinite(then)) return "";
    const seconds = Math.round((then - Date.now()) / 1000);
    const abs = Math.abs(seconds);
    const [value, unit]: [number, Intl.RelativeTimeFormatUnit] = abs < 60 ? [0, "second"]
      : abs < 3600 ? [Math.round(seconds / 60), "minute"]
        : abs < 86_400 ? [Math.round(seconds / 3600), "hour"]
          : abs < 2_592_000 ? [Math.round(seconds / 86_400), "day"]
            : abs < 31_536_000 ? [Math.round(seconds / 2_592_000), "month"]
              : [Math.round(seconds / 31_536_000), "year"];
    return new Intl.RelativeTimeFormat(state.locale, { numeric: "auto" }).format(value, unit);
  }

  // Opened from the workspace button on the Assets row: the workspaces (the
  // open one checked, each with its file count and age, a box to search them),
  // then new (empty, with a starter shader, from a ZIP), duplicate, rename, delete.
  function showWorkspaceSwitcherMenu(anchorEl: HTMLElement): void {
    const rect = anchorEl.getBoundingClientRect();
    const summaries = listVirtualWorkspaceSummaries(state.virtualWorkspace);
    const activeWorkspaceId = state.virtualWorkspace.activeWorkspaceId;
    selection.hideContextMenu();
    showContextMenu<WorkspaceSwitcherMenuActionId>({
      menuEl: state.layout.workspaceContextMenuEl,
      search: {
        group: "workspaces",
        placeholder: deps.text(state, "layout.workspaceSwitcher.search"),
        emptyLabel: deps.text(state, "layout.workspaceSwitcher.noMatch"),
      },
      actions: [
        ...summaries.map((summary) => {
          const isActive = summary.workspaceId === activeWorkspaceId;
          const count = isActive ? state.virtualWorkspace.filesById.size : summary.fileCount;
          return {
            id: `switch:${summary.workspaceId}` as const,
            label: summary.name,
            detail: deps.text(state, count === 1 ? "workspace.switcher.detail.one" : "workspace.switcher.detail.other", {
              count,
              time: formatWorkspaceAge(summary.updatedAt),
            }),
            enabled: true,
            group: "workspaces",
            ...(isActive ? { icon: Check as IconNode } : {}),
          };
        }),
        {
          id: "new-workspace",
          label: deps.text(state, "layout.workspaceSwitcher.create.title"),
          enabled: true,
          group: "manage",
          icon: Plus as IconNode,
          submenu: [
            { id: "new-empty-workspace", label: deps.text(state, "layout.workspaceSwitcher.create.empty"), enabled: true, icon: FolderPlus as IconNode },
            { id: "new-starter-workspace", label: deps.text(state, "layout.workspaceSwitcher.create.starter"), enabled: true, icon: FileCode as IconNode },
            { id: "new-zip-workspace", label: deps.text(state, "layout.workspaceSwitcher.create.zip"), enabled: true, icon: Upload as IconNode },
          ],
        },
        {
          id: "duplicate-workspace",
          label: deps.text(state, "layout.workspaceSwitcher.duplicate.title"),
          enabled: true,
          group: "manage",
          icon: CopyPlus as IconNode,
        },
        {
          id: "rename-workspace",
          label: deps.text(state, "layout.workspaceSwitcher.rename.title"),
          enabled: true,
          group: "manage",
          icon: PencilLine as IconNode,
        },
        {
          id: "delete-workspace",
          label: deps.text(state, "layout.workspaceSwitcher.delete.title"),
          enabled: summaries.length > 1,
          danger: true,
          group: "danger",
          icon: Trash2 as IconNode,
        },
      ],
      point: { x: rect.left, y: rect.bottom + 2 },
      onAction: (actionId) => {
        if (actionId === "new-zip-workspace") {
          openZipPicker(true);
          return;
        }
        const task = actionId === "new-empty-workspace" ? createWorkspaceFromSwitcher(null)
          : actionId === "new-starter-workspace" ? createWorkspaceFromSwitcher(STARTER_TEMPLATE_ID)
            : actionId === "duplicate-workspace" ? duplicateActiveWorkspace()
              : actionId === "rename-workspace" ? Promise.resolve(mutations.renameWorkspaceInline())
                : actionId === "delete-workspace" ? deleteWorkspaceFromSwitcher()
                  : actionId.startsWith("switch:") ? switchWorkspaceById(actionId.slice("switch:".length))
                    : Promise.resolve();
        // The dialog or the re-render took focus with it: give it back to the button.
        void task.finally(() => {
          if (document.activeElement && document.activeElement !== document.body) return;
          state.layout.filesListEl.querySelector<HTMLElement>("[data-workspace-switcher]")?.focus({ preventScroll: true });
        });
      },
    });
  }

  function focusWorkspaceEntry(key: VirtualWorkspaceEntryKey): void {
    const row = state.layout.filesListEl.querySelector<HTMLElement>(`[data-entry-key="${CSS.escape(key)}"]`);
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: "nearest" });
  }

  function resolveWorkspaceClipboardFileSource(): VirtualWorkspaceFile | null {
    const clipboard = state.workspaceClipboard;
    if (!clipboard || clipboard.kind !== "file") return null;
    if (clipboard.fileId) {
      return getVirtualFileById(state.virtualWorkspace, clipboard.fileId);
    }
    return getVirtualFileByPath(state.virtualWorkspace, clipboard.path);
  }

  // Menu actions on a file that open it somewhere; the rest change the workspace.
  async function runWorkspaceContextAction(
    actionId: WorkspaceContextActionId,
    target: VirtualWorkspaceContextTarget,
  ): Promise<void> {
    if (target.kind === "file" && actionId === "open-file") {
      await deps.openFile(state, target.fileId);
      return;
    }
    if (target.kind === "file" && actionId === "show-in-graph") {
      deps.showFileInGraph(target.fileId);
      return;
    }
    await mutations.runWorkspaceContextAction(actionId, target);
  }

  let mutations!: ReturnType<typeof createWorkspaceRuntimeMutationsController>;
  let transfer!: ReturnType<typeof createWorkspaceRuntimeTransferController>;
  const selection = createWorkspaceRuntimeSelectionContextController(state, {
    text: deps.text,
    openFile: deps.openFile,
    renderFilesList: deps.renderFilesList,
    isEditWorkspacePageActive: () => deps.isEditWorkspacePageActive(),
    onRunWorkspaceContextAction: (actionId, target) => runWorkspaceContextAction(actionId, target),
    onRunViewerContextAction: (actionId, fileId) => transfer.runViewerContextAction(actionId, fileId),
    onDropWorkspaceEntries: (entries, targetFolderPath, mode) => mutations.dropWorkspaceEntries(entries, targetFolderPath, mode),
    onImportDroppedFiles: (items, targetFolderPath) => transfer.importDroppedFiles(items, targetFolderPath).catch((error) => {
      console.warn("[shader-ide] dropped files import failed", error);
      const message = error instanceof Error ? error.message : String(error);
      deps.setStatus(state, deps.text(state, "status.workspace.import.failed", { message }));
    }),
    onInlineEditCommit: (name, refocus) => mutations.commitInlineEdit(name, refocus),
    onInlineEditCancel: (refocus) => mutations.cancelInlineEdit(refocus),
    onOpenWorkspaceMenu: (anchorEl) => showWorkspaceSwitcherMenu(anchorEl),
    validateWorkspaceName: (name) => validateWorkspaceName(name, state.virtualWorkspace.activeWorkspaceId),
    onNewStarterShader: () => mutations.createWorkspaceFileAt(state.virtualWorkspace.rootPath, STARTER_TEMPLATE_ID),
    onImportZip: () => openZipPicker(false),
    persistVirtualWorkspaceState: () => persistVirtualWorkspaceState(state.virtualWorkspace),
  });
  const sync = createWorkspaceRuntimeSyncController(state, {
    openFile: deps.openFile,
    refreshWorkspaceIncludeGraph: () => deps.refreshWorkspaceIncludeGraph(state),
    renderTabStrip: deps.renderTabStrip,
    renderFilesList: deps.renderFilesList,
    syncActiveFileQueryParam: deps.syncActiveFileQueryParam,
    persistSessionSnapshot: (pageId, options) => deps.persistSessionSnapshot(pageId, options),
    activateQuickStartTab: deps.activateQuickStartTab,
    hideContextMenu: () => selection.hideContextMenu(),
    setStatus: (text) => deps.setStatus(state, text),
  });
  transfer = createWorkspaceRuntimeTransferController(state, {
    text: deps.text,
    dialogApi: deps.dialogApi,
    setStatus: deps.setStatus,
    openFile: deps.openFile,
    loadFilePayload: deps.loadFilePayload,
    triggerFileDownload: deps.triggerFileDownload,
    activateWorkspacePageForEditing: deps.activateWorkspacePageForEditing,
    showFileInGraph: deps.showFileInGraph,
    finalizeWorkspaceMutation: (options) => sync.finalizeWorkspaceMutation(options),
  });
  mutations = createWorkspaceRuntimeMutationsController(state, {
    text: deps.text,
    dialogApi: deps.dialogApi,
    setStatus: deps.setStatus,
    hideContextMenu: () => selection.hideContextMenu(),
    getTargetFolderPath,
    setAllWorkspaceFoldersCollapsed,
    renderFilesList: deps.renderFilesList,
    finalizeWorkspaceMutation: (options) => sync.finalizeWorkspaceMutation(options),
    resolveWorkspaceClipboardFileSource,
    focusWorkspaceEntry,
    resolveSelectedTargets: () => selection.resolveWorkspaceSelectionTargets(),
  });

  // A save that does not reach browser storage shows a lasting notice
  // with ZIP export; the next save that does clears it.
  const saveFailedNotice: ActivityNotice = {
    key: "activity.workspace.saveFailed",
    actionKey: "activity.action.exportZip",
    error: true,
    action: () => transfer.exportWorkspaceZip(),
  };
  let saveFailedShown = false;
  onVirtualWorkspaceSaveResult((saved) => {
    if (!saved && !saveFailedShown) {
      saveFailedShown = true;
      setActivityNotice(saveFailedNotice);
    } else if (saved && saveFailedShown) {
      saveFailedShown = false;
      clearActivityNotice(saveFailedNotice);
    }
  });

  // Saved data that could not be read was copied to a backup instead of
  // being overwritten; say so once, and let the user download that backup.
  if (countVirtualWorkspaceBackupsFromLoad(state.virtualWorkspace) > 0) {
    setActivityNotice({
      key: "activity.workspace.backedUp",
      actionKey: "activity.action.downloadBackup",
      error: true,
      action: () => void downloadWorkspaceBackups(),
    });
  }

  // Another tab saved, or this tab's save was refused because another tab
  // saved first. Read the store again, merge, refresh what changed, and save
  // the merged result. Runs one at a time; a change during a run runs again.
  let storeSyncRunning = false;
  let storeSyncAgain = false;
  onVirtualWorkspaceStoreChanged(state.virtualWorkspace, () => void syncFromOtherTabs());

  async function syncFromOtherTabs(): Promise<void> {
    if (storeSyncRunning) {
      storeSyncAgain = true;
      return;
    }
    storeSyncRunning = true;
    try {
      do {
        storeSyncAgain = false;
        commitPendingWorkspaceEdits(state);
        const previousVirtualFileIds = listVirtualWorkspaceFiles(state.virtualWorkspace).map((file) => file.fileId);
        const result = await syncVirtualWorkspaceFromStore(state.virtualWorkspace);
        if (result.activeReplaced) {
          resetWorkspaceSelectionState();
          clearVirtualWorkspaceBridgeState();
        }
        if (result.activeReplaced || result.changedFileIds.length > 0) {
          // An open file whose text changed gets only the changed part
          // replaced, so its tab, cursor and undo history stay. Files gone
          // from the workspace close; new ones appear in the list.
          const goneFileIds: string[] = [];
          for (const fileId of result.activeReplaced ? [] : result.changedFileIds) {
            const file = getVirtualFileById(state.virtualWorkspace, fileId);
            if (!file) {
              goneFileIds.push(fileId);
              continue;
            }
            state.filePayloadPromises.delete(fileId);
            state.documentState.filePayloadCache.delete(fileId);
            state.fileViewByFileId.delete(fileId);
            const model = getLiveModelForFile(state, fileId);
            if (model) replaceChangedModelText(state, model, file.source);
          }
          await deps.refreshWorkspaceIncludeGraph(state);
          await sync.syncVirtualWorkspaceRuntime({
            removedFileIds: result.activeReplaced ? previousVirtualFileIds : goneFileIds,
            preferredOpenFileId: result.activeReplaced ? state.virtualWorkspace.lastOpenFileId : null,
            suppressGeneratedFallback: true,
            ignoreOpenFileFailure: true,
          });
        } else {
          deps.renderFilesList(state.documentState.currentFileId);
        }
        for (const copy of result.conflictCopies) {
          const notice: ActivityNotice = {
            key: "activity.workspace.conflictCopy",
            params: copy,
            actionKey: "activity.action.dismiss",
            action: () => clearActivityNotice(notice),
          };
          setActivityNotice(notice);
        }
        persistVirtualWorkspaceState(state.virtualWorkspace);
      } while (storeSyncAgain);
    } finally {
      storeSyncRunning = false;
    }
  }

  async function downloadWorkspaceBackups(): Promise<void> {
    const backups = await listVirtualWorkspaceBackups(state.virtualWorkspace);
    const blob = new Blob([JSON.stringify(backups, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${state.manifest.versionDir}-workspace-backup.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  async function switchWorkspaceById(workspaceId: string): Promise<void> {
    const nextWorkspaceId = String(workspaceId || "").trim();
    if (!nextWorkspaceId || nextWorkspaceId === state.virtualWorkspace.activeWorkspaceId) return;

    commitPendingWorkspaceEdits(state);
    setVirtualWorkspaceLastOpenFileId(
      state.virtualWorkspace,
      state.documentState.currentFileId && isVirtualFileId(state.documentState.currentFileId)
        ? state.documentState.currentFileId
        : null,
    );
    const previousVirtualFileIds = listVirtualWorkspaceFiles(state.virtualWorkspace).map((file) => file.fileId);
    const summary = switchVirtualWorkspace(state.virtualWorkspace, nextWorkspaceId);
    if (!summary) return;

    resetWorkspaceSelectionState();
    clearVirtualWorkspaceBridgeState();
    deps.clearEditWorkspaceRestoreState();
    persistVirtualWorkspaceState(state.virtualWorkspace);
    await deps.refreshWorkspaceIncludeGraph(state);
    await sync.syncVirtualWorkspaceRuntime({
      removedFileIds: previousVirtualFileIds,
      preferredOpenFileId: state.virtualWorkspace.lastOpenFileId,
      suppressGeneratedFallback: true,
      ignoreOpenFileFailure: true,
    });
    selection.updateWorkspaceSelectionBadge();
    deps.setStatus(state, deps.text(state, "status.workspace.switch.done", { name: summary.name }));
  }

  // Leaves the open workspace for a new one made by `make` (empty or a copy),
  // closing the old workspace's tabs.
  async function enterNewWorkspace(make: () => VirtualWorkspaceSummary): Promise<VirtualWorkspaceSummary> {
    commitPendingWorkspaceEdits(state);
    setVirtualWorkspaceLastOpenFileId(
      state.virtualWorkspace,
      state.documentState.currentFileId && isVirtualFileId(state.documentState.currentFileId)
        ? state.documentState.currentFileId
        : null,
    );
    const previousVirtualFileIds = listVirtualWorkspaceFiles(state.virtualWorkspace).map((file) => file.fileId);
    const summary = make();
    resetWorkspaceSelectionState();
    clearVirtualWorkspaceBridgeState();
    deps.clearEditWorkspaceRestoreState();
    persistVirtualWorkspaceState(state.virtualWorkspace);
    await deps.refreshWorkspaceIncludeGraph(state);
    await sync.syncVirtualWorkspaceRuntime({
      removedFileIds: previousVirtualFileIds,
      preferredOpenFileId: state.virtualWorkspace.lastOpenFileId,
      suppressGeneratedFallback: true,
      ignoreOpenFileFailure: true,
    });
    selection.updateWorkspaceSelectionBadge();
    return summary;
  }

  // A new workspace, empty or with one starter shader that opens.
  async function createWorkspaceFromSwitcher(starterTemplateId: WorkspaceFileTemplateId | null): Promise<void> {
    commitPendingWorkspaceEdits(state);
    const name = await promptWorkspaceTextInput({
      title: deps.text(state, "workspace.switcher.prompt.title"),
      description: deps.text(state, "workspace.switcher.prompt.description"),
      defaultValue: suggestNextWorkspaceName(),
      submitLabel: deps.text(state, "layout.workspaceDialog.action.create"),
      cancelLabel: deps.text(state, "layout.workspaceDialog.action.cancel"),
      dialog: deps.dialogApi,
      validate: (value) => validateWorkspaceName(value),
    });
    if (name === null) return;
    const summary = await enterNewWorkspace(() => createNamedVirtualWorkspace(state.virtualWorkspace, name));
    const doneText = deps.text(state, "status.workspace.createWorkspace.done", { name: summary.name });
    if (!starterTemplateId) {
      deps.setStatus(state, doneText);
      return;
    }
    const template = listWorkspaceFileTemplates().find((entry) => entry.id === starterTemplateId);
    const fileName = template?.defaultFileName || "NewUnlit.shader";
    const created = createVirtualFileGroup(
      state.virtualWorkspace,
      state.virtualWorkspace.rootPath,
      fileName,
      (mainName) => buildWorkspaceTemplateFiles(mainName, starterTemplateId),
    );
    if (!created.ok) {
      deps.setStatus(state, doneText);
      return;
    }
    const main = created.files[0]!;
    const key = toWorkspaceFileSelectionKey(main.fileId);
    state.workspaceSelectedEntryKeys = new Set([key]);
    state.workspaceSelectionAnchorKey = key;
    await sync.finalizeWorkspaceMutation({
      syncOptions: { preferredOpenFileId: main.fileId },
      statusText: doneText,
    });
  }

  // The open workspace's copy, named "<name> copy", opened on the same file.
  async function duplicateActiveWorkspace(): Promise<void> {
    const openFileId = state.documentState.currentFileId;
    const name = uniqueWorkspaceName(
      state.virtualWorkspace,
      deps.text(state, "workspace.switcher.duplicateName", { name: state.virtualWorkspace.activeWorkspaceName }),
    );
    const summary = await enterNewWorkspace(() => duplicateVirtualWorkspace(state.virtualWorkspace, name));
    if (openFileId && state.documentState.filesById.has(openFileId) && state.documentState.currentFileId !== openFileId) {
      await deps.openFile(state, openFileId);
    }
    deps.setStatus(state, deps.text(state, "status.workspace.duplicateWorkspace.done", { name: summary.name }));
  }

  // "New workspace from ZIP": named after the file, then the usual ZIP import into it.
  async function importZipIntoNewWorkspace(file: File): Promise<void> {
    const baseName = file.name.replace(/\.zip$/i, "") || suggestNextWorkspaceName();
    const name = uniqueWorkspaceName(state.virtualWorkspace, baseName);
    await enterNewWorkspace(() => createNamedVirtualWorkspace(state.virtualWorkspace, name));
    await transfer.importWorkspaceZip(file);
  }

  async function deleteWorkspaceFromSwitcher(): Promise<void> {
    commitPendingWorkspaceEdits(state);
    const activeWorkspaceId = state.virtualWorkspace.activeWorkspaceId;
    const activeWorkspaceSummary = listVirtualWorkspaceSummaries(state.virtualWorkspace)
      .find((summary) => summary.workspaceId === activeWorkspaceId);
    if (!activeWorkspaceSummary) return;

    const confirmed = await confirmWorkspaceDanger({
      title: deps.text(state, "workspace.switcher.delete.prompt.title"),
      description: deps.text(state, "workspace.switcher.delete.prompt.description", {
        name: activeWorkspaceSummary.name,
      }),
      submitLabel: deps.text(state, "context.workspace.delete"),
      dialog: deps.dialogApi,
      texts: {
        actionCancel: deps.text(state, "layout.workspaceDialog.action.cancel"),
      },
    });
    if (!confirmed) return;

    const removedVirtualFileIds = listVirtualWorkspaceFiles(state.virtualWorkspace).map((file) => file.fileId);
    const removed = deleteVirtualWorkspace(state.virtualWorkspace, activeWorkspaceId);
    if (!removed.ok) {
      deps.setStatus(state, deps.text(state, "status.workspace.deleteWorkspace.failed", { reason: removed.reason }));
      return;
    }

    const switchedWorkspace = !!removed.nextWorkspaceId;
    if (switchedWorkspace) {
      resetWorkspaceSelectionState();
      deps.clearEditWorkspaceRestoreState();
    }
    clearVirtualWorkspaceBridgeState();
    persistVirtualWorkspaceState(state.virtualWorkspace);
    await deps.refreshWorkspaceIncludeGraph(state);
    if (switchedWorkspace) {
      await sync.syncVirtualWorkspaceRuntime({
        removedFileIds: removedVirtualFileIds,
        preferredOpenFileId: state.virtualWorkspace.lastOpenFileId,
        suppressGeneratedFallback: true,
        ignoreOpenFileFailure: true,
      });
    }
    selection.updateWorkspaceSelectionBadge();
    deps.renderFilesList(state.documentState.currentFileId);
    deps.setStatus(
      state,
      deps.text(state, "status.workspace.deleteWorkspace.done", { name: removed.removedWorkspace.name }),
    );
  }

  // Tree files dropped on the editor or the tab strip open, each in a tab, the
  // last one in front (VS Code).
  async function openDroppedTreeFiles(fileIds: readonly string[]): Promise<void> {
    for (const fileId of fileIds) {
      if (!state.documentState.filesById.has(fileId)) continue;
      // eslint-disable-next-line no-await-in-loop
      await deps.openFile(state, fileId);
    }
  }

  function registerFileDropTargets(): void {
    const targets = [state.layout.editorEl, state.layout.tabStripEl];
    const clear = (): void => {
      for (const targetEl of targets) targetEl.classList.remove("is-file-drop-target");
    };
    for (const targetEl of targets) {
      // Capture: ahead of Monaco's own drop of the dragged text.
      targetEl.addEventListener("dragover", (event) => {
        if (!isTreeFilesDrag(event)) return;
        event.preventDefault();
        event.stopPropagation();
        if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
        targetEl.classList.add("is-file-drop-target");
      }, true);
      targetEl.addEventListener("dragleave", (event) => {
        if (event.relatedTarget instanceof Node && targetEl.contains(event.relatedTarget)) return;
        targetEl.classList.remove("is-file-drop-target");
      }, true);
      targetEl.addEventListener("drop", (event) => {
        if (!isTreeFilesDrag(event)) return;
        event.preventDefault();
        event.stopPropagation();
        clear();
        void openDroppedTreeFiles(readTreeFilesDrag(event));
      }, true);
    }
    document.addEventListener("dragend", clear);
    // An outside file dropped where nothing takes it must not open in place of
    // the IDE: the drop is refused instead.
    window.addEventListener("dragover", (event) => {
      if (event.defaultPrevented || !isExternalFileDrag(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "none";
    });
    window.addEventListener("drop", (event) => {
      if (isExternalFileDrag(event)) event.preventDefault();
    });
  }

  function registerUiBindings(): void {
    traceRuntime("workspace", "register-ui-bindings");
    registerFileDropTargets();
    state.layout.filesCreateFolderEl.addEventListener("click", () => {
      mutations.createWorkspaceFolderAt(state.virtualWorkspace.selectedFolderPath || state.virtualWorkspace.rootPath);
    });

    state.layout.filesCreateFileEl.addEventListener("click", () => {
      mutations.createWorkspaceFileAt(state.virtualWorkspace.selectedFolderPath || state.virtualWorkspace.rootPath);
    });

    state.layout.filesCollapseAllEl.addEventListener("click", () => {
      selection.hideContextMenu();
      void mutations.runWorkspaceContextAction("collapse-all", {
        kind: "empty",
        folderPath: state.virtualWorkspace.rootPath,
      });
    });

    state.layout.filesMoreEl.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      showWorkspaceMoreMenu(event.currentTarget as HTMLElement);
    });

    state.layout.filesZipInputEl.addEventListener("change", () => {
      const file = state.layout.filesZipInputEl.files?.[0];
      state.layout.filesZipInputEl.value = "";
      const intoNewWorkspace = zipIntoNewWorkspace;
      zipIntoNewWorkspace = false;
      if (!file) return;
      const task = intoNewWorkspace ? importZipIntoNewWorkspace(file) : transfer.importWorkspaceZip(file);
      void task.catch((error) => {
        console.warn("[shader-ide] workspace zip import failed", error);
        const message = error instanceof Error ? error.message : String(error);
        deps.setStatus(state, deps.text(state, "status.workspace.import.failed", { message }));
      });
    });

    state.layout.filesListEl.addEventListener("click", () => {
      selection.hideContextMenu();
    });

    state.layout.filesPanelEl.addEventListener("keydown", (event) => {
      if (!deps.isEditWorkspacePageActive()) return;
      if (!state.layout.filesListEl.classList.contains("shader-ide-list--workspace-tree")) return;
      const targetEl = event.target as HTMLElement | null;
      const isTextInput = !!targetEl
        && (targetEl.tagName === "INPUT" || targetEl.tagName === "TEXTAREA" || targetEl.isContentEditable);
      if (isTextInput) return;

      const lower = event.key.toLowerCase();
      const hasPrimaryModifier = event.ctrlKey || event.metaKey;
      const isRename = !hasPrimaryModifier && !event.altKey && !event.shiftKey && event.key === "F2";
      const isDelete = !hasPrimaryModifier && !event.altKey && !event.shiftKey
        && (event.key === "Delete" || event.key === "Backspace");
      const isCopy = hasPrimaryModifier && !event.altKey && !event.shiftKey && lower === "c";
      const isCut = hasPrimaryModifier && !event.altKey && !event.shiftKey && lower === "x";
      const isPaste = hasPrimaryModifier && !event.altKey && !event.shiftKey && lower === "v";
      const isDuplicate = hasPrimaryModifier && !event.altKey && !event.shiftKey && lower === "d";
      const isCopyRelativePath = hasPrimaryModifier && !event.altKey && event.shiftKey && lower === "c";
      // Undo of the explorer's own moves, renames and deletes (the editor keeps its Ctrl+Z).
      if (hasPrimaryModifier && !event.altKey && !event.shiftKey && lower === "z") {
        event.preventDefault();
        event.stopPropagation();
        selection.hideContextMenu();
        void mutations.undoWorkspaceChange();
        return;
      }
      if (
        !isRename
        && !isDelete
        && !isCopy
        && !isCut
        && !isPaste
        && !isDuplicate
        && !isCopyRelativePath
      ) return;

      const selectedTarget = selection.resolvePrimaryWorkspaceSelectionTarget();
      const fallbackEmptyTarget: VirtualWorkspaceContextTarget = {
        kind: "empty",
        folderPath: state.virtualWorkspace.selectedFolderPath || state.virtualWorkspace.rootPath,
      };
      const actionTarget = selectedTarget || fallbackEmptyTarget;
      let actionId: WorkspaceContextActionId | null = null;
      if (isRename) actionId = "rename";
      if (isDelete) actionId = "delete";
      if (isCopy) actionId = "copy";
      if (isCut) actionId = "cut";
      if (isPaste) actionId = "paste";
      if (isDuplicate) actionId = "duplicate";
      if (isCopyRelativePath) actionId = "copy-relative-path";
      if (!actionId) return;
      if (actionTarget.kind === "empty" && actionId !== "paste") return;

      event.preventDefault();
      event.stopPropagation();
      selection.hideContextMenu();
      void mutations.runWorkspaceContextAction(actionId, actionTarget);
    });

    document.addEventListener("click", (event) => {
      const target = event.target as Node | null;
      if (!state.layout.workspaceContextMenuEl.hidden) {
        if (target && state.layout.workspaceContextMenuEl.contains(target)) return;
        selection.hideContextMenu();
      }
    });

    window.addEventListener("resize", () => {
      selection.hideContextMenu();
    });
    window.addEventListener("scroll", () => {
      selection.hideContextMenu();
    }, true);
  }

  async function resetWorkspaceData(): Promise<void> {
    const virtualFiles = listVirtualWorkspaceFiles(state.virtualWorkspace);
    const hasWorkspaceState = virtualFiles.length > 0
      || state.workspaceClipboard !== null
      || state.workspaceSelectedEntryKeys.size > 1
      || state.workbenchState.openTabFileIds.some((fileId) => isVirtualFileId(fileId))
      || (state.documentState.currentFileId ? isVirtualFileId(state.documentState.currentFileId) : false)
      || state.navBack.some((entry) => isVirtualFileId(entry.fileId))
      || state.navForward.some((entry) => isVirtualFileId(entry.fileId))
      || !!(state.currentNav && isVirtualFileId(state.currentNav.fileId))
      || [...state.analysisBridgeSettingsByFileId.keys()].some((fileId) => isVirtualFileId(fileId));
    if (!hasWorkspaceState) {
      deps.setStatus(state, deps.text(state, "status.workspace.reset.skipped"));
      return;
    }
    const confirmed = await confirmWorkspaceDanger({
      title: deps.text(state, "layout.highlightSettings.workspaceReset.title"),
      description: deps.text(state, "prompt.workspace.reset.confirm"),
      submitLabel: deps.text(state, "layout.highlightSettings.workspaceReset.button"),
      dialog: deps.dialogApi,
      texts: {
        actionCancel: deps.text(state, "layout.workspaceDialog.action.cancel"),
      },
    });
    if (!confirmed) {
      deps.setStatus(state, deps.text(state, "status.workspace.reset.canceled"));
      return;
    }

    const removedVirtualFileIds = virtualFiles.map((file) => file.fileId);
    const remainingBridgeSettings = new Map(
      [...state.analysisBridgeSettingsByFileId.entries()].filter(([fileId]) => !isVirtualFileId(fileId)),
    );
    const remainingResolvedBridgeState = new Map(
      [...state.analysisBridgeResolvedStateByFileId.entries()].filter(([fileId]) => !isVirtualFileId(fileId)),
    );

    resetVirtualWorkspaceState(state.virtualWorkspace);
    resetWorkspaceSelectionState();
    state.analysisBridgeSettingsByFileId = remainingBridgeSettings;
    state.analysisBridgeResolvedStateByFileId = remainingResolvedBridgeState;
    persistAnalysisBridgeSettings(state.manifest.versionDir, state.analysisBridgeSettingsByFileId);
    persistVirtualWorkspaceState(state.virtualWorkspace);

    safeSessionStorageRemove(toWorkbenchSessionStorageKey(state.manifest.versionDir, "code"));
    safeSessionStorageRemove(toWorkbenchSessionStorageKey(state.manifest.versionDir, "edit"));
    deps.clearEditWorkspaceRestoreState();

    await deps.refreshWorkspaceIncludeGraph(state);
    await sync.syncVirtualWorkspaceRuntime({
      removedFileIds: removedVirtualFileIds,
      ignoreOpenFileFailure: true,
      suppressGeneratedFallback: true,
    });
    selection.updateWorkspaceSelectionBadge();
    deps.setStatus(state, deps.text(state, "status.workspace.reset.completed"));
    traceRuntime("workspace", "reset-data-complete", {
      removedVirtualFileCount: removedVirtualFileIds.length,
    });
  }

  return {
    registerUiBindings,
    hideContextMenu: () => selection.hideContextMenu(),
    isCurrentFileLocalizableVirtual: () => selection.isCurrentFileLocalizableVirtual(),
    isEditorEditableContext: () => selection.isEditorEditableContext(),
    updateWorkspaceSelectionBadge: () => selection.updateWorkspaceSelectionBadge(),
    renderWorkspaceFilesPanel: (activeFileId) => selection.renderWorkspaceFilesPanel(activeFileId),
    registerVirtualWorkspaceFiles: () => sync.registerVirtualWorkspaceFiles(),
    resolveSharedWorkspaceFileId: (pathOrId) => transfer.resolveSharedWorkspaceFileId(pathOrId),
    buildWorkspaceShareSnapshot: () => transfer.buildWorkspaceShareSnapshot(),
    applyWorkspaceSharePayload: (payload) => transfer.applyWorkspaceSharePayload(payload),
    syncVirtualWorkspaceRuntime: (options) => sync.syncVirtualWorkspaceRuntime(options),
    resetWorkspaceData,
    importWorkspaceZip: (file) => transfer.importWorkspaceZip(file),
    exportWorkspaceZip: () => transfer.exportWorkspaceZip(),
    showViewerFileContextMenu: (fileId, point, options) => selection.showViewerFileContextMenu(fileId, point, options),
    runViewerContextAction: (actionId, fileId) => transfer.runViewerContextAction(actionId, fileId),
  };
}
