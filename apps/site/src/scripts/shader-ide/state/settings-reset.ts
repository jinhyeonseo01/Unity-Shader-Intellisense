// The groups of the settings reset (settings panel). "all" resets every
// group; workspace data, recent history and the Debug switch have their own
// controls and are never part of it.
// - editor: inactive dimming, line wrap, code zoom (both widths), panel widths
// - keywords: material preset, rendering environment, added keywords
// - shaderPass: the shader and pass chosen for every file
export const SETTINGS_RESET_SCOPES = ["editor", "keywords", "shaderPass"] as const;

export type SettingsResetScope = (typeof SETTINGS_RESET_SCOPES)[number];

/** The groups a reset button names (`data-ide-highlight-settings-reset`), or null for an unknown value. */
export function settingsResetScopesOf(value: string | undefined): SettingsResetScope[] | null {
  if (value === "all") return [...SETTINGS_RESET_SCOPES];
  return SETTINGS_RESET_SCOPES.find((scope) => scope === value) ? [value as SettingsResetScope] : null;
}
