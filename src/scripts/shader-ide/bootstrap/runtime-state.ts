import { createDocumentState } from "../state/document-state";
import { createInitialUiState } from "../state/ui-state";
import { SIDE_VIEW_STORAGE_KEY, createSideViewController, defaultSideViewId } from "../ui/side-views";
import { getViewerText } from "../i18n";
import { createInitialWorkbenchState } from "../state/workbench-state";
import {
  createHighlightSettingsState,
  createMonacoEventEmitter,
  createPreprocessRuntimeState,
  createProjectSymbolState,
  createRuntimeModelState,
  createWorkspaceUiState,
} from "./runtime-state-factories";
import type {
  CreateRuntimeStateArgs,
  RuntimeState,
} from "./runtime-state-types";

export type {
  AnalysisBridgeOption,
  AnalysisBridgePassOption,
  AnalysisBridgeResolvedState,
  AnalysisBridgeSettings,
  CreateRuntimeStateArgs,
  DocumentSignature,
  DefinitionNavigationSource,
  MonacoCommandService,
  MonacoEventEmitter,
  MonacoLike,
  RuntimeModelState,
  RuntimeState,
  StoredHighlightMacroSettings,
  ProjectSnapshotId,
  SemanticEnvironmentFlavor,
  SemanticEnvironmentSignature,
  ViewerEmbedLineRange,
  ViewerLocaleRouteMap,
  ViewerAppliedFileView,
  ViewerNavigationEntry,
} from "./runtime-state-types";

export function createRuntimeState(args: CreateRuntimeStateArgs): RuntimeState {
  const documentState = createDocumentState(args.manifest);
  const workbenchState = createInitialWorkbenchState();
  workbenchState.activePageId = args.routePageId;
  const uiState = createInitialUiState(args.root);
  const virtualWorkspace = args.virtualWorkspace;

  return {
    root: args.root,
    monaco: args.monaco,
    editor: args.editor,
    locale: args.locale,
    embedSurface: args.embedSurface,
    embedMode: args.embedMode,
    embedLineRange: args.embedLineRange,
    localeRoutes: args.localeRoutes,
    workbenchPageRoutes: args.workbenchPageRoutes,
    helpCatalog: args.helpCatalog,
    helpDocsById: args.helpDocsById,
    activeHelpDocId: args.activeHelpDocId,
    manifest: args.manifest,
    catalog: args.catalog,
    layout: args.layout,
    // The left rail and its one panel slot (ui/side-views.ts). Files is the
    // first view and shows by default.
    sideViews: createSideViewController({
      shellEl: args.layout.shellEl,
      railEl: args.layout.sideRailEl,
      slotEl: args.layout.sideSlotEl,
      labels: {
        open: (tool) => getViewerText(args.locale, "layout.toolPanel.open", { tool }),
        close: (tool) => getViewerText(args.locale, "layout.toolPanel.close", { tool }),
      },
      storageKey: SIDE_VIEW_STORAGE_KEY,
      defaultId: defaultSideViewId(args.root),
    }),
    documentState,
    uiState,
    workbenchState,
    modelState: createRuntimeModelState(),
    filePayloadPromises: new Map(),
    updateTimers: new Map(),
    updateInFlightByFileId: new Map(),
    includeTargetsBySource: new Map(),
    baseIncludeGraph: args.manifest.includeGraph || [],
    virtualWorkspace,
    virtualIncludeEdgesBySource: new Map(),
    ...createProjectSymbolState(),
    semanticTokensDidChange: createMonacoEventEmitter<void>(),
    ...createHighlightSettingsState(args),
    ...createPreprocessRuntimeState(),
    ...createWorkspaceUiState(
      args,
      virtualWorkspace.selectedFolderPath || virtualWorkspace.rootPath,
    ),
  };
}
