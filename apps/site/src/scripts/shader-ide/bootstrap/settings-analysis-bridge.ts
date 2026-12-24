import { ANALYSIS_BRIDGE_SETTINGS_STORAGE_KEY_PREFIX } from "./constants";
import type { AnalysisBridgeSettings } from "./runtime-state-types";
import {
  isAnalysisBridgeSettingsEmpty,
  normalizeAnalysisBridgeSettings,
} from "./analysis-bridge-settings";

// Version 3 stores a pass by its SubShader and pass index; settings stored by
// an older version (a program block line) are dropped.
type PersistedAnalysisBridgeSettings = {
  schemaVersion: 3;
  files: Record<string, Partial<AnalysisBridgeSettings>>;
};

export function buildAnalysisBridgeStorageKey(versionDir: string): string {
  return `${ANALYSIS_BRIDGE_SETTINGS_STORAGE_KEY_PREFIX}${String(versionDir || "")}`;
}

export function readStoredAnalysisBridgeSettings(
  versionDir: string,
): Map<string, AnalysisBridgeSettings> {
  try {
    const raw = window.localStorage.getItem(buildAnalysisBridgeStorageKey(versionDir));
    if (!raw) {
      return new Map();
    }
    const parsed = JSON.parse(raw) as PersistedAnalysisBridgeSettings | null;
    if (parsed?.schemaVersion !== 3) {
      return new Map();
    }
    const files = parsed.files && typeof parsed.files === "object" ? parsed.files : {};
    const out = new Map<string, AnalysisBridgeSettings>();
    for (const [fileId, value] of Object.entries(files)) {
      const normalizedFileId = String(fileId || "").trim();
      if (!normalizedFileId) continue;
      const normalized = normalizeAnalysisBridgeSettings(value);
      if (isAnalysisBridgeSettingsEmpty(normalized)) {
        continue;
      }
      out.set(normalizedFileId, normalized);
    }
    return out;
  } catch {
    return new Map();
  }
}

export function persistAnalysisBridgeSettings(
  versionDir: string,
  settingsByFileId: Map<string, AnalysisBridgeSettings>,
): void {
  const files: PersistedAnalysisBridgeSettings["files"] = {};
  for (const [fileId, settings] of settingsByFileId) {
    const normalizedFileId = String(fileId || "").trim();
    if (!normalizedFileId) continue;
    const normalized = normalizeAnalysisBridgeSettings(settings);
    if (isAnalysisBridgeSettingsEmpty(normalized)) {
      continue;
    }
    files[normalizedFileId] = normalized;
  }
  try {
    window.localStorage.setItem(
      buildAnalysisBridgeStorageKey(versionDir),
      JSON.stringify({
        schemaVersion: 3,
        files,
      } satisfies PersistedAnalysisBridgeSettings),
    );
  } catch {
    // Ignore storage failures; runtime state still updates for the current session.
  }
}
