import type { RuntimeState } from "./runtime-state-types";
import {
  createWorkbenchPagesController,
  type WorkbenchPagesController,
} from "./workbench-pages-controller";
import {
  createWorkspaceRuntimeController,
  type WorkspaceRuntimeController,
} from "./workspace-runtime-controller";
import type { WorkspaceDialogApi } from "../workspace/file-prompts";
import type { LoadFilePayloadFn, NavigateToEntryFn, OpenFileFn, TextFn } from "./controller-types";

export type WorkbenchControllerDeps = {
  text: TextFn;
  dialogApi: WorkspaceDialogApi;
  setStatus: (state: RuntimeState, text: string) => void;
  openFile: OpenFileFn;
  loadFilePayload: LoadFilePayloadFn;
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

export type WorkbenchController = WorkbenchPagesController & Pick<
  WorkspaceRuntimeController,
  | "applyWorkspaceSharePayload"
  | "isCurrentFileLocalizableVirtual"
  | "isEditorEditableContext"
  | "registerVirtualWorkspaceFiles"
  | "resetWorkspaceData"
  | "resolveSharedWorkspaceFileId"
>;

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
    ...pages,
    applyWorkspaceSharePayload: workspace.applyWorkspaceSharePayload,
    isCurrentFileLocalizableVirtual: workspace.isCurrentFileLocalizableVirtual,
    isEditorEditableContext: workspace.isEditorEditableContext,
    registerVirtualWorkspaceFiles: workspace.registerVirtualWorkspaceFiles,
    resetWorkspaceData: workspace.resetWorkspaceData,
    resolveSharedWorkspaceFileId: workspace.resolveSharedWorkspaceFileId,
    registerUiBindings: () => {
      deps.registerHighlightUiBindings();
      pages.registerUiBindings();
      workspace.registerUiBindings();
    },
  };
}
