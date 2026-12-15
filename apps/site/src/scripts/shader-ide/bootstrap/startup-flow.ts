import { isEditorWorkbenchPageId } from "../state/workbench-state";
import { traceRuntime } from "../runtime-trace";
import { SHARE_WORKSPACE_QUERY_PARAM } from "../workspace/share-link";
import type { EditorDocumentController } from "./editor-document-controller";
import type { HighlightPreprocessController } from "./highlight-preprocess-controller";
import type { BootstrapRouting } from "./routing";
import type { RuntimeState } from "./runtime-state";
import type { WorkbenchController } from "./workbench-controller";

type TextFn = (
  key: string,
  params?: Record<string, string | number>,
) => string;

export type BootstrapStartupFlowDeps = {
  routing: BootstrapRouting;
  text: TextFn;
  workbenchController: WorkbenchController;
  highlightController: HighlightPreprocessController;
  editorDocumentController: EditorDocumentController;
  refreshTopbarCounter: () => void;
  rebuildIncludeGraph: () => void;
  registerRuntime: () => Promise<void>;
  resolveInitialFileId: (preferredFileId: string | null) => string;
  scheduleProjectSymbolHydration: () => void;
  setStatus: (text: string) => void;
};

export async function runBootstrapStartupFlow(
  state: RuntimeState,
  deps: BootstrapStartupFlowDeps,
): Promise<void> {
  const {
    routing,
    workbenchController,
    editorDocumentController,
    refreshTopbarCounter,
    rebuildIncludeGraph,
    registerRuntime,
    resolveInitialFileId,
    scheduleProjectSymbolHydration,
    setStatus,
    text,
  } = deps;

  refreshTopbarCounter();

  let preferredDeepLinkFileId = routing.deepLink.fileId;
  if (routing.deepLink.workspacePayload) {
    const restored = workbenchController.applyWorkspaceSharePayload(routing.deepLink.workspacePayload);
    if (restored.restored) {
      state.workbenchState.activePageId = "edit";
      state.uiState.isEditable = state.embedSurface !== "code" || state.embedMode === "editable";
      if (!preferredDeepLinkFileId && restored.preferredFileId) {
        preferredDeepLinkFileId = restored.preferredFileId;
      }
      // Applied once: a reload keeps the restored workspace and later edits
      // instead of applying the shared contents again.
      const url = new URL(window.location.href);
      url.searchParams.delete(SHARE_WORKSPACE_QUERY_PARAM);
      window.history.replaceState(window.history.state, "", url.toString());
      setStatus(text("status.workspace.sharedRestored", { count: restored.fileCount, name: restored.workspaceName }));
      traceRuntime("bootstrap", "workspace-share-restored", {
        fileCount: restored.fileCount,
        preferredFileId: restored.preferredFileId,
      });
    } else {
      console.warn("[shader-ide] workspace share payload decode failed");
    }
  } else if (routing.deepLink.pageId) {
    state.workbenchState.activePageId = routing.deepLink.pageId;
  }
  if (
    state.embedSurface === "code"
    && state.workbenchState.activePageId !== "code"
    && state.workbenchState.activePageId !== "edit"
  ) {
    state.workbenchState.activePageId = routing.routePageId === "edit" ? "edit" : "code";
  }

  const datasetInitialFileId = decodeFileIdDatasetValue(state.root.dataset.fileId || "").trim();
  const hasDatasetInitialFileRequest = state.root.dataset.initialAutoOpen === "true"
    && !!datasetInitialFileId
    && state.documentState.filesById.has(datasetInitialFileId);
  workbenchController.syncActivePageRoutePath();
  if (hasDatasetInitialFileRequest && !preferredDeepLinkFileId) {
    workbenchController.syncActiveFileQueryParam(datasetInitialFileId);
  }
  traceRuntime("bootstrap", "active-page-route-synced", {
    activePageId: state.workbenchState.activePageId,
    initialFileId: hasDatasetInitialFileRequest ? datasetInitialFileId : null,
  });

  workbenchController.registerVirtualWorkspaceFiles();
  workbenchController.primeRecentHistoryState();
  // Graph page: `?file=` names the graph root (the URL query is cleared on
  // non-editor pages before the graph mounts, so it is carried in state).
  if (
    state.workbenchState.activePageId === "graph"
    && preferredDeepLinkFileId
    && state.documentState.filesById.has(preferredDeepLinkFileId)
  ) {
    state.graphSelectedFileId = preferredDeepLinkFileId;
  }
  const hasExplicitDeepLinkLocation = !!preferredDeepLinkFileId
    || !!routing.deepLink.line
    || !!routing.deepLink.col
    || !!routing.deepLink.embedLineRange
    || !!routing.deepLink.workspacePayload
    || !!routing.deepLinkHelpDocId
    || hasDatasetInitialFileRequest;
  if (!hasExplicitDeepLinkLocation) {
    workbenchController.restoreRecentHistoryForCurrentPage();
  }
  if (!hasExplicitDeepLinkLocation && isEditorWorkbenchPageId(state.workbenchState.activePageId)) {
    const savedSession = workbenchController.readSessionSnapshot(state.workbenchState.activePageId);
    if (savedSession) {
      workbenchController.restoreSessionSnapshot(savedSession);
      traceRuntime("bootstrap", "session-restored", {
        pageId: state.workbenchState.activePageId,
      });
    }
  }

  rebuildIncludeGraph();
  traceRuntime("bootstrap", "include-graph-built", {
    sourceCount: state.includeTargetsBySource.size,
  });


  await registerRuntime();
  traceRuntime("bootstrap", "registrations-complete");
  traceRuntime("bootstrap", "workbench-ui-synced");

  if (preferredDeepLinkFileId && !state.documentState.filesById.has(preferredDeepLinkFileId)) {
    const workspaceResolved = workbenchController.resolveSharedWorkspaceFileId(preferredDeepLinkFileId);
    if (workspaceResolved) {
      preferredDeepLinkFileId = workspaceResolved;
    }
  }
  const hasExplicitLocationRequest = !!preferredDeepLinkFileId
    || !!routing.deepLink.line
    || !!routing.deepLink.col
    || !!routing.deepLink.embedLineRange
    || hasDatasetInitialFileRequest;
  const preferredValidFileId = preferredDeepLinkFileId && state.documentState.filesById.has(preferredDeepLinkFileId)
    ? preferredDeepLinkFileId
    : null;
  const routeInitialFileId = preferredValidFileId
    || (hasDatasetInitialFileRequest ? datasetInitialFileId : null);
  const preferredTabFileId = state.workbenchState.activeTabFileId && state.documentState.filesById.has(state.workbenchState.activeTabFileId)
    ? state.workbenchState.activeTabFileId
    : (state.workbenchState.openTabFileIds.find((fileId) => state.documentState.filesById.has(fileId)) || null);
  const shouldAutoOpenInitialFile = hasExplicitLocationRequest
    || !!preferredTabFileId
    || (state.embedSurface === "code" && state.workbenchState.activePageId === "code");
  const initialFileId = shouldAutoOpenInitialFile
    ? (routeInitialFileId || preferredTabFileId || resolveInitialFileId(null))
    : null;

  if (initialFileId) {
    // Symbol pages carry the definition position on the root (`data-initial-line/col`);
    // a `?line=` deep link still wins.
    const useDatasetPosition = !routing.deepLink.line
      && hasDatasetInitialFileRequest
      && initialFileId === datasetInitialFileId;
    const initialLine = routing.deepLink.line
      || (useDatasetPosition ? parsePositiveIntDatasetValue(state.root.dataset.initialLine) : null);
    const initialCol = routing.deepLink.line
      ? routing.deepLink.col
      : (useDatasetPosition ? parsePositiveIntDatasetValue(state.root.dataset.initialCol) : null);
    traceRuntime("bootstrap", "initial-open-dispatch", {
      initialFileId,
      deepLinkLine: routing.deepLink.line,
      deepLinkCol: routing.deepLink.col,
      deepLinkEmbedLineRange: routing.deepLink.embedLineRange,
      initialLine,
      initialCol,
    });
    await editorDocumentController.openFile(initialFileId, initialLine || undefined, initialCol || undefined);
    editorDocumentController.applyAllKnownDiagnostics();
  } else if (state.workbenchState.activePageId === "code") {
    workbenchController.activateQuickStartTab({ ensureTab: true });
    setStatus(text("quickstart.tab.label"));
  } else {
    workbenchController.handleFileOpened(null);
  }

  scheduleProjectSymbolHydration();
  traceRuntime("bootstrap", "mount-complete", {
    currentFileId: state.documentState.currentFileId,
    activePageId: state.workbenchState.activePageId,
  });
}

function parsePositiveIntDatasetValue(value: string | undefined): number | null {
  const parsed = Number.parseInt(String(value || ""), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function decodeFileIdDatasetValue(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
