import {
  detectHighlightMacroPresetId,
  HIGHLIGHT_EXTERNAL_MACRO_SCHEMA_VERSION,
  HIGHLIGHT_EXTERNAL_MACRO_STORAGE_KEY,
  isBuiltInHighlightMacro,
  normalizeMacroTokenList,
  type HighlightMacroPresetId,
  type PersistedHighlightMacroSettings,
} from "../highlight-macro-controls";
import type { RuntimeState } from "./runtime-state-types";

export function normalizeHighlightMacroSet(values: Iterable<unknown> | null | undefined): Set<string> {
  return new Set<string>(normalizeMacroTokenList(values));
}

export function getEnabledHighlightMacroList(state: RuntimeState): string[] {
  return normalizeMacroTokenList(state.highlightEnabledMacros);
}

export function syncHighlightMacroPresetId(state: RuntimeState): HighlightMacroPresetId {
  const presetId = detectHighlightMacroPresetId(state.highlightEnabledMacros);
  state.highlightMacroPresetId = presetId;
  return presetId;
}

export function rememberSavedCustomHighlightMacros(
  state: RuntimeState,
  values: Iterable<unknown> | null | undefined,
): void {
  for (const value of normalizeMacroTokenList(values)) {
    if (isBuiltInHighlightMacro(value)) continue;
    state.highlightSavedCustomMacros.add(value);
  }
}

export function serializeHighlightMacroSettings(state: RuntimeState): PersistedHighlightMacroSettings {
  return {
    schemaVersion: HIGHLIGHT_EXTERNAL_MACRO_SCHEMA_VERSION,
    selectedPresetId: syncHighlightMacroPresetId(state),
    enabledMacros: getEnabledHighlightMacroList(state),
    savedCustomMacros: normalizeMacroTokenList(state.highlightSavedCustomMacros),
  };
}

export function persistHighlightMacroSettings(state: RuntimeState): void {
  try {
    window.localStorage.setItem(
      HIGHLIGHT_EXTERNAL_MACRO_STORAGE_KEY,
      JSON.stringify(serializeHighlightMacroSettings(state)),
    );
  } catch {
    // Ignore storage failures; runtime state still applies for the current session.
  }
}
