import { isComputeShader } from "@clerin/shader-engine/unit/file-kind";
import { isAnalysisBridgeSettingsEmpty } from "./analysis-bridge-settings";
import type { AnalysisBridgeResolvedState, RuntimeState } from "./runtime-state-types";
import type { HighlightPreprocessUiCallbacks } from "./highlight-preprocess-ui-types";
import type { TextFn } from "./controller-types";

function replaceSelectOptions(
  selectEl: HTMLSelectElement,
  options: Array<{ value: string; label: string }>,
  nextValue: string,
): void {
  const renderKey = options.map((option) => `${option.value}:${option.label}`).join("|");
  if ((selectEl.dataset.renderKey || "") !== renderKey) {
    selectEl.replaceChildren();
    for (const option of options) {
      const optionEl = document.createElement("option");
      optionEl.value = option.value;
      optionEl.textContent = option.label;
      selectEl.appendChild(optionEl);
    }
    selectEl.dataset.renderKey = renderKey;
  }
  selectEl.value = options.some((option) => option.value === nextValue) ? nextValue : (options[0]?.value || "");
}

const passLabel = (resolved: AnalysisBridgeResolvedState, value: string | null): string =>
  resolved.passOptions.find((option) => option.value === value)?.label || "";

function buildBridgeSummaryText(
  state: RuntimeState,
  text: TextFn,
  resolved: AnalysisBridgeResolvedState | null,
): string {
  if (!state.documentState.currentFileId) {
    return text(state, "layout.highlightSettings.analyzer.summary.noFile");
  }
  if (!resolved) {
    return text(state, "layout.highlightSettings.analyzer.summary.loading");
  }
  if (!resolved.applicable) {
    if (resolved.readOnlyReason === "shaderlab") {
      return text(state, "layout.highlightSettings.analyzer.summary.shaderlab");
    }
    if (resolved.readOnlyReason === "unsupported") {
      return text(state, "layout.highlightSettings.analyzer.summary.unsupported");
    }
    if (resolved.readOnlyReason === "standalone") {
      return text(state, "layout.highlightSettings.analyzer.summary.standalone");
    }
    return text(state, "layout.highlightSettings.analyzer.summary.unavailable");
  }
  if (resolved.ownPasses) {
    const kernel = resolved.hostShaderFileId && isComputeShader(resolved.hostShaderFileId);
    return text(state, `layout.highlightSettings.analyzer.summary.${kernel ? "kernel" : "ownPasses"}`, { program: passLabel(resolved, resolved.activePass) });
  }
  const host = resolved.hostShaderDisplayPath || resolved.hostShaderFileId || "";
  if (!resolved.activePass) {
    return text(state, "layout.highlightSettings.analyzer.summary.noPass", { host });
  }
  return text(state, "layout.highlightSettings.analyzer.summary.bound", {
    host,
    program: passLabel(resolved, resolved.activePass),
  });
}

export function renderAnalysisBridgeControls(
  state: RuntimeState,
  text: TextFn,
  callbacks: HighlightPreprocessUiCallbacks,
): void {
  const resolved = callbacks.getResolvedBridgeState();
  const summaryEl = state.layout.highlightSettingsBridgeSummaryEl;
  const hostSelectEl = state.layout.highlightSettingsBridgeHostSelectEl;
  const programSelectEl = state.layout.highlightSettingsBridgeProgramSelectEl;
  const resetEl = state.layout.highlightSettingsBridgeResetEl;
  const disabled = state.highlightAnalysisBusy || !resolved || !resolved.applicable;

  summaryEl.textContent = buildBridgeSummaryText(state, text, resolved);

  replaceSelectOptions(
    hostSelectEl,
    (resolved?.applicable ? resolved.hostCandidates : []).map((option) => ({ value: option.fileId, label: option.displayPath })),
    resolved?.hostShaderFileId || "",
  );
  // The host of a .shader or a compute shader is itself.
  hostSelectEl.disabled = disabled || !!resolved?.ownPasses;

  // The first entry follows the auto pass; a stored pass that no longer
  // includes the file shows as auto too (the analysis falls back to it).
  const chosen = resolved?.settings.hostPass ? `${resolved.settings.hostPass.subShader}.${resolved.settings.hostPass.pass}` : "";
  const hasPassChoices = !disabled && !!resolved && resolved.passOptions.length > 0;
  const passOptions = !hasPassChoices
    ? [{ value: "", label: text(state, "layout.highlightSettings.analyzer.program.none") }]
    : [
        { value: "", label: text(state, "layout.highlightSettings.analyzer.program.autoValue", { program: passLabel(resolved, resolved.autoPass) }) },
        ...resolved.passOptions,
      ];
  replaceSelectOptions(programSelectEl, passOptions, chosen && chosen === resolved?.activePass ? chosen : "");
  programSelectEl.disabled = !hasPassChoices;

  resetEl.disabled = disabled || isAnalysisBridgeSettingsEmpty(resolved?.settings);
}
