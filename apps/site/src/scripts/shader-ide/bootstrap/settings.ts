import type { AnalysisBridgeSettings, StoredHighlightMacroSettings } from "./runtime-state-types";
import {
  clearStoredEditorZoomPercents,
  defaultEditorZoomPercent,
  loadStoredEditorZoomPercent,
  minEditorZoomPercent,
  normalizeEditorZoomPercent,
  editorFontFromZoomPercent,
  persistLineWrapEnabled,
  readLineWrapEnabled,
  storeEditorZoomPercent,
} from "./settings-editor";
import {
  persistAnalysisBridgeSettings,
  readStoredAnalysisBridgeSettings,
} from "./settings-analysis-bridge";
import { isRuntimeTraceEnabled } from "../runtime-trace";
import {
  persistInactiveDimStrength,
  persistInactiveDimmingEnabled,
  readInactiveDimStrength,
  readInactiveDimmingEnabled,
  readStoredHighlightMacroSettings,
} from "./settings-highlight";
import type { InactiveDimStrength } from "./constants";

export type BootstrapSettings = {
  runtimeTraceEnabled: boolean;
  inactiveDimmingEnabled: boolean;
  inactiveDimStrength: InactiveDimStrength;
  lineWrapEnabled: boolean;
  storedHighlightMacroSettings: StoredHighlightMacroSettings;
  storedAnalysisBridgeSettings: Map<string, AnalysisBridgeSettings>;
  initialZoomPercent: number;
};

export {
  clearStoredEditorZoomPercents,
  defaultEditorZoomPercent,
  editorFontFromZoomPercent,
  loadStoredEditorZoomPercent,
  minEditorZoomPercent,
  normalizeEditorZoomPercent,
  persistAnalysisBridgeSettings,
  persistInactiveDimStrength,
  persistInactiveDimmingEnabled,
  persistLineWrapEnabled,
  readStoredAnalysisBridgeSettings,
  readStoredHighlightMacroSettings,
  storeEditorZoomPercent,
};

export function resolveBootstrapSettings(root: HTMLElement): BootstrapSettings {
  const versionDir = String(root.dataset.ideVersionDir || "").trim();
  return {
    runtimeTraceEnabled: isRuntimeTraceEnabled(),
    inactiveDimmingEnabled: readInactiveDimmingEnabled(),
    inactiveDimStrength: readInactiveDimStrength(),
    lineWrapEnabled: readLineWrapEnabled(),
    storedHighlightMacroSettings: readStoredHighlightMacroSettings(),
    storedAnalysisBridgeSettings: readStoredAnalysisBridgeSettings(versionDir),
    initialZoomPercent: loadStoredEditorZoomPercent(),
  };
}
