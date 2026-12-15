import { enabledMacrosWithEnvironment, readStoredRenderingEnvironment } from "./rendering-environment-state";
import { createSymbolIndexQueryCache } from "../index/symbol-index-query";
import { toWorkspaceFolderSelectionKey } from "../state/workspace-selection-state";
import type {
  CreateRuntimeStateArgs,
  MonacoEventEmitter,
  RuntimeModelState,
} from "./runtime-state-types";

export function createMonacoEventEmitter<T>(): MonacoEventEmitter<T> {
  const listeners = new Set<(event: T) => void>();
  return {
    event: (listener, thisArgs, disposables) => {
      const wrapped = thisArgs
        ? (event: T) => listener.call(thisArgs, event)
        : listener;
      listeners.add(wrapped);
      const disposable = {
        dispose: () => {
          listeners.delete(wrapped);
        },
      };
      if (Array.isArray(disposables)) {
        disposables.push(disposable);
      }
      return disposable;
    },
    fire: (event) => {
      for (const listener of [...listeners]) {
        listener(event);
      }
    },
  };
}

export function createRuntimeModelState(): RuntimeModelState {
  return {
    byFileId: new Map(),
    fileIdByUri: new Map(),
    versionByFileId: new Map(),
  };
}

export function createProjectSymbolState() {
  return {
    projectSymbolsReady: false,
    projectSymbolsFailed: false,
    projectSymbolHydrationInFlight: false,
    projectSymbolCount: 0,
    projectIndexEntries: [],
    indexQueryCache: createSymbolIndexQueryCache(),
    indexKindOptions: ["all"],
    indexKindOptionsRenderKey: "",
    indexQuery: "",
    indexKindFilter: "all",
    indexPackageFilter: [],
    indexTypeFilter: [],
    projectSemanticSnapshotId: null,
  };
}

export function createHighlightSettingsState(args: CreateRuntimeStateArgs) {
  const renderingEnvironment = readStoredRenderingEnvironment();
  return {
    runtimeTraceEnabled: args.runtimeTraceEnabled,
    inactiveDimmingEnabled: args.inactiveDimmingEnabled,
    inactiveDimStrength: args.inactiveDimStrength,
    lineWrapEnabled: args.lineWrapEnabled,
    highlightMacroSearchQuery: "",
    highlightMacroPresetId: args.storedHighlightMacroSettings.presetId,
    highlightEnabledMacros: enabledMacrosWithEnvironment(args.storedHighlightMacroSettings.enabledMacros, renderingEnvironment),
    renderingEnvironment,
    highlightSavedCustomMacros: new Set(args.storedHighlightMacroSettings.savedCustomMacros),
    highlightContextMacros: [],
    highlightContextSourceFileIds: [],
    highlightContextGroups: [],
    analysisBridgeSettingsByFileId: new Map(args.storedAnalysisBridgeSettings),
    analysisBridgeResolvedStateByFileId: new Map(),
    highlightAnalysisBusy: false,
  };
}

export function createPreprocessRuntimeState() {
  return {
    fileViewByFileId: new Map(),
    inactiveBranchRangeDecorationIdsByFileId: new Map(),
  };
}

export function createWorkspaceUiState(args: CreateRuntimeStateArgs, rootPath: string) {
  const selectedFolderKey = toWorkspaceFolderSelectionKey(rootPath);
  return {
    codeZoomPercent: args.initialZoomPercent,
    navBack: [],
    navForward: [],
    currentNav: null,
    tabCursorByFileId: new Map(),
    workspaceClipboard: null,
    workspaceInlineEdit: null,
    workspaceSelectedEntryKeys: new Set([selectedFolderKey]),
    workspaceSelectionAnchorKey: selectedFolderKey,
    workspaceEditModeInitialized: false,
    quickStartGroups: args.quickStartGroups,
    graphSelectedFileId: null,
    graphBootstrapped: false,
    graphBootstrapPromise: null,
    docsTocEntries: [],
    docsTocActiveId: null,
    docsTocResizeObserver: null,
  };
}
