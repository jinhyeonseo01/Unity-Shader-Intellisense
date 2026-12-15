import { listVirtualWorkspaceSupportedExtensions } from "../state/virtual-workspace-state";

// Editor zoom (2026-12-01): phones start smaller and may go smaller, so more
// of a line fits. The buttons, Ctrl+wheel, the shortcuts and a pinch on a
// phone share one zoom; the buttons step along the presets.
export const DEFAULT_EDITOR_ZOOM_PERCENT = 100;
export const NARROW_DEFAULT_EDITOR_ZOOM_PERCENT = 50;
export const EDITOR_ZOOM_PRESETS = [25, 35, 50, 65, 75, 85, 100, 110, 125, 150, 175, 200] as const;
export const MIN_EDITOR_ZOOM_PERCENT = 50;
export const NARROW_MIN_EDITOR_ZOOM_PERCENT = EDITOR_ZOOM_PRESETS[0];
export const MAX_EDITOR_ZOOM_PERCENT = EDITOR_ZOOM_PRESETS[EDITOR_ZOOM_PRESETS.length - 1];
export const DEFAULT_EDITOR_FONT_SIZE_PX = 13;
// Wide screens never draw code below 8px; narrow screens go down to the zoom itself.
export const MIN_EDITOR_FONT_SIZE_PX = 8;
// Monaco clamps its `fontSize` option to 6px or more.
export const MONACO_MIN_FONT_SIZE_PX = 6;
export const CODE_VIEWER_TAB_SIZE = 2;
export const WORKSPACE_EDITOR_TAB_SIZE = 4;

export const EDITOR_ZOOM_STORAGE_KEY = "shader-ide.editor.zoomPercent.v2";
// Narrow screens keep their own zoom, so a desktop choice does not follow to a phone.
export const EDITOR_ZOOM_NARROW_STORAGE_KEY = "shader-ide.editor.zoomPercent.narrow.v1";
// "Dim inactive code": one user setting drives both
// the symbol colors (semantic `.inactive`) and the line fade (range decoration).
export const INACTIVE_DIM_STORAGE_KEY = "shader-ide.editor.dimInactive.v1";
export const ANALYSIS_BRIDGE_SETTINGS_STORAGE_KEY_PREFIX = "shader-ide.analysisBridgeSettings.v1:";
export const DEFAULT_INACTIVE_DIMMING = true;
// How far the dimmed code fades: the root's `data-inactive-dim-strength`
// picks the opacity in shader-ide.css. "medium" is the original look.
export const INACTIVE_DIM_STRENGTH_STORAGE_KEY = "shader-ide.editor.dimStrength.v1";
export const INACTIVE_DIM_STRENGTHS = ["light", "medium", "strong"] as const;
export type InactiveDimStrength = (typeof INACTIVE_DIM_STRENGTHS)[number];
export const DEFAULT_INACTIVE_DIM_STRENGTH: InactiveDimStrength = "medium";
// Long lines wrap at the editor width instead of scrolling sideways.
export const LINE_WRAP_STORAGE_KEY = "shader-ide.editor.lineWrap.v1";
export const DEFAULT_LINE_WRAP = false;
export const WORKSPACE_FILE_EXTENSIONS = listVirtualWorkspaceSupportedExtensions();
export const WORKSPACE_IMPORT_EXTENSIONS = new Set<string>(WORKSPACE_FILE_EXTENSIONS);
export const DEFINITION_NAV_COMMAND_IDS = [
  "editor.action.revealDefinition",
  "editor.action.revealDefinitionAside",
  "editor.action.revealDeclaration",
  "editor.action.revealDeclarationAside",
  "editor.action.goToDeclaration",
  "editor.action.openDeclarationToTheSide",
] as const;
// The definition location in a hover is a link that runs this command with the
// hovered position, so a phone (no F12, no Ctrl+click) can follow it too.
export const HOVER_GO_TO_DEFINITION_COMMAND_ID = "shaderIde.hoverGoToDefinition";
export const PROJECT_SYMBOL_HYDRATION_IDLE_TIMEOUT_MS = 3000;
export const PROJECT_SYMBOL_HYDRATION_DELAY_FALLBACK_MS = 1200;
export const PREPROCESS_TASK_PRIORITY_BACKGROUND = 10;
export const PREPROCESS_TASK_PRIORITY_USER_VISIBLE = 20;
