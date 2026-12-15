import type {
  ViewerFilePayload,
  ViewerManifest,
} from "../types";
import type { FileView } from "../../../analysis-core/services/file-view";
import type { KeywordContextGroup } from "../../../analysis-core/language-service/language-service";
import type { PassId } from "./index-v5-bridge";
import type { SideViewController } from "../ui/side-views";
import type { SemanticToken } from "../../../analysis-core/services/semantic-tokens";
import type { UnityLanguageCatalog } from "../language/catalog";
import type { ViewerLocale } from "../i18n";
import type { HighlightMacroPresetId } from "../highlight-macro-controls";
import type { RenderingEnvironmentState } from "./rendering-environment-state";
import type { InactiveDimStrength } from "./constants";
import { createDocumentState } from "../state/document-state";
import { createInitialUiState } from "../state/ui-state";
import {
  createInitialWorkbenchState,
  type ViewerWorkbenchPageId,
} from "../state/workbench-state";
import type { ViewerTabCursor } from "../state/session-storage";
import {
  type VirtualWorkspaceState,
} from "../state/virtual-workspace-state";
import type { VirtualWorkspaceEntryKey } from "../state/workspace-selection-state";
import type { SymbolIndexQueryCache } from "../index/symbol-index-query";
import { mountViewerLayout } from "../ui/layout";
import type { ViewerIndexSymbolEntry } from "../ui/symbol-index-page";
import type { ViewerHelpCatalog, ViewerHelpDoc } from "../docs/help-doc-types";
import type { ViewerDocsTocEntry } from "../docs/toc";
import type { WorkspaceClipboard } from "../workspace/context-menu";
import type { WorkspaceInlineEdit } from "../ui/virtual-workspace-panel";
import type { QuickStartGroup } from "./quick-start";

export type MonacoLike = typeof import("monaco-editor");
/** The IDE's one code editor. */
export type MonacoEditor = import("monaco-editor").editor.IStandaloneCodeEditor;
/** A text model the editor shows (one per open file). */
export type MonacoModel = import("monaco-editor").editor.ITextModel;
export type MonacoUri = import("monaco-editor").Uri;

export type MonacoEventEmitter<T> = {
  event: (
    listener: (event: T) => void,
    thisArgs?: unknown,
    disposables?: Array<{ dispose: () => void }>,
  ) => { dispose: () => void };
  fire: (event: T) => void;
};

export type RuntimeModelState = {
  byFileId: Map<string, MonacoModel>;
  fileIdByUri: Map<string, string>;
  versionByFileId: Map<string, number>;
};

export type ViewerNavigationEntry = {
  fileId: string;
  line: number;
  col: number;
};

export type ViewerLocaleRouteMap = Record<
  ViewerLocale,
  Record<ViewerWorkbenchPageId, string>
>;

export type ProjectSnapshotId = string;
export type SemanticEnvironmentFlavor = "provisional" | "stable";
export type ViewerEmbedSurface = "none" | "code";
export type ViewerEmbedMode = "readonly" | "editable";
export type ViewerEmbedLineRange = {
  startLine: number;
  endLine: number;
};

export type DocumentSignature = {
  fileId: string;
  docVersion: number;
};

export type SemanticEnvironmentSignature = DocumentSignature & {
  analysisKey: string;
  projectSnapshotId: ProjectSnapshotId | null;
  flavor: SemanticEnvironmentFlavor;
  key: string;
};


export type AnalysisBridgeSettings = {
  hostShaderFileId: string | null; // null: the index's host shader
  hostPass: PassId | null; // null: the auto pass of the host shader
};

export type AnalysisBridgeOption = {
  fileId: string;
  displayPath: string;
};

export type AnalysisBridgePassOption = {
  value: string; // `subShader.pass`
  label: string;
};

export type AnalysisBridgeResolvedState = {
  ownerFileId: string;
  applicable: boolean;
  // standalone: no host pass analyzes the file (a workspace file, a header no pass includes).
  // shaderlab: a .shader without a pass that has a program.
  readOnlyReason: "missing" | "shaderlab" | "unsupported" | "standalone" | null;
  // A .shader is its own host: the pass is the one its shared code shows as.
  ownPasses: boolean;
  settings: AnalysisBridgeSettings;
  hostCandidates: AnalysisBridgeOption[];
  hostShaderFileId: string | null; // the shader in use
  hostShaderDisplayPath: string | null;
  passOptions: AnalysisBridgePassOption[]; // its passes that include the file
  autoPass: string | null;
  activePass: string | null; // null: none of its passes includes the file
};

export type StoredHighlightMacroSettings = {
  presetId: HighlightMacroPresetId;
  enabledMacros: Set<string>;
  savedCustomMacros: Set<string>;
};

export type RuntimeState = {
  root: HTMLElement;
  monaco: MonacoLike;
  editor: MonacoEditor;
  locale: ViewerLocale;
  embedSurface: ViewerEmbedSurface;
  embedMode: ViewerEmbedMode;
  embedLineRange: ViewerEmbedLineRange | null;
  localeRoutes: ViewerLocaleRouteMap;
  workbenchPageRoutes: Record<ViewerWorkbenchPageId, string>;
  helpCatalog: ViewerHelpCatalog;
  helpDocsById: Map<string, ViewerHelpDoc>;
  activeHelpDocId: string | null;
  manifest: ViewerManifest;
  catalog: UnityLanguageCatalog;
  layout: ReturnType<typeof mountViewerLayout>;
  sideViews: SideViewController;
  documentState: ReturnType<typeof createDocumentState>;
  uiState: ReturnType<typeof createInitialUiState>;
  workbenchState: ReturnType<typeof createInitialWorkbenchState>;
  modelState: RuntimeModelState;
  filePayloadPromises: Map<string, Promise<ViewerFilePayload>>;
  updateTimers: Map<string, number>;
  updateInFlightByFileId: Map<string, Promise<void>>;
  includeTargetsBySource: Map<string, Set<string>>;
  baseIncludeGraph: ViewerManifest["includeGraph"];
  virtualWorkspace: VirtualWorkspaceState;
  virtualIncludeEdgesBySource: Map<string, ViewerManifest["includeGraph"]>;
  projectSymbolsReady: boolean;
  projectSymbolsFailed: boolean;
  projectSymbolHydrationInFlight: boolean;
  projectSymbolCount: number;
  projectIndexEntries: ViewerIndexSymbolEntry[];
  indexQueryCache: SymbolIndexQueryCache;
  indexKindOptions: string[];
  indexKindOptionsRenderKey: string;
  indexQuery: string;
  indexKindFilter: string;
  /** Index package and file type chips; empty = all. */
  indexPackageFilter: string[];
  indexTypeFilter: string[];
  projectSemanticSnapshotId: ProjectSnapshotId | null;
  semanticTokensDidChange: MonacoEventEmitter<void>;
  runtimeTraceEnabled: boolean;
  /** "Dim inactive code": the symbol colors and the line fade together. */
  inactiveDimmingEnabled: boolean;
  inactiveDimStrength: InactiveDimStrength;
  lineWrapEnabled: boolean;
  highlightMacroSearchQuery: string;
  highlightMacroPresetId: HighlightMacroPresetId;
  highlightEnabledMacros: Set<string>;
  // Platform, URP settings, scene assumptions, engine settings, overrides.
  renderingEnvironment: RenderingEnvironmentState;
  highlightSavedCustomMacros: Set<string>;
  highlightContextMacros: string[];
  highlightContextSourceFileIds: string[];
  highlightContextGroups: KeywordContextGroup[];
  analysisBridgeSettingsByFileId: Map<string, AnalysisBridgeSettings>;
  analysisBridgeResolvedStateByFileId: Map<string, AnalysisBridgeResolvedState>;
  highlightAnalysisBusy: boolean;
  fileViewByFileId: Map<string, ViewerAppliedFileView>;
  inactiveBranchRangeDecorationIdsByFileId: Map<string, string[]>;
  codeZoomPercent: number;
  navBack: ViewerNavigationEntry[];
  navForward: ViewerNavigationEntry[];
  currentNav: ViewerNavigationEntry | null;
  tabCursorByFileId: Map<string, ViewerTabCursor>;
  workspaceClipboard: WorkspaceClipboard | null;
  workspaceInlineEdit: WorkspaceInlineEdit | null;
  workspaceSelectedEntryKeys: Set<VirtualWorkspaceEntryKey>;
  workspaceSelectionAnchorKey: VirtualWorkspaceEntryKey | null;
  workspaceEditModeInitialized: boolean;
  quickStartGroups: QuickStartGroup[];
  graphSelectedFileId: string | null;
  graphBootstrapped: boolean;
  graphBootstrapPromise: Promise<void> | null;
  docsTocEntries: ViewerDocsTocEntry[];
  docsTocActiveId: string | null;
  docsTocResizeObserver: ResizeObserver | null;
};

export type MonacoCommandService = {
  executeCommand: (commandId: string, ...args: unknown[]) => Promise<unknown>;
  __shaderIdeDefinitionBridgeInstalled?: boolean;
};

export type DefinitionNavigationSource =
  | "provider-definition"
  | "editor-keyboard"
  | "editor-mouse-modifier"
  | "editor-context-menu"
  | "hover-link";

export type CreateRuntimeStateArgs = {
  root: HTMLElement;
  /** Loaded from browser storage before the runtime starts (`loadVirtualWorkspaceState`). */
  virtualWorkspace: VirtualWorkspaceState;
  monaco: MonacoLike;
  editor: MonacoEditor;
  locale: ViewerLocale;
  embedSurface: ViewerEmbedSurface;
  embedMode: ViewerEmbedMode;
  embedLineRange: ViewerEmbedLineRange | null;
  localeRoutes: ViewerLocaleRouteMap;
  workbenchPageRoutes: Record<ViewerWorkbenchPageId, string>;
  helpCatalog: ViewerHelpCatalog;
  helpDocsById: Map<string, ViewerHelpDoc>;
  activeHelpDocId: string | null;
  manifest: ViewerManifest;
  catalog: UnityLanguageCatalog;
  layout: ReturnType<typeof mountViewerLayout>;
  routePageId: ViewerWorkbenchPageId;
  storedHighlightMacroSettings: StoredHighlightMacroSettings;
  storedAnalysisBridgeSettings: Map<string, AnalysisBridgeSettings>;
  runtimeTraceEnabled: boolean;
  inactiveDimmingEnabled: boolean;
  inactiveDimStrength: InactiveDimStrength;
  lineWrapEnabled: boolean;
  quickStartGroups: QuickStartGroup[];
  initialZoomPercent: number;
};

// A file's current view and the document version and profile it was made for.
export type ViewerAppliedFileView = {
  view: FileView;
  inactiveTokens: SemanticToken[]; // tokens of the view's inactive ranges, `inactive` modifier
  docVersion: number;
  profileKey: string; // index-v5-bridge profileKey(fileId): keywords and host
  source: "index" | "analysis";
  // Workspace files: diagnostics of the same analysis; package files: none.
  diagnostics: ViewerFileViewDiagnostic[];
};

export type ViewerFileViewDiagnostic = { severity: string; code: string; message: string; line: number; col: number; endLine: number; endCol: number };
