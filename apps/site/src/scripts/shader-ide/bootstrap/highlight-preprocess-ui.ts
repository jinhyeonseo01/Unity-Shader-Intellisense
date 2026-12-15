import { INACTIVE_DIM_STRENGTHS, type InactiveDimStrength } from "./constants";
import { ScanSearch, SlidersHorizontal } from "lucide";
import { getViewerText } from "../i18n";
import { replaceLayoutIcon } from "../ui/layout-icons";
import { settingsResetScopesOf, type SettingsResetScope } from "../state/settings-reset";
import type { AnalysisBridgeResolvedState, RuntimeState } from "./runtime-state";
import { renderAnalysisBridgeControls } from "./highlight-preprocess-ui-analyzer";
import { parsePassOptionValue } from "./analysis-context-bridge";
import type { PassId } from "./index-v6-bridge";
import { renderHighlightMacroControls } from "./highlight-preprocess-ui-macros";
import type { RenderingEnvironmentState } from "./rendering-environment-state";
import { renderRenderingEnvironmentControls } from "./highlight-preprocess-ui-environment";

export type HighlightTextFn = (
  state: RuntimeState,
  key: Parameters<typeof getViewerText>[1],
  params?: Record<string, unknown>,
) => string;

export type HighlightPreprocessUiCallbacks = {
  onRefreshContextCatalog: () => void;
  onRefreshAnalyzer: () => void;
  onToggleInactiveDimming: () => void | Promise<void>;
  onToggleLineWrap: () => void | Promise<void>;
  onChangeInactiveDimStrength: (strength: InactiveDimStrength) => void;
  onToggleRuntimeTrace: () => void | Promise<void>;
  onClearRecentHistory: () => void | Promise<void>;
  /** `confirm`: ask first ("reset all" touches every group at once). */
  onResetSettings: (scopes: SettingsResetScope[], options: { confirm: boolean }) => void | Promise<void>;
  onResetWorkspaceData: () => void | Promise<void>;
  onApplyHighlightMacroPreset: (presetId: Exclude<import("../highlight-macro-controls").HighlightMacroPresetId, "custom">) => void | Promise<void>;
  onToggleHighlightMacro: (macroName: string) => void | Promise<void>;
  onSelectKeywordGroupOption: (options: readonly string[], selected: string) => void | Promise<void>;
  onChangeRenderingEnvironment: (next: RenderingEnvironmentState) => void | Promise<void>;
  onAddCustomHighlightMacro: (macroName: string) => void | Promise<void>;
  onRemoveCustomHighlightMacro: (macroName: string) => void | Promise<void>;
  onExportHighlightMacroSettings: () => void | Promise<void>;
  onImportHighlightMacroSettings: (file: File | null | undefined) => void | Promise<void>;
  onSelectBridgeHost: (hostShaderFileId: string | null) => void | Promise<void>;
  /** null: the auto pass. */
  onSelectBridgePass: (pass: PassId | null) => void | Promise<void>;
  onResetBridge: () => void | Promise<void>;
  getResolvedBridgeState: () => AnalysisBridgeResolvedState | null;
};

// The analyzer guide, in the page's language: the panel's section titles link
// to it instead of explaining themselves.
const ANALYZER_HELP_DOC_ID = "analyzer-keywords";

export function createHighlightPreprocessUi(
  state: RuntimeState,
  text: HighlightTextFn,
  callbacks: HighlightPreprocessUiCallbacks,
): {
  syncUi: () => void;
  registerUiBindings: () => void;
} {
  // Tool views (on the left rail since 2026-12-01). Each tool is
  // one part of the settings dialog and registers as a side view after the
  // panels (ui/side-views.ts). The part moves into the shared tool host while
  // its view shows and back into the dialog while the dialog shows that tab
  // (one DOM node, no copy). A new tool is one more entry in `toolDefs`.
  type ToolDef = {
    id: string;
    contentEl: HTMLElement;
    home: Comment;
    titleKey: Parameters<typeof getViewerText>[1];
    subtitleKey: Parameters<typeof getViewerText>[1];
    onShow?: () => void;
  };
  let tools: ToolDef[] = [];

  const placeTools = () => {
    if (tools.length === 0) return;
    const { toolBodyEl } = state.layout;
    const activeId = state.sideViews.activeId();
    for (const tool of tools) {
      if (activeId === tool.id) {
        if (tool.contentEl.parentElement !== toolBodyEl) toolBodyEl.appendChild(tool.contentEl);
      } else if (tool.home.nextSibling !== tool.contentEl) {
        tool.home.after(tool.contentEl);
      }
    }
    const current = tools.find((tool) => tool.id === activeId);
    if (current) {
      state.layout.toolTitleEl.textContent = text(state, current.titleKey);
      state.layout.toolSubtitleEl.textContent = text(state, current.subtitleKey);
    }
  };

  const syncUi = () => {
    const dimEnabled = state.inactiveDimmingEnabled;
    const clearRecentHistoryButton = state.layout.highlightSettingsClearRecentHistoryEl;
    const resetWorkspaceButton = state.layout.highlightSettingsResetWorkspaceEl;
    const runtimeTraceToggle = state.layout.highlightSettingsRuntimeTraceToggleEl;
    const runtimeTraceToggleState = state.layout.highlightSettingsRuntimeTraceToggleStateEl;
    const macroSearchInput = state.layout.highlightSettingsMacroSearchInputEl;

    for (const rangeToggle of state.layout.inactiveRangeToggleEls) {
      rangeToggle.setAttribute("aria-pressed", dimEnabled ? "true" : "false");
      rangeToggle.classList.toggle("is-enabled", dimEnabled);
      rangeToggle.disabled = state.highlightAnalysisBusy;
      const label = rangeToggle.querySelector<HTMLElement>("[data-ide-inactive-range-toggle-state]");
      if (label) {
        label.textContent = text(
          state,
          dimEnabled ? "layout.highlightSettings.state.on" : "layout.highlightSettings.state.off",
        );
      }
    }
    // The strength only shows while dimming is on.
    for (const button of state.layout.inactiveDimStrengthButtonEls) {
      button.setAttribute("aria-pressed", button.dataset.ideInactiveDimStrength === state.inactiveDimStrength ? "true" : "false");
      button.disabled = !dimEnabled;
    }
    const lineWrapToggle = state.layout.lineWrapToggleEl;
    lineWrapToggle.setAttribute("aria-pressed", state.lineWrapEnabled ? "true" : "false");
    lineWrapToggle.classList.toggle("is-enabled", state.lineWrapEnabled);
    const lineWrapLabel = lineWrapToggle.querySelector<HTMLElement>("[data-ide-line-wrap-toggle-state]");
    if (lineWrapLabel) {
      lineWrapLabel.textContent = text(state, state.lineWrapEnabled ? "layout.highlightSettings.state.on" : "layout.highlightSettings.state.off");
    }
    clearRecentHistoryButton.disabled = state.highlightAnalysisBusy;
    for (const button of state.layout.highlightSettingsResetButtonEls) button.disabled = state.highlightAnalysisBusy;
    resetWorkspaceButton.disabled = state.highlightAnalysisBusy;
    runtimeTraceToggle.setAttribute("aria-pressed", state.runtimeTraceEnabled ? "true" : "false");
    runtimeTraceToggle.classList.toggle("is-enabled", state.runtimeTraceEnabled);
    runtimeTraceToggle.disabled = false;
    runtimeTraceToggleState.textContent = text(
      state,
      state.runtimeTraceEnabled ? "layout.highlightSettings.state.on" : "layout.highlightSettings.state.off",
    );
    state.layout.highlightSettingsPresetSelectEl.disabled = state.highlightAnalysisBusy;
    state.layout.highlightSettingsExportEl.disabled = state.highlightAnalysisBusy;
    state.layout.highlightSettingsImportEl.disabled = state.highlightAnalysisBusy;
    state.layout.highlightSettingsImportInputEl.disabled = state.highlightAnalysisBusy;
    if (macroSearchInput.value !== state.highlightMacroSearchQuery) {
      macroSearchInput.value = state.highlightMacroSearchQuery;
    }
    macroSearchInput.disabled = state.highlightAnalysisBusy;
    state.layout.toolHostEl.classList.toggle("is-busy", state.highlightAnalysisBusy);
    placeTools();
    for (const linkEl of state.layout.analyzerHelpLinkEls) {
      linkEl.href = `${state.workbenchPageRoutes.docs}?doc=${ANALYZER_HELP_DOC_ID}`;
    }
    renderHighlightMacroControls(state, text, callbacks);
    renderRenderingEnvironmentControls(state, text, callbacks);
    renderAnalysisBridgeControls(state, text, callbacks);
  };

  const mountToolViews = () => {
    const refreshAnalyzer = () => {
      callbacks.onRefreshContextCatalog();
      callbacks.onRefreshAnalyzer();
    };
    const toolDefs: Array<Omit<ToolDef, "home"> & { icon: Parameters<typeof replaceLayoutIcon>[1] }> = [
      {
        id: "analyzer",
        contentEl: state.layout.highlightSettingsPanelAnalyzerEl,
        titleKey: "layout.analyzerPanel.title",
        subtitleKey: "layout.analyzerPanel.subtitle",
        icon: ScanSearch as Parameters<typeof replaceLayoutIcon>[1],
        onShow: refreshAnalyzer,
      },
      {
        id: "display",
        contentEl: state.layout.highlightSettingsPanelGeneralEl,
        titleKey: "layout.toolPanel.display.title",
        subtitleKey: "layout.toolPanel.display.subtitle",
        icon: SlidersHorizontal as Parameters<typeof replaceLayoutIcon>[1],
      },
    ];
    tools = toolDefs.map(({ icon: _icon, ...def }) => {
      const home = document.createComment(`ide-tool-home:${def.id}`);
      def.contentEl.before(home);
      return { ...def, home };
    });
    // Tools read the open file: only code pages have them.
    const onCodePage = () => state.layout.mainEl.dataset.idePageMode === "code";
    for (const def of toolDefs) {
      state.sideViews.register({
        id: def.id,
        group: "tools",
        icon: def.icon,
        label: () => text(state, def.titleKey),
        element: state.layout.toolHostEl,
        isAvailable: onCodePage,
        onShow: () => {
          placeTools();
          def.onShow?.();
        },
      });
    }
    state.sideViews.onChange(() => placeTools());
    placeTools();
  };

  const registerUiBindings = () => {
    mountToolViews();
    state.layout.highlightSettingsMacroSearchInputEl.addEventListener("input", (event) => {
      event.stopPropagation();
      state.highlightMacroSearchQuery = state.layout.highlightSettingsMacroSearchInputEl.value;
      syncUi();
    });

    for (const rangeToggle of state.layout.inactiveRangeToggleEls) {
      rangeToggle.addEventListener("click", (event) => {
        event.stopPropagation();
        void callbacks.onToggleInactiveDimming();
      });
    }

    for (const button of state.layout.inactiveDimStrengthButtonEls) {
      const strength = INACTIVE_DIM_STRENGTHS.find((value) => value === button.dataset.ideInactiveDimStrength);
      if (!strength) continue;
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        callbacks.onChangeInactiveDimStrength(strength);
      });
    }

    state.layout.lineWrapToggleEl.addEventListener("click", (event) => {
      event.stopPropagation();
      void callbacks.onToggleLineWrap();
    });

    state.layout.highlightSettingsRuntimeTraceToggleEl.addEventListener("click", (event) => {
      event.stopPropagation();
      void callbacks.onToggleRuntimeTrace();
    });





    state.layout.highlightSettingsClearRecentHistoryEl.addEventListener("click", (event) => {
      event.stopPropagation();
      void callbacks.onClearRecentHistory();
    });

    for (const button of state.layout.highlightSettingsResetButtonEls) {
      const scopes = settingsResetScopesOf(button.dataset.ideHighlightSettingsReset);
      if (!scopes) continue;
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        void callbacks.onResetSettings(scopes, { confirm: button.dataset.ideHighlightSettingsReset === "all" });
      });
    }

    state.layout.highlightSettingsResetWorkspaceEl.addEventListener("click", (event) => {
      event.stopPropagation();
      void callbacks.onResetWorkspaceData();
    });

    state.layout.highlightSettingsPresetSelectEl.addEventListener("change", (event) => {
      event.stopPropagation();
      const nextPresetId = state.layout.highlightSettingsPresetSelectEl.value as import("../highlight-macro-controls").HighlightMacroPresetId;
      if (nextPresetId === "custom") {
        syncUi();
        return;
      }
      void callbacks.onApplyHighlightMacroPreset(nextPresetId);
    });

    state.layout.highlightSettingsExportEl.addEventListener("click", (event) => {
      event.stopPropagation();
      void callbacks.onExportHighlightMacroSettings();
    });

    state.layout.highlightSettingsImportEl.addEventListener("click", (event) => {
      event.stopPropagation();
      state.layout.highlightSettingsImportInputEl.click();
    });

    state.layout.highlightSettingsImportInputEl.addEventListener("change", () => {
      const file = state.layout.highlightSettingsImportInputEl.files?.[0] || null;
      state.layout.highlightSettingsImportInputEl.value = "";
      void callbacks.onImportHighlightMacroSettings(file);
    });

    state.layout.highlightSettingsBridgeHostSelectEl.addEventListener("change", (event) => {
      event.stopPropagation();
      const nextHostFileId = state.layout.highlightSettingsBridgeHostSelectEl.value || null;
      void callbacks.onSelectBridgeHost(nextHostFileId);
    });

    state.layout.highlightSettingsBridgeProgramSelectEl.addEventListener("change", (event) => {
      event.stopPropagation();
      void callbacks.onSelectBridgePass(parsePassOptionValue(state.layout.highlightSettingsBridgeProgramSelectEl.value || ""));
    });


    state.layout.highlightSettingsBridgeResetEl.addEventListener("click", (event) => {
      event.stopPropagation();
      void callbacks.onResetBridge();
    });

  };

  return {
    syncUi,
    registerUiBindings,
  };
}
