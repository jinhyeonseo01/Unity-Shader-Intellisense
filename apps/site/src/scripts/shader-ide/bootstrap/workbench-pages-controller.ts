import type { RuntimeState } from "./runtime-state-types";
import type {
  WorkspaceRuntimeController,
} from "./workspace-runtime-controller";
import {
  createWorkbenchPagesActionsController,
  type WorkbenchPagesActionsController,
} from "./workbench-pages-actions";
import {
  createWorkbenchPagesSessionController,
  type WorkbenchPagesSessionController,
} from "./workbench-pages-session";
import {
  createWorkbenchPagesSurfaceController,
  type WorkbenchPagesSurfaceController,
} from "./workbench-pages-surface";
import type { NavigateToEntryFn, OpenFileFn, TextFn } from "./controller-types";

export type WorkbenchPagesControllerDeps = {
  text: TextFn;
  setStatus: (state: RuntimeState, text: string) => void;
  openFile: OpenFileFn;
  navigateToEntry: NavigateToEntryFn;
  applyEditorModeState: (state: RuntimeState, announce?: boolean) => void;
  applyAllKnownDiagnostics: (state: RuntimeState) => void;
  triggerFileDownload: (fileName: string, content: string, mimeType?: string) => void;
  syncHighlightUi: () => void;
  refreshHighlightInactiveRanges: () => Promise<void>;
  updateNavigationButtons: () => void;
  workspace: WorkspaceRuntimeController;
};

export type WorkbenchPagesController =
  & WorkbenchPagesSessionController
  & WorkbenchPagesSurfaceController
  & WorkbenchPagesActionsController;

export function createWorkbenchPagesController(
  state: RuntimeState,
  deps: WorkbenchPagesControllerDeps,
): WorkbenchPagesController {
  const session = createWorkbenchPagesSessionController(state);
  let actions!: WorkbenchPagesActionsController;
  const surface = createWorkbenchPagesSurfaceController(state, {
    text: deps.text,
    setStatus: deps.setStatus,
    openFile: deps.openFile,
    navigateToEntry: deps.navigateToEntry,
    applyEditorModeState: deps.applyEditorModeState,
    applyAllKnownDiagnostics: deps.applyAllKnownDiagnostics,
    workspace: deps.workspace,
    session,
    onActivateQuickStartTab: (options) => actions.activateQuickStartTab(options),
    onCloseFileTab: (fileId) => actions.closeFileTab(fileId),
    onCloseAllFileTabs: () => actions.closeAllFileTabs(),
  });
  actions = createWorkbenchPagesActionsController(state, {
    text: deps.text,
    setStatus: deps.setStatus,
    openFile: deps.openFile,
    triggerFileDownload: deps.triggerFileDownload,
    syncHighlightUi: deps.syncHighlightUi,
    refreshHighlightInactiveRanges: deps.refreshHighlightInactiveRanges,
    updateNavigationButtons: deps.updateNavigationButtons,
    applyEditorModeState: deps.applyEditorModeState,
    applyAllKnownDiagnostics: deps.applyAllKnownDiagnostics,
    workspace: deps.workspace,
    session,
    surface,
  });

  return { ...session, ...surface, ...actions };
}
