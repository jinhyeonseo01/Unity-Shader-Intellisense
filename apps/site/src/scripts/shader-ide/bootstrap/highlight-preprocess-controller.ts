import {
  createDefaultRenderingEnvironment,
  enabledMacrosWithEnvironment,
  parseRenderingEnvironment,
  presetSelection,
  type RenderingEnvironmentState,
} from "./rendering-environment-state";
import { toggleKeyword } from "../../../analysis-core/profile/keyword-selection";
import { indexKeywordCatalog } from "./index-v6-bridge";
import {
  DEFAULT_HIGHLIGHT_MACRO_PRESET_ID,
  HIGHLIGHT_MACRO_EXPORT_FILE_NAME,
  isBuiltInHighlightMacro,
  isHighlightMacroToken,
  normalizeHighlightMacroTokenAlias,
  type HighlightMacroPresetId,
  type PersistedHighlightMacroSettings,
} from "../highlight-macro-controls";
import {
  getResolvedAnalysisBridgeState,
} from "./analysis-context-bridge";
import {
  createDefaultAnalysisBridgeSettings,
  resolveAnalysisBridgeSettings,
} from "./analysis-bridge-settings";
import {
  DEFAULT_INACTIVE_DIM_STRENGTH,
  DEFAULT_INACTIVE_DIMMING,
  DEFAULT_LINE_WRAP,
  type InactiveDimStrength,
} from "./constants";
import { persistInactiveDimStrength, persistLineWrapEnabled } from "./settings";
import { confirmWorkspaceDanger, type WorkspaceDialogApi } from "../workspace/file-prompts";
import { setRuntimeTraceEnabled } from "../runtime-trace";
import {
  createPreprocessAnalysisController,
  type HighlightPreprocessAnalysisDeps,
} from "./preprocess-analysis-controller";
import {
  createHighlightPreprocessUi,
  type HighlightTextFn,
} from "./highlight-preprocess-ui";
import { getEnabledHighlightMacroList } from "./highlight-macro-state";
import type { RuntimeState } from "./runtime-state";
import type { SettingsResetScope } from "../state/settings-reset";

export type HighlightPreprocessControllerDeps = Omit<HighlightPreprocessAnalysisDeps, "syncUi"> & {
  triggerFileDownload: (fileName: string, content: string, mimeType?: string) => void;
  requestProjectSymbolHydration: () => Promise<void>;
  clearRecentHistory: () => void;
  resetWorkspaceData: () => Promise<void>;
  dialogApi: WorkspaceDialogApi;
  /** Code zoom (both widths) and side panel width back to their defaults. */
  resetScreenLayout: () => void;
};

export type HighlightPreprocessController = {
  syncUi: () => void;
  registerUiBindings: () => void;
  handleActiveFileChanged: (
    fileId: string,
    options?: { awaitDecorations?: boolean; refreshContextIfOpen?: boolean },
  ) => Promise<void>;
  handleDocumentUpdated: (fileId: string) => void;
  refreshInactiveRangesForActiveFile: (options?: { forceRequest?: boolean }) => Promise<void>;
  semanticTokensFor: (fileId: string) => Promise<Uint32Array>;
};

function getHighlightPresetLabel(
  state: RuntimeState,
  text: HighlightTextFn,
  presetId: HighlightMacroPresetId,
): string {
  return text(state, `layout.highlightSettings.presets.${presetId}.label` as Parameters<HighlightTextFn>[1]);
}

function inferBridgeHostHighlightPresetId(hostShaderFileId: string | null): Exclude<
  HighlightMacroPresetId,
  "custom"
> | null {
  const normalized = String(hostShaderFileId || "").trim().toLowerCase();
  if (!normalized) return null;
  if (normalized.endsWith("/terrainlit.shader") || normalized.endsWith("\\terrainlit.shader")) {
    return "terrain-lit-default";
  }
  if (normalized.endsWith("/complexlit.shader") || normalized.endsWith("\\complexlit.shader")) {
    return "complexlit-default";
  }
  if (normalized.endsWith("/lit.shader") || normalized.endsWith("\\lit.shader")) {
    return "lit-default";
  }
  return null;
}

function shouldAutoSyncBridgeHostPreset(currentPresetId: HighlightMacroPresetId): boolean {
  return currentPresetId === "baseline-none"
    || currentPresetId === "lit-default"
    || currentPresetId === "complexlit-default"
    || currentPresetId === "terrain-lit-default";
}

export function createHighlightPreprocessController(
  state: RuntimeState,
  deps: HighlightPreprocessControllerDeps,
): HighlightPreprocessController {
  let syncUi = () => {};
  const analysis = createPreprocessAnalysisController(state, {
    ...deps,
    syncUi: () => syncUi(),
  });

  async function applyHighlightMacroPreset(
    presetId: Exclude<HighlightMacroPresetId, "custom">,
  ): Promise<void> {
    try {
      const { environment, enabledMacros } = presetSelection(state.renderingEnvironment, presetId);
      await analysis.commitHighlightMacroSelection(enabledMacros, {
        environment,
        statusText: deps.text(state, "status.highlightSettings.macros.presetApplied", {
          preset: getHighlightPresetLabel(state, deps.text, presetId),
        }),
      });
    } catch (error) {
      console.warn("[shader-ide] highlight preset apply failed", { presetId, error });
      deps.setStatus(state, deps.text(state, "status.highlightSettings.macros.updateFailed", {
        reason: error instanceof Error ? error.message : String(error),
      }));
    }
  }

  // A new rendering environment re-derives the environment's keywords;
  // keyword tab overrides that still differ are kept.
  async function applyRenderingEnvironment(next: RenderingEnvironmentState): Promise<void> {
    try {
      await analysis.commitHighlightMacroSelection(enabledMacrosWithEnvironment(state.highlightEnabledMacros, next), { environment: next });
    } catch (error) {
      console.warn("[shader-ide] rendering environment apply failed", { error });
      deps.setStatus(state, deps.text(state, "status.highlightSettings.macros.updateFailed", {
        reason: error instanceof Error ? error.message : String(error),
      }));
    }
  }

  async function toggleHighlightMacro(macroName: string): Promise<void> {
    // One option per keyword group: enabling a keyword turns off the others.
    const next = toggleKeyword(state.highlightEnabledMacros, macroName, await indexKeywordCatalog());
    try {
      await analysis.commitHighlightMacroSelection(next);
    } catch (error) {
      console.warn("[shader-ide] highlight macro toggle failed", { macroName, error });
      deps.setStatus(state, deps.text(state, "status.highlightSettings.macros.updateFailed", {
        reason: error instanceof Error ? error.message : String(error),
      }));
    }
  }

  // A keyword group's choice: its other options go off, "_" (or "") leaves
  // the group without a keyword.
  async function selectKeywordGroupOption(options: readonly string[], selected: string): Promise<void> {
    const next = new Set(state.highlightEnabledMacros);
    for (const option of options) next.delete(option);
    if (selected && selected !== "_") next.add(selected);
    try {
      await analysis.commitHighlightMacroSelection(next);
    } catch (error) {
      console.warn("[shader-ide] keyword group selection failed", { selected, error });
      deps.setStatus(state, deps.text(state, "status.highlightSettings.macros.updateFailed", {
        reason: error instanceof Error ? error.message : String(error),
      }));
    }
  }

  async function addCustomHighlightMacro(rawMacroName: string): Promise<void> {
    const normalizedMacroName = normalizeHighlightMacroTokenAlias(String(rawMacroName || "").trim());
    if (!isHighlightMacroToken(normalizedMacroName)) {
      deps.setStatus(state, deps.text(state, "status.highlightSettings.macros.invalidName", {
        macro: String(rawMacroName || "").trim() || "?",
      }));
      return;
    }
    if (isBuiltInHighlightMacro(normalizedMacroName)) {
      deps.setStatus(state, deps.text(state, "status.highlightSettings.macros.builtinConflict", {
        macro: normalizedMacroName,
      }));
      return;
    }
    const nextEnabled = new Set(state.highlightEnabledMacros);
    nextEnabled.add(normalizedMacroName);
    const nextSavedCustom = new Set(state.highlightSavedCustomMacros);
    nextSavedCustom.add(normalizedMacroName);
    try {
      await analysis.commitHighlightMacroSelection(nextEnabled, {
        nextSavedCustomMacros: nextSavedCustom,
        statusText: deps.text(state, "status.highlightSettings.macros.added", {
          macro: normalizedMacroName,
        }),
      });
    } catch (error) {
      console.warn("[shader-ide] custom highlight macro add failed", { macroName: normalizedMacroName, error });
      deps.setStatus(state, deps.text(state, "status.highlightSettings.macros.updateFailed", {
        reason: error instanceof Error ? error.message : String(error),
      }));
    }
  }

  async function removeCustomHighlightMacro(macroName: string): Promise<void> {
    const normalizedMacroName = normalizeHighlightMacroTokenAlias(String(macroName || "").trim());
    const nextEnabled = new Set(state.highlightEnabledMacros);
    nextEnabled.delete(normalizedMacroName);
    const nextSavedCustom = new Set(state.highlightSavedCustomMacros);
    nextSavedCustom.delete(normalizedMacroName);
    try {
      await analysis.commitHighlightMacroSelection(nextEnabled, {
        nextSavedCustomMacros: nextSavedCustom,
        statusText: deps.text(state, "status.highlightSettings.macros.removed", {
          macro: normalizedMacroName,
        }),
      });
    } catch (error) {
      console.warn("[shader-ide] custom highlight macro remove failed", { macroName: normalizedMacroName, error });
      deps.setStatus(state, deps.text(state, "status.highlightSettings.macros.updateFailed", {
        reason: error instanceof Error ? error.message : String(error),
      }));
    }
  }

  async function exportHighlightMacroSettings(): Promise<void> {
    deps.triggerFileDownload(
      HIGHLIGHT_MACRO_EXPORT_FILE_NAME,
      JSON.stringify({
        schemaVersion: 3,
        selectedPresetId: state.highlightMacroPresetId,
        enabledMacros: getEnabledHighlightMacroList(state),
        savedCustomMacros: [...state.highlightSavedCustomMacros],
        renderingEnvironment: state.renderingEnvironment,
      } satisfies PersistedHighlightMacroSettings, null, 2),
      "application/json;charset=utf-8",
    );
    deps.setStatus(state, deps.text(state, "status.highlightSettings.macros.exported", {
      count: getEnabledHighlightMacroList(state).length,
    }));
  }

  async function importHighlightMacroSettings(file: File | null | undefined): Promise<void> {
    if (!file) return;
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw) as Partial<PersistedHighlightMacroSettings> | null;
      const enabledMacros = parsed?.enabledMacros || [];
      const savedCustomMacros = [
        ...(parsed?.savedCustomMacros || []),
        ...enabledMacros,
      ];
      // Schema 3 carries the rendering environment; older files keep the current
      // one (their environment keywords become overrides).
      const environment = parsed?.renderingEnvironment ? parseRenderingEnvironment(parsed.renderingEnvironment) : null;
      await analysis.commitHighlightMacroSelection(environment ? enabledMacrosWithEnvironment(enabledMacros, environment) : enabledMacros, {
        ...(environment ? { environment } : {}),
        nextSavedCustomMacros: savedCustomMacros,
        statusText: deps.text(state, "status.highlightSettings.macros.imported", {
          count: enabledMacros.length,
        }),
      });
    } catch (error) {
      console.warn("[shader-ide] highlight macro import failed", { error });
      deps.setStatus(state, deps.text(state, "status.highlightSettings.macros.importFailed", {
        reason: error instanceof Error ? error.message : String(error),
      }));
    }
  }

  async function refreshBridgeStateForCurrentFile(): Promise<void> {
    const currentFileId = state.documentState.currentFileId;
    if (!currentFileId) {
      syncUi();
      return;
    }
    await analysis.refreshAnalysisBridgeStateForFile(currentFileId);
  }

  async function applyBridgeSettingsForCurrentFile(
    update: (current: ReturnType<typeof createDefaultAnalysisBridgeSettings>) => ReturnType<typeof createDefaultAnalysisBridgeSettings>,
  ): Promise<void> {
    const currentFileId = state.documentState.currentFileId;
    if (!currentFileId) {
      return;
    }
    const nextSettings = update(resolveAnalysisBridgeSettings(state, currentFileId));
    await analysis.applyAnalysisBridgeSettingsForFile(currentFileId, nextSettings);
  }

  async function applyBridgeHostSelection(hostShaderFileId: string | null): Promise<void> {
    await applyBridgeSettingsForCurrentFile(() => ({ hostShaderFileId, hostPass: null }));
    const inferredPresetId = inferBridgeHostHighlightPresetId(hostShaderFileId);
    if (!inferredPresetId || !shouldAutoSyncBridgeHostPreset(state.highlightMacroPresetId)) {
      return;
    }
    await applyHighlightMacroPreset(inferredPresetId);
  }

  function applyLineWrapSetting(enabled: boolean, options?: { announce?: boolean }): void {
    if (state.lineWrapEnabled !== enabled) {
      state.lineWrapEnabled = enabled;
      persistLineWrapEnabled(enabled);
      state.editor.updateOptions({ wordWrap: enabled ? "on" : "off" });
      if (options?.announce !== false) {
        deps.setStatus(state, deps.text(state, enabled ? "status.highlightSettings.lineWrap.enabled" : "status.highlightSettings.lineWrap.disabled"));
      }
    }
    syncUi();
  }

  // Only the root attribute changes: the CSS picks the fade from it, so the
  // decorations and the theme stay as they are.
  function applyInactiveDimStrength(strength: InactiveDimStrength, options?: { announce?: boolean }): void {
    if (state.inactiveDimStrength !== strength) {
      state.inactiveDimStrength = strength;
      state.root.dataset.inactiveDimStrength = strength;
      persistInactiveDimStrength(strength);
      if (options?.announce !== false) {
        deps.setStatus(state, deps.text(state, "status.highlightSettings.dimStrength.changed", {
          strength: deps.text(state, `layout.highlightSettings.dimStrength.${strength}`),
        }));
      }
    }
    syncUi();
  }

  async function applyRuntimeTraceEnabledSetting(enabled: boolean): Promise<void> {
    const nextEnabled = !!enabled;
    const previousEnabled = state.runtimeTraceEnabled;
    if (previousEnabled === nextEnabled) {
      syncUi();
      return;
    }
    state.runtimeTraceEnabled = nextEnabled;
    setRuntimeTraceEnabled(nextEnabled);
    syncUi();
    try {
      deps.setStatus(
        state,
        deps.text(
          state,
          nextEnabled
            ? "status.highlightSettings.debug.runtimeTrace.enabled"
            : "status.highlightSettings.debug.runtimeTrace.disabled",
        ),
      );
    } catch (error) {
      state.runtimeTraceEnabled = previousEnabled;
      setRuntimeTraceEnabled(previousEnabled);
      syncUi();
      console.warn("[shader-ide] runtime trace toggle failed", { error });
      deps.setStatus(state, deps.text(state, "status.highlightSettings.debug.runtimeTrace.failed", {
        reason: error instanceof Error ? error.message : String(error),
      }));
    }
  }

  // One function per group of the settings reset (state/settings-reset.ts).
  const resetSettingsScope: Record<SettingsResetScope, () => Promise<void>> = {
    editor: async () => {
      await analysis.applyInactiveDimmingSetting(DEFAULT_INACTIVE_DIMMING, { announce: false });
      applyInactiveDimStrength(DEFAULT_INACTIVE_DIM_STRENGTH, { announce: false });
      applyLineWrapSetting(DEFAULT_LINE_WRAP, { announce: false });
      deps.resetScreenLayout();
    },
    keywords: async () => {
      const { environment, enabledMacros } = presetSelection(createDefaultRenderingEnvironment(), DEFAULT_HIGHLIGHT_MACRO_PRESET_ID);
      await analysis.commitHighlightMacroSelection(enabledMacros, { nextSavedCustomMacros: [], statusText: null, environment });
      state.highlightMacroSearchQuery = "";
    },
    // Every file with a saved shader and pass, not only the open one.
    shaderPass: async () => {
      for (const fileId of [...state.analysisBridgeSettingsByFileId.keys()]) {
        await analysis.applyAnalysisBridgeSettingsForFile(fileId, createDefaultAnalysisBridgeSettings());
      }
    },
  };

  async function resetSettings(scopes: SettingsResetScope[], options: { confirm: boolean }): Promise<void> {
    if (options.confirm) {
      const confirmed = await confirmWorkspaceDanger({
        title: deps.text(state, "layout.highlightSettings.reset.title"),
        description: deps.text(state, "prompt.settings.reset.confirm"),
        submitLabel: deps.text(state, "layout.highlightSettings.reset.button"),
        dialog: deps.dialogApi,
        texts: { actionCancel: deps.text(state, "layout.workspaceDialog.action.cancel") },
      });
      if (!confirmed) {
        deps.setStatus(state, deps.text(state, "status.highlightSettings.reset.canceled"));
        return;
      }
    }
    try {
      for (const scope of scopes) await resetSettingsScope[scope]();
      deps.setStatus(state, scopes.length === 1
        ? deps.text(state, "status.highlightSettings.reset.scopeCompleted", {
          scope: deps.text(state, `layout.highlightSettings.reset.${scopes[0]}.title`),
        })
        : deps.text(state, "status.highlightSettings.reset.completed"));
    } catch (error) {
      console.warn("[shader-ide] settings reset failed", { scopes, error });
      deps.setStatus(state, deps.text(state, "status.highlightSettings.reset.failed", {
        reason: error instanceof Error ? error.message : String(error),
      }));
    }
  }

  function clearRecentHistoryFromUi(): void {
    deps.clearRecentHistory();
    deps.setStatus(state, deps.text(state, "status.highlightSettings.recentHistory.cleared"));
  }

  async function resetWorkspaceDataFromUi(): Promise<void> {
    try {
      await deps.resetWorkspaceData();
    } catch (error) {
      console.warn("[shader-ide] workspace reset failed", { error });
      deps.setStatus(state, deps.text(state, "status.workspace.reset.failed", {
        reason: error instanceof Error ? error.message : String(error),
      }));
    }
  }

  const ui = createHighlightPreprocessUi(state, deps.text, {
    onRefreshContextCatalog: () => {
      void analysis.refreshHighlightMacroContextCatalog();
    },
    onRefreshAnalyzer: () => {
      void refreshBridgeStateForCurrentFile();
    },
    onToggleLineWrap: () => applyLineWrapSetting(!state.lineWrapEnabled),
    onChangeInactiveDimStrength: (strength) => applyInactiveDimStrength(strength),
    onToggleInactiveDimming: async () => {
      await analysis.applyInactiveDimmingSetting(!state.inactiveDimmingEnabled);
    },
    onToggleRuntimeTrace: () => applyRuntimeTraceEnabledSetting(!state.runtimeTraceEnabled),
    onClearRecentHistory: () => clearRecentHistoryFromUi(),
    onResetSettings: (scopes, options) => resetSettings(scopes, options),
    onResetWorkspaceData: () => resetWorkspaceDataFromUi(),
    onApplyHighlightMacroPreset: (presetId) => applyHighlightMacroPreset(presetId),
    onToggleHighlightMacro: (macroName) => toggleHighlightMacro(macroName),
    onChangeRenderingEnvironment: (next) => applyRenderingEnvironment(next),
    onSelectKeywordGroupOption: (options, selected) => selectKeywordGroupOption(options, selected),
    onAddCustomHighlightMacro: (macroName) => addCustomHighlightMacro(macroName),
    onRemoveCustomHighlightMacro: (macroName) => removeCustomHighlightMacro(macroName),
    onExportHighlightMacroSettings: () => exportHighlightMacroSettings(),
    onImportHighlightMacroSettings: (file) => importHighlightMacroSettings(file),
    onSelectBridgeHost: (hostShaderFileId) => applyBridgeHostSelection(hostShaderFileId),
    // A pass is stored with the shader in use, which may be the index's host.
    onSelectBridgePass: (hostPass) => applyBridgeSettingsForCurrentFile((current) => {
      const currentFileId = state.documentState.currentFileId;
      const resolved = currentFileId ? getResolvedAnalysisBridgeState(state, currentFileId) : null;
      return { hostShaderFileId: current.hostShaderFileId ?? resolved?.hostShaderFileId ?? null, hostPass };
    }),
    onResetBridge: () => applyBridgeSettingsForCurrentFile(() => createDefaultAnalysisBridgeSettings()),
    getResolvedBridgeState: () => {
      const currentFileId = state.documentState.currentFileId;
      return currentFileId ? getResolvedAnalysisBridgeState(state, currentFileId) : null;
    },
  });
  syncUi = () => ui.syncUi();

  return {
    syncUi: () => ui.syncUi(),
    registerUiBindings: () => ui.registerUiBindings(),
    handleActiveFileChanged: (fileId, options) => analysis.handleActiveFileChanged(fileId, options),
    handleDocumentUpdated: (fileId) => analysis.handleDocumentUpdated(fileId),
    refreshInactiveRangesForActiveFile: (options) => analysis.refreshInactiveRangesForActiveFile(options),
    semanticTokensFor: (fileId) => analysis.semanticTokensFor(fileId),
  };
}
