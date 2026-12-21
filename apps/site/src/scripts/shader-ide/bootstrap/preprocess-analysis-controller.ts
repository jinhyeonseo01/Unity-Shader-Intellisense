import {
  analysisBridgeContextKey,
  doesAnalysisBridgeDependOnFile,
  refreshAnalysisBridgeState,
} from "./analysis-context-bridge";
import {
  isAnalysisBridgeSettingsEmpty,
  normalizeAnalysisBridgeSettings,
  resolveAnalysisBridgeSettings,
} from "./analysis-bridge-settings";
import type { AnalysisBridgeSettings } from "./runtime-state";
import {
  PREPROCESS_TASK_PRIORITY_BACKGROUND,
  PREPROCESS_TASK_PRIORITY_USER_VISIBLE,
} from "./constants";
import {
  normalizeHighlightMacroSet,
  persistHighlightMacroSettings,
  rememberSavedCustomHighlightMacros,
  syncHighlightMacroPresetId,
} from "./highlight-macro-state";
import { removeLoadingPopupTask, upsertLoadingPopupTask } from "../viewer/loading-status";
import { formatActivityAmount } from "../viewer/activity";
import { isBuiltInHighlightMacro } from "../highlight-macro-controls";
import type { RuntimeState } from "./runtime-state";
import {
  persistAnalysisBridgeSettings,
  persistInactiveDimmingEnabled,
} from "./settings";
import { traceRuntime } from "../runtime-trace";
import { isVirtualFileId } from "../state/virtual-workspace-state";
import { createFileViewController } from "./file-view-controller";
import { getLiveModelForFile } from "./model-registry";
import { keywordContext, onFileViewProgress } from "./index-v6-bridge";
import { overridesFromEnabled, persistRenderingEnvironment, type RenderingEnvironmentState } from "./rendering-environment-state";
import type {
  HighlightAnalysisBusyUiOptions,
  HighlightPreprocessAnalysisDeps,
} from "./preprocess-analysis-types";

const REANALYSIS_CARD_TASK_ID = "highlight-analysis:reanalysis";
/** Same as the toolbar activity: shorter analyses never show the card. */
const REANALYSIS_CARD_DELAY_MS = 200;
/** A finished analysis shows its full bar this long before the card goes. */
const REANALYSIS_CARD_HOLD_MS = 150;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, Math.max(0, Math.floor(ms)));
  });
}

export function createPreprocessAnalysisController(
  state: RuntimeState,
  deps: HighlightPreprocessAnalysisDeps,
): {
  runWithBusyUi: <T>(task: () => Promise<T>, options?: HighlightAnalysisBusyUiOptions) => Promise<T>;
  refreshHighlightMacroContextCatalog: () => Promise<void>;
  handleActiveFileChanged: (
    fileId: string,
    options?: { awaitDecorations?: boolean; refreshContextIfOpen?: boolean },
  ) => Promise<void>;
  handleDocumentUpdated: (fileId: string) => void;
  refreshInactiveRangesForActiveFile: (options?: { forceRequest?: boolean }) => Promise<void>;
  semanticTokensFor: (fileId: string) => Promise<Uint32Array>;
  syncHighlightAnalysisModeToWorker: () => Promise<void>;
  syncExternalHighlightMacrosToWorker: () => Promise<void>;
  applyInactiveDimmingSetting: (enabled: boolean, options?: { announce?: boolean }) => Promise<void>;
  commitHighlightMacroSelection: (
    nextEnabledMacros: Iterable<unknown>,
    options?: { nextSavedCustomMacros?: Iterable<unknown>; statusText?: string | null; environment?: RenderingEnvironmentState },
  ) => Promise<void>;
  refreshAnalysisBridgeStateForFile: (fileId: string) => Promise<void>;
  applyAnalysisBridgeSettingsForFile: (
    fileId: string,
    nextSettings: AnalysisBridgeSettings,
  ) => Promise<void>;
} {
  // The settings controls are disabled only while a selection is applied;
  // the analysis it starts runs on (its card follows it, `trackReanalysis`).
  async function runWithBusyUi<T>(
    task: () => Promise<T>,
    options?: HighlightAnalysisBusyUiOptions,
  ): Promise<T> {
    const previousStatus = state.layout.toolbarStatusEl.textContent || "";
    const syncingStatus = options?.statusText || deps.text(state, "status.highlightSettings.analysisSyncing");
    state.highlightAnalysisBusy = true;
    deps.setStatus(state, syncingStatus);
    deps.syncUi();
    try {
      return await task();
    } finally {
      if (state.layout.toolbarStatusEl.textContent === syncingStatus) {
        deps.setStatus(state, previousStatus);
      }
      state.highlightAnalysisBusy = false;
      deps.syncUi();
    }
  }

  // File views of the current profile: tokens, dimming and markers together.
  const fileViews = createFileViewController(state);

  // Re-analysis card: after a keyword change, the current file's
  // view of the new profile: "include 16/33 · 48%" while the worker loads its
  // sources, then "analyzing", until the view arrives. A newer change takes
  // over the card; an index view (default profile) is usually too quick to show.
  let reanalysisRun = 0;
  let reanalysisCardShown = false;
  function trackReanalysis(fileId: string): void {
    const run = ++reanalysisRun;
    const file = fileId.replace(/^.*\//, "");
    let progress: { done: number; total: number | null } | null = null;
    let shown = reanalysisCardShown;
    // `finished`: the full bar for a moment (the include total is an upper bound).
    const render = (finished = false) => {
      if (!shown || run !== reanalysisRun) return;
      const title = deps.text(state, "loading.reanalyze.title", { file });
      const total = progress?.total ?? null;
      const done = finished && total !== null ? total : progress?.done ?? 0;
      const loading = progress !== null && (finished || total === null || done < total);
      upsertLoadingPopupTask(state.layout, REANALYSIS_CARD_TASK_ID, "preprocess-analysis", {
        title,
        detail: deps.text(state, "loading.reanalyze.detail"),
        meta: loading
          ? deps.text(state, "loading.reanalyze.includes", { amount: formatActivityAmount(done, total, "count") })
          : deps.text(state, "loading.reanalyze.analyzing"),
        progress: { done, total: loading ? total : null, label: title },
      });
      reanalysisCardShown = true;
    };
    const timer = window.setTimeout(() => {
      shown = true;
      render();
    }, REANALYSIS_CARD_DELAY_MS);
    const stopProgress = onFileViewProgress(fileId, (done, total) => {
      progress = { done: Math.max(progress?.done ?? 0, done), total };
      render();
    });
    if (shown) render();
    void fileViews.viewFor(fileId).finally(async () => {
      window.clearTimeout(timer);
      stopProgress();
      if (run !== reanalysisRun) return;
      if (shown) {
        if (progress?.total) render(true);
        await delay(REANALYSIS_CARD_HOLD_MS);
        if (run !== reanalysisRun) return;
      }
      removeLoadingPopupTask(state.layout, REANALYSIS_CARD_TASK_ID);
      reanalysisCardShown = false;
    });
  }

  // Keywords declared by the current file's units (analysis engine).
  async function refreshHighlightMacroContextCatalog(): Promise<void> {
    const currentFileId = state.documentState.currentFileId;
    const catalog = currentFileId && state.documentState.filesById.has(currentFileId)
      ? await keywordContext(currentFileId, String(getLiveModelForFile(state, currentFileId)?.getValue?.() ?? "")).catch(() => null)
      : null;
    if (state.documentState.currentFileId !== currentFileId) return;
    state.highlightContextMacros = catalog
      ? [...new Set(catalog.keywords.filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }))
      : [];
    state.highlightContextSourceFileIds = catalog ? [...catalog.sourceFileIds] : [];
    state.highlightContextGroups = catalog?.groups ? [...catalog.groups] : [];
    if (catalog) {
      rememberSavedCustomHighlightMacros(
        state,
        state.highlightContextMacros.filter((name) => !isBuiltInHighlightMacro(name) && state.highlightEnabledMacros.has(name)),
      );
    }
    deps.syncUi();
  }

  // Keyword selection changed: ask the editor for the
  // current file's semantic tokens (and outline) again. The provider brings
  // the new profile's file view (tokens and dimming together); the old view
  // stays on screen until then.
  async function applyAnalysisProfileChange(): Promise<void> {
    deps.refreshSemanticTokensForActiveModel(state);
  }

  // "Dim inactive code" drives two things: the inactive token colors (part of
  // the editor theme, so the languages register again) and the line fade
  // (decorations of the open file).
  async function applyInactiveDimmingSetting(
    enabled: boolean,
    options?: { announce?: boolean },
  ): Promise<void> {
    const nextEnabled = !!enabled;
    if (state.inactiveDimmingEnabled === nextEnabled) {
      deps.syncUi();
      return;
    }
    state.inactiveDimmingEnabled = nextEnabled;
    persistInactiveDimmingEnabled(nextEnabled);
    deps.registerShaderLanguages(state.monaco, state.catalog, { dimInactiveSemanticTokens: nextEnabled });
    if (!nextEnabled) {
      fileViews.clearAllDecorations();
    } else {
      fileViews.refreshCurrentFile();
    }
    deps.syncUi();
    if (options?.announce !== false) {
      deps.setStatus(
        state,
        deps.text(state, nextEnabled ? "status.highlightSettings.inactiveRange.enabled" : "status.highlightSettings.inactiveRange.disabled"),
      );
    }
  }

  async function commitHighlightMacroSelection(
    nextEnabledMacros: Iterable<unknown>,
    options?: {
      nextSavedCustomMacros?: Iterable<unknown>;
      statusText?: string | null;
      environment?: RenderingEnvironmentState; // a new rendering environment (overrides recomputed)
    },
  ): Promise<void> {
    traceRuntime("highlight", "commit-macro-selection", {
      nextMacroCount: normalizeHighlightMacroSet(nextEnabledMacros).size,
    });
    const previousEnabled = new Set(state.highlightEnabledMacros);
    const previousSavedCustom = new Set(state.highlightSavedCustomMacros);
    const previousPresetId = state.highlightMacroPresetId;
    const previousEnvironment = state.renderingEnvironment;
    const normalizedEnabled = normalizeHighlightMacroSet(nextEnabledMacros);
    const savedCustom = options?.nextSavedCustomMacros
      ? normalizeHighlightMacroSet(options.nextSavedCustomMacros)
      : new Set(previousSavedCustom);

    state.highlightEnabledMacros = normalizedEnabled;
    // Keyword tab choices on the environment's keywords become overrides.
    if (options?.environment) state.renderingEnvironment = options.environment;
    state.renderingEnvironment = {
      ...state.renderingEnvironment,
      overrides: overridesFromEnabled(normalizedEnabled, state.renderingEnvironment),
    };
    state.highlightSavedCustomMacros = new Set(
      [...savedCustom].filter((name) => !isBuiltInHighlightMacro(name)),
    );
    rememberSavedCustomHighlightMacros(state, state.highlightEnabledMacros);
    syncHighlightMacroPresetId(state);
    deps.syncUi();

    try {
      await runWithBusyUi(() => applyAnalysisProfileChange());
      const currentFileId = state.documentState.currentFileId;
      if (currentFileId && getLiveModelForFile(state, currentFileId)) trackReanalysis(currentFileId);
      persistHighlightMacroSettings(state);
      persistRenderingEnvironment(state.renderingEnvironment);
      if (options?.statusText) {
        deps.setStatus(state, options.statusText);
      }
    } catch (error) {
      state.highlightEnabledMacros = previousEnabled;
      state.highlightSavedCustomMacros = previousSavedCustom;
      state.highlightMacroPresetId = previousPresetId;
      state.renderingEnvironment = previousEnvironment;
      deps.syncUi();
      throw error;
    }
  }

  async function refreshAnalysisBridgeStateForFile(fileId: string): Promise<void> {
    const normalizedFileId = String(fileId || "").trim();
    if (!normalizedFileId) {
      return;
    }
    await refreshAnalysisBridgeState(state, normalizedFileId);
    deps.syncUi();
  }

  function persistAnalysisBridgeSettingsState(): void {
    persistAnalysisBridgeSettings(state.manifest.versionDir, state.analysisBridgeSettingsByFileId);
  }

  async function invalidateAnalysisBridgeOwnerFile(fileId: string, priority: number): Promise<void> {
    state.fileViewByFileId.delete(fileId);
    // The host is part of the file's profile: re-present it.
    if (state.documentState.currentFileId === fileId) deps.refreshSemanticTokensForActiveModel(state);
  }

  async function applyAnalysisBridgeSettingsForFile(
    fileId: string,
    nextSettings: AnalysisBridgeSettings,
  ): Promise<void> {
    const normalizedFileId = String(fileId || "").trim();
    if (!normalizedFileId) {
      return;
    }
    const normalizedSettings = normalizeAnalysisBridgeSettings(nextSettings);
    const previousSettings = resolveAnalysisBridgeSettings(state, normalizedFileId);
    const previousSerialized = JSON.stringify(previousSettings);
    const nextSerialized = JSON.stringify(normalizedSettings);
    if (previousSerialized === nextSerialized) {
      await refreshAnalysisBridgeStateForFile(normalizedFileId);
      return;
    }
    if (isAnalysisBridgeSettingsEmpty(normalizedSettings)) {
      state.analysisBridgeSettingsByFileId.delete(normalizedFileId);
    } else {
      state.analysisBridgeSettingsByFileId.set(normalizedFileId, normalizedSettings);
    }
    persistAnalysisBridgeSettingsState();
    await refreshAnalysisBridgeStateForFile(normalizedFileId);
    await invalidateAnalysisBridgeOwnerFile(normalizedFileId, PREPROCESS_TASK_PRIORITY_USER_VISIBLE);
  }

  async function handleActiveFileChanged(
    fileId: string,
    options?: { awaitDecorations?: boolean; refreshContextIfOpen?: boolean },
  ): Promise<void> {
    traceRuntime("highlight", "active-file-changed", {
      fileId,
      awaitDecorations: options?.awaitDecorations !== false,
      refreshContextIfOpen: options?.refreshContextIfOpen !== false,
    });
    if (!fileId) {
      fileViews.clearAllDecorations();
      return;
    }
    await refreshAnalysisBridgeStateForFile(fileId);
    // The keyword list shows in the analyzer side view.
    if (options?.refreshContextIfOpen !== false && state.sideViews.isShown("analyzer")) {
      void refreshHighlightMacroContextCatalog();
    }
    if (state.documentState.currentFileId === fileId) {
      fileViews.refreshCurrentFile();
    }
  }

  function handleDocumentUpdated(fileId: string): void {
    traceRuntime("highlight", "document-updated", {
      fileId,
      isCurrentFile: state.documentState.currentFileId === fileId,
    });
    state.fileViewByFileId.delete(fileId);
    const currentFileId = state.documentState.currentFileId;
    if (currentFileId && currentFileId !== fileId && isVirtualFileId(fileId)) fileViews.refreshCurrentFile();
    const currentBridgeDependsOnUpdatedFile = !!currentFileId
      && currentFileId !== fileId
      && doesAnalysisBridgeDependOnFile(state, currentFileId, fileId);
    if (currentFileId && (currentFileId === fileId || currentBridgeDependsOnUpdatedFile)) {
      const previousSignature = analysisBridgeContextKey(state, currentFileId);
      void refreshAnalysisBridgeStateForFile(currentFileId).then(async () => {
        const nextSignature = analysisBridgeContextKey(state, currentFileId);
        if (currentFileId === fileId || currentBridgeDependsOnUpdatedFile || previousSignature !== nextSignature) {
          await invalidateAnalysisBridgeOwnerFile(currentFileId, PREPROCESS_TASK_PRIORITY_BACKGROUND);
        }
      }).catch((error) => {
        console.warn("[shader-ide] analysis bridge refresh after document update failed", {
          currentFileId,
          dependencyFileId: fileId,
          error,
        });
      });
    }
    if (state.sideViews.isShown("analyzer") && currentFileId === fileId) {
      void refreshHighlightMacroContextCatalog();
    }
  }

  return {
    runWithBusyUi,
    refreshHighlightMacroContextCatalog: refreshHighlightMacroContextCatalog,
    handleActiveFileChanged,
    handleDocumentUpdated,
    refreshInactiveRangesForActiveFile: async () => fileViews.refreshCurrentFile(),
    semanticTokensFor: fileViews.semanticTokensFor,
    syncHighlightAnalysisModeToWorker: applyAnalysisProfileChange,
    syncExternalHighlightMacrosToWorker: applyAnalysisProfileChange,
    applyInactiveDimmingSetting,
    commitHighlightMacroSelection,
    refreshAnalysisBridgeStateForFile,
    applyAnalysisBridgeSettingsForFile,
  };
}

export type {
  HighlightAnalysisBusyUiOptions,
  HighlightPreprocessAnalysisDeps,
} from "./preprocess-analysis-types";
