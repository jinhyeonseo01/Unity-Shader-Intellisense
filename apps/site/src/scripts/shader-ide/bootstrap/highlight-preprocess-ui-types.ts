// What the parts of the settings panel (highlight-preprocess-ui*.ts) ask their controller to do.
import type { PassId } from "@clerin/shader-engine/unit/unity-pass-unit";
import type { HighlightMacroPresetId } from "../highlight-macro-controls";
import type { SettingsResetScope } from "../state/settings-reset";
import type { InactiveDimStrength } from "./constants";
import type { RenderingEnvironmentState } from "./rendering-environment-state";
import type { AnalysisBridgeResolvedState } from "./runtime-state-types";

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
  onApplyHighlightMacroPreset: (presetId: Exclude<HighlightMacroPresetId, "custom">) => void | Promise<void>;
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
