import type { AnalysisBridgeSettings, RuntimeState } from "./runtime-state-types";

function normalizePassId(value: unknown): AnalysisBridgeSettings["hostPass"] {
  const pass = value as { subShader?: unknown; pass?: unknown } | null | undefined;
  return Number.isInteger(pass?.subShader) && Number.isInteger(pass?.pass)
    ? { subShader: Number(pass!.subShader), pass: Number(pass!.pass) }
    : null;
}

export function normalizeAnalysisBridgeSettings(
  settings: Partial<AnalysisBridgeSettings> | null | undefined,
): AnalysisBridgeSettings {
  const hostShaderFileId = String(settings?.hostShaderFileId || "").trim() || null;
  return {
    hostShaderFileId,
    // A pass belongs to a chosen shader.
    hostPass: hostShaderFileId ? normalizePassId(settings?.hostPass) : null,
  };
}

/** The index's host shader and its auto pass. */
export function createDefaultAnalysisBridgeSettings(): AnalysisBridgeSettings {
  return { hostShaderFileId: null, hostPass: null };
}

export function isAnalysisBridgeSettingsEmpty(
  settings: Partial<AnalysisBridgeSettings> | AnalysisBridgeSettings | null | undefined,
): boolean {
  const normalized = normalizeAnalysisBridgeSettings(settings);
  return normalized.hostShaderFileId === null && normalized.hostPass === null;
}

export function resolveAnalysisBridgeSettings(
  state: Pick<RuntimeState, "analysisBridgeSettingsByFileId">,
  fileId: string,
): AnalysisBridgeSettings {
  return normalizeAnalysisBridgeSettings(
    state.analysisBridgeSettingsByFileId.get(fileId) || createDefaultAnalysisBridgeSettings(),
  );
}
