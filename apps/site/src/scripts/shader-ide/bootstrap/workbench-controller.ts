import type { RuntimeState, ViewerNavigationEntry } from "./runtime-state";
import {
  createWorkbenchPagesController,
  type WorkbenchPagesController,
} from "./workbench-pages-controller";
import {
  createWorkspaceRuntimeController,
  type WorkspaceRuntimeController,
  type WorkspaceRuntimeSyncOptions,
} from "./workspace-runtime-controller";
import type { ViewerWorkbenchPageId } from "../state/workbench-state";
import type { WorkbenchSessionSnapshotV1 } from "../state/session-storage";
import type { WorkspaceSharePayloadV1 } from "../workspace/share-link";
import type { ViewerFilePayload } from "../types";
import type { WorkspaceDialogApi } from "../workspace/file-prompts";
import type { ViewerContextActionId } from "../viewer/context-menu";

type TextFn = (
  state: RuntimeState,
  key: string,
  params?: Record<string, string | number>,
) => string;

type NavigateToEntryFn = (
  state: RuntimeState,
  entry: ViewerNavigationEntry,
  options?: { trackHistory?: boolean; clearForward?: boolean },
) => Promise<void>;

export type WorkbenchControllerDeps = {
  text: TextFn;
  dialogApi: WorkspaceDialogApi;
  setStatus: (state: RuntimeState, text: string) => void;
  openFile: (state: RuntimeState, fileId: string, focusLine?: number, focusCol?: number) => Promise<void>;
  loadFilePayload: (state: RuntimeState, fileId: string) => Promise<ViewerFilePayload>;
  navigateToEntry: NavigateToEntryFn;
  applyEditorModeState: (state: RuntimeState, announce?: boolean) => void;
  applyAllKnownDiagnostics: (state: RuntimeState) => void;
  refreshWorkspaceIncludeGraph: (state: RuntimeState) => Promise<void>;
  triggerFileDownload: (fileName: string, content: string, mimeType?: string) => void;
  registerHighlightUiBindings: () => void;
  syncHighlightUi: () => void;
  refreshHighlightInactiveRanges: () => Promise<void>;
  updateNavigationButtons: () => void;
};

export type WorkbenchController = {
  syncUi: () => void;
  registerUiBindings: () => void;
  syncActivePageRoutePath: () => void;
  syncActiveFileQueryParam: (fileId: string | null) => void;
  captureActiveEditorCursor: () => void;
  primeRecentHistoryState: () => boolean;
  persistSessionSnapshot: (
    pageId?: ViewerWorkbenchPageId,
    options?: { resume?: boolean },
  ) => void;
  clearEditWorkspaceRestoreState: () => void;
  readSessionSnapshot: (pageId: ViewerWorkbenchPageId) => WorkbenchSessionSnapshotV1<ViewerWorkbenchPageId> | null;
  restoreSessionSnapshot: (snapshot: WorkbenchSessionSnapshotV1<ViewerWorkbenchPageId>) => boolean;
  restoreRecentHistoryForCurrentPage: () => boolean;
  clearRecentHistory: () => void;
  applyWorkspaceSharePayload: (
    payload: WorkspaceSharePayloadV1,
  ) => { restored: boolean; preferredFileId: string | null; fileCount: number; workspaceName: string };
  syncVirtualWorkspaceRuntime: (options?: WorkspaceRuntimeSyncOptions) => Promise<void>;
  resetWorkspaceData: () => Promise<void>;
  activateQuickStartTab: (options?: { ensureTab?: boolean; focusEditor?: boolean }) => void;
  handleFileOpened: (fileId: string | null) => void;
  closeFileTab: (fileId: string) => Promise<void>;
  closeAllFileTabs: () => Promise<void>;
  applyWorkbenchPageState: () => void;
  syncProjectSymbolUiState: () => void;
  focusFilesSearch: () => void;
  registerVirtualWorkspaceFiles: () => void;
  isEditorEditableContext: () => boolean;
  isCurrentFileLocalizableVirtual: () => boolean;
  isEditWorkspacePageActive: () => boolean;
  resolveSharedWorkspaceFileId: (pathOrId: string) => string | null;
  runViewerContextAction: (actionId: ViewerContextActionId, fileId: string) => Promise<void>;
};

export function createWorkbenchController(
  state: RuntimeState,
  deps: WorkbenchControllerDeps,
): WorkbenchController {
  let pages!: WorkbenchPagesController;
  const workspace: WorkspaceRuntimeController = createWorkspaceRuntimeController(state, {
    text: deps.text,
    dialogApi: deps.dialogApi,
    setStatus: deps.setStatus,
    openFile: deps.openFile,
    loadFilePayload: deps.loadFilePayload,
    refreshWorkspaceIncludeGraph: deps.refreshWorkspaceIncludeGraph,
    triggerFileDownload: deps.triggerFileDownload,
    renderTabStrip: () => pages.renderTabStrip(),
    renderFilesList: (activeFileId) => pages.renderFilesList(activeFileId),
    syncActiveFileQueryParam: (fileId) => pages.syncActiveFileQueryParam(fileId),
    persistSessionSnapshot: (pageId, options) => pages.persistSessionSnapshot(pageId, options),
    clearEditWorkspaceRestoreState: () => pages.clearEditWorkspaceRestoreState(),
    activateQuickStartTab: (options) => pages.activateQuickStartTab(options),
    activateWorkspacePageForEditing: (fileId) => pages.activateWorkspacePageForEditing(fileId),
    isEditWorkspacePageActive: () => pages.isEditWorkspacePageActive(),
    showFileInGraph: (fileId) => pages.showFileInGraph(fileId),
  });
  pages = createWorkbenchPagesController(state, {
    text: deps.text,
    setStatus: deps.setStatus,
    openFile: deps.openFile,
    navigateToEntry: deps.navigateToEntry,
    applyEditorModeState: deps.applyEditorModeState,
    applyAllKnownDiagnostics: deps.applyAllKnownDiagnostics,
    triggerFileDownload: deps.triggerFileDownload,
    syncHighlightUi: deps.syncHighlightUi,
    refreshHighlightInactiveRanges: deps.refreshHighlightInactiveRanges,
    updateNavigationButtons: deps.updateNavigationButtons,
    workspace,
  });

  return {
    syncUi: () => pages.syncUi(),
    registerUiBindings: () => {
      deps.registerHighlightUiBindings();
      pages.registerUiBindings();
      workspace.registerUiBindings();
    },
    syncActivePageRoutePath: () => pages.syncActivePageRoutePath(),
    syncActiveFileQueryParam: (fileId) => pages.syncActiveFileQueryParam(fileId),
    captureActiveEditorCursor: () => pages.captureActiveEditorCursor(),
    primeRecentHistoryState: () => pages.primeRecentHistoryState(),
    persistSessionSnapshot: (pageId, options) => pages.persistSessionSnapshot(pageId, options),
    clearEditWorkspaceRestoreState: () => pages.clearEditWorkspaceRestoreState(),
    readSessionSnapshot: (pageId) => pages.readSessionSnapshot(pageId),
    restoreSessionSnapshot: (snapshot) => pages.restoreSessionSnapshot(snapshot),
    restoreRecentHistoryForCurrentPage: () => pages.restoreRecentHistoryForCurrentPage(),
    clearRecentHistory: () => pages.clearRecentHistory(),
    applyWorkspaceSharePayload: (payload) => workspace.applyWorkspaceSharePayload(payload),
    syncVirtualWorkspaceRuntime: (options) => workspace.syncVirtualWorkspaceRuntime(options),
    resetWorkspaceData: () => workspace.resetWorkspaceData(),
    activateQuickStartTab: (options) => pages.activateQuickStartTab(options),
    handleFileOpened: (fileId) => pages.handleFileOpened(fileId),
    closeFileTab: (fileId) => pages.closeFileTab(fileId),
    closeAllFileTabs: () => pages.closeAllFileTabs(),
    applyWorkbenchPageState: () => pages.applyWorkbenchPageState(),
    syncProjectSymbolUiState: () => pages.syncProjectSymbolUiState(),
    focusFilesSearch: () => pages.focusFilesSearch(),
    registerVirtualWorkspaceFiles: () => workspace.registerVirtualWorkspaceFiles(),
    isEditorEditableContext: () => workspace.isEditorEditableContext(),
    isCurrentFileLocalizableVirtual: () => workspace.isCurrentFileLocalizableVirtual(),
    isEditWorkspacePageActive: () => pages.isEditWorkspacePageActive(),
    resolveSharedWorkspaceFileId: (pathOrId) => workspace.resolveSharedWorkspaceFileId(pathOrId),
    runViewerContextAction: (actionId, fileId) => workspace.runViewerContextAction(actionId, fileId),
  };
}
