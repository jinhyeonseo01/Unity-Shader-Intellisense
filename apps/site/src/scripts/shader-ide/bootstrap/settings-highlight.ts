import {
  DEFAULT_INACTIVE_DIMMING,
  INACTIVE_DIM_STORAGE_KEY,
  DEFAULT_INACTIVE_DIM_STRENGTH,
  INACTIVE_DIM_STRENGTH_STORAGE_KEY,
  INACTIVE_DIM_STRENGTHS,
  type InactiveDimStrength,
} from "./constants";
import {
  DEFAULT_HIGHLIGHT_MACRO_PRESET_ID,
  detectHighlightMacroPresetId,
  HIGHLIGHT_EXTERNAL_MACRO_SCHEMA_VERSION,
  HIGHLIGHT_EXTERNAL_MACRO_STORAGE_KEY,
  getHighlightPresetDescriptor,
  isBuiltInHighlightMacro,
  LEGACY_NON_KEYWORD_MACROS,
  normalizeMacroTokenList,
  resolveHighlightPresetMacros,
  type HighlightMacroPresetId,
  type PersistedHighlightMacroSettings,
} from "../highlight-macro-controls";
import { parseCollapsedDataset } from "../state/ui-state";
import type { StoredHighlightMacroSettings } from "./runtime-state-types";
import { normalizeHighlightMacroSet } from "./highlight-macro-state";

function createDefaultHighlightMacroSettings(): StoredHighlightMacroSettings {
  const defaultMacros = resolveHighlightPresetMacros(DEFAULT_HIGHLIGHT_MACRO_PRESET_ID);
  return {
    presetId: DEFAULT_HIGHLIGHT_MACRO_PRESET_ID,
    enabledMacros: new Set<string>(defaultMacros),
    savedCustomMacros: new Set<string>(),
  };
}

export function readStoredHighlightMacroSettings(): StoredHighlightMacroSettings {
  try {
    const raw = window.localStorage.getItem(HIGHLIGHT_EXTERNAL_MACRO_STORAGE_KEY);
    if (!raw) {
      return createDefaultHighlightMacroSettings();
    }
    const parsed = JSON.parse(raw) as Partial<PersistedHighlightMacroSettings> | null;
    const schemaVersion = Number(parsed?.schemaVersion || 0);
    // Schema 2 presets carried platform defines and conflicting options of one
    // keyword group: a stored preset takes its current definition, and names
    // that are not keywords are dropped.
    if (schemaVersion > 0 && schemaVersion < 3) {
      const storedPresetId = String(parsed?.selectedPresetId || "") as HighlightMacroPresetId;
      // "default-engine" (platform defines only, removed) -> the default preset
      if (String(storedPresetId) === "default-engine") return createDefaultHighlightMacroSettings();
      const stored = getHighlightPresetDescriptor(storedPresetId);
      if (stored) {
        return {
          presetId: stored.presetId,
          enabledMacros: new Set(resolveHighlightPresetMacros(stored.presetId)),
          savedCustomMacros: new Set(normalizeMacroTokenList(parsed?.savedCustomMacros || [])
            .filter((name) => !isBuiltInHighlightMacro(name) && !LEGACY_NON_KEYWORD_MACROS.has(name))),
        };
      }
    }
    const isKeyword = (name: unknown) => !LEGACY_NON_KEYWORD_MACROS.has(String(name));
    const enabledMacros = normalizeHighlightMacroSet((parsed?.enabledMacros || []).filter(isKeyword));
    const savedCustomMacros = normalizeMacroTokenList([
      ...(parsed?.savedCustomMacros || []).filter(isKeyword),
      ...enabledMacros,
    ]);
    const detectedPresetId = detectHighlightMacroPresetId(enabledMacros);
    const shouldMigrateLegacyEmptyState = schemaVersion > 0
      && schemaVersion < HIGHLIGHT_EXTERNAL_MACRO_SCHEMA_VERSION
      && enabledMacros.size === 0
      && savedCustomMacros.length === 0;
    if (shouldMigrateLegacyEmptyState) {
      return createDefaultHighlightMacroSettings();
    }
    return {
      presetId: detectedPresetId,
      enabledMacros,
      savedCustomMacros: new Set(
        [...savedCustomMacros].filter((name) => !isBuiltInHighlightMacro(name)),
      ),
    };
  } catch {
    return createDefaultHighlightMacroSettings();
  }
}

export function readInactiveDimmingEnabled(): boolean {
  try {
    return parseCollapsedDataset(window.localStorage.getItem(INACTIVE_DIM_STORAGE_KEY), DEFAULT_INACTIVE_DIMMING);
  } catch {
    return DEFAULT_INACTIVE_DIMMING;
  }
}

export function persistInactiveDimmingEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(INACTIVE_DIM_STORAGE_KEY, enabled ? "true" : "false");
  } catch {
    // Ignore storage failures; runtime state still updates for the current session.
  }
}

/** The stored strength, or the default for a missing or unknown value. */
export function readInactiveDimStrength(): InactiveDimStrength {
  try {
    const stored = window.localStorage.getItem(INACTIVE_DIM_STRENGTH_STORAGE_KEY);
    return INACTIVE_DIM_STRENGTHS.find((strength) => strength === stored) ?? DEFAULT_INACTIVE_DIM_STRENGTH;
  } catch {
    return DEFAULT_INACTIVE_DIM_STRENGTH;
  }
}

export function persistInactiveDimStrength(strength: InactiveDimStrength): void {
  try {
    window.localStorage.setItem(INACTIVE_DIM_STRENGTH_STORAGE_KEY, strength);
  } catch {
    // Ignore storage failures; runtime state still updates for the current session.
  }
}
