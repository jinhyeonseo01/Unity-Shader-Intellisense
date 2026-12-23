import { loadMonaco } from "../shared/monaco/monaco-loader";
import { indexFileEntries, indexIncludeGraph, onIndexProblem, retryIndexLoad, setProfileProvider, setWorkspaceSourceProvider } from "./bootstrap/index-v6-bridge";
import { mountActivityView, setActivityNotice } from "./viewer/activity";
import { profileKeywordTokens } from "./bootstrap/rendering-environment-state";
import { bindFilesSearchShortcut } from "./ui/files-panel";
import { bindIndexKeyboard } from "./ui/symbol-index-page";
import { applyStoredPanelWidths, mountPanelResizers } from "./ui/panel-resize";
import { applyInitialSideCollapse, defaultSideViewId } from "./ui/side-views";
import type { ViewerManifest } from "./types";
import { loadUnityLanguageCatalog } from "./language/catalog";
import { registerShaderLanguages } from "./language/monaco-languages";
import {
  buildFileStatusMessage,
} from "./viewer/loading-status";
import { getViewerText } from "./i18n";
import { loadUiText } from "../../i18n/ui";
import { parseViewerLocale } from "./bootstrap/routing-locale";
import type { ViewerTextParams } from "./i18n-types";
import {
  resolveViewerWorkbenchPageMode,
} from "./state/workbench-state";
import { mountViewerLayout } from "./ui/layout";
import { SIDE_PANEL_ICONS } from "./ui/layout-icons";
import { NARROW_LAYOUT_QUERY } from "./ui/narrow-layout";
import {
  registerDocsTocResizeObserver,
} from "./docs/toc";
import { refreshTopbarCounter } from "./ui/topbar-counter";
import {
  getVirtualFileById,
  listVirtualWorkspaceFiles,
  loadVirtualWorkspaceState,
} from "./state/virtual-workspace-state";
import { collectWorkspaceIncludeEdges } from "./state/workspace-include-edges";
import { createRuntimeIncludeResolver } from "./bootstrap/runtime-include-resolver";
import { traceRuntime, traceRuntimeError } from "./runtime-trace";
import { clearLegacyStorage } from "./state/legacy-storage-cleanup";
import { startTopics } from "@clerin/shader-engine/data/start-files";
import {
  CODE_VIEWER_TAB_SIZE,
  MAX_EDITOR_ZOOM_PERCENT,
  WORKSPACE_EDITOR_TAB_SIZE,
} from "./bootstrap/constants";
import {
  createRuntimeState,
  type RuntimeState,
} from "./bootstrap/runtime-state";
import {
  resolveBootstrapRouting,
} from "./bootstrap/routing";
import {
  clearStoredEditorZoomPercents,
  defaultEditorZoomPercent,
  editorFontFromZoomPercent,
  loadStoredEditorZoomPercent,
  minEditorZoomPercent,
  normalizeEditorZoomPercent,
  resolveBootstrapSettings,
  storeEditorZoomPercent,
} from "./bootstrap/settings";
import { rememberSavedCustomHighlightMacros } from "./bootstrap/highlight-macro-state";
import {
  createHighlightPreprocessController,
} from "./bootstrap/highlight-preprocess-controller";
import {
  createWorkbenchController,
  type WorkbenchController,
} from "./bootstrap/workbench-controller";
import { createWorkspaceDialogController } from "./bootstrap/workspace-dialog-controller";
import {
  createEditorDocumentController,
  type EditorDocumentController,
} from "./bootstrap/editor-document-controller";
import {
  createMonacoRegistrationController,
  type MonacoRegistrationController,
} from "./bootstrap/monaco-registration-controller";
import {
  createDocumentSourceController,
} from "./bootstrap/document-source-controller";
import {
  createModelLifecycleController,
  type ModelLifecycleController,
} from "./bootstrap/model-lifecycle-controller";
import {
  createProjectSymbolHydrationController,
} from "./bootstrap/project-symbol-hydration-controller";
import { getLiveModelForFile } from "./bootstrap/model-registry";
import { runBootstrapStartupFlow } from "./bootstrap/startup-flow";
const workbenchControllerByState = new WeakMap<RuntimeState, WorkbenchController>();

function requireWorkbenchController(state: RuntimeState): WorkbenchController {
  const controller = workbenchControllerByState.get(state);
  if (!controller) {
    throw new Error("Workbench controller has not been initialized.");
  }
  return controller;
}

function escapeHtml(value: string): string {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderBootstrapError(root: HTMLElement, reason: string): void {
  traceRuntimeError("bootstrap", "render-error", reason);
  root.innerHTML = `
    <main class="shader-viewer-ide-error-wrap">
      <p class="shader-viewer-error">Shader IDE bootstrap failed: ${escapeHtml(reason)}</p>
    </main>
  `;
}

function triggerFileDownload(fileName: string, content: string, mimeType = "text/plain;charset=utf-8"): void {
  traceRuntime("download", "trigger", {
    fileName,
    mimeType,
    contentLength: String(content || "").length,
  });
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 0);
}

function setStatus(state: RuntimeState, text: string): void {
  state.layout.toolbarStatusEl.textContent = text;
}

function text(
  state: RuntimeState,
  key: string,
  params?: Record<string, unknown>,
): string {
  const normalizedParams: ViewerTextParams | undefined = params
    ? Object.fromEntries(
        Object.entries(params)
          .filter(([, value]) => value !== undefined && value !== null)
          .map(([token, value]) => [
            token,
            typeof value === "number" || typeof value === "string" ? value : String(value),
          ]),
      ) as ViewerTextParams
    : undefined;
  return getViewerText(
    state.locale,
    key as Parameters<typeof getViewerText>[1],
    normalizedParams,
  );
}

function composeIncludeGraph(state: RuntimeState): ViewerManifest["includeGraph"] {
  const merged = [...state.baseIncludeGraph];
  for (const edges of state.virtualIncludeEdgesBySource.values()) {
    merged.push(...edges);
  }
  return merged;
}

function buildIncludeTargetsMap(
  includeGraph: ViewerManifest["includeGraph"],
): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  for (const edge of includeGraph) {
    const source = edge.sourceFileId || edge.fileId || "";
    const target = edge.target || "";
    if (!source || !target) continue;
    const set = map.get(source) || new Set<string>();
    set.add(target);
    map.set(source, set);
  }
  return map;
}

// Workspace includes resolve as the analysis worker resolves them (bootstrap/runtime-include-resolver.ts).
function rebuildVirtualIncludeEdgesForFile(state: RuntimeState, fileId: string): void {
  const file = getVirtualFileById(state.virtualWorkspace, fileId);
  if (!file) {
    state.virtualIncludeEdgesBySource.delete(fileId);
    return;
  }
  state.virtualIncludeEdgesBySource.set(fileId, collectWorkspaceIncludeEdges(file, createRuntimeIncludeResolver(state)));
}

function rebuildAllVirtualIncludeEdges(state: RuntimeState): void {
  state.virtualIncludeEdgesBySource.clear();
  const resolveInclude = createRuntimeIncludeResolver(state);
  for (const file of listVirtualWorkspaceFiles(state.virtualWorkspace)) {
    state.virtualIncludeEdgesBySource.set(file.fileId, collectWorkspaceIncludeEdges(file, resolveInclude));
  }
}

// Include targets per source file, from the package graph and the workspace's own includes.
function refreshIncludeTargets(state: RuntimeState): void {
  const includeGraph = composeIncludeGraph(state);
  state.includeTargetsBySource = buildIncludeTargetsMap(includeGraph);
}


function syncEditorZoomUi(state: RuntimeState): void {
  const resetTitle = text(state, "layout.zoom.reset.title", { percent: defaultEditorZoomPercent() });
  const resetAria = `${text(state, "layout.zoom.reset.aria")} (${state.codeZoomPercent}%)`;
  for (const zoom of state.layout.zoomControls) {
    zoom.valueEl.textContent = `${state.codeZoomPercent}%`;
    zoom.resetEl.title = resetTitle;
    zoom.resetEl.setAttribute("aria-label", resetAria);
    zoom.outEl.disabled = state.codeZoomPercent <= minEditorZoomPercent();
    zoom.inEl.disabled = state.codeZoomPercent >= MAX_EDITOR_ZOOM_PERCENT;
  }
}

function setEditorZoomPercent(
  state: RuntimeState,
  nextPercent: number,
  opts: { persist: boolean },
): void {
  const normalized = normalizeEditorZoomPercent(nextPercent);
  // The font is applied even for the same percent: the same zoom draws a
  // different font on each side of the narrow width (the 8px floor).
  const font = editorFontFromZoomPercent(normalized);
  state.monaco.editor.EditorZoom.setZoomLevel(font.zoomLevel);
  state.editor.updateOptions({ fontSize: font.fontSize });
  if (normalized === state.codeZoomPercent) {
    syncEditorZoomUi(state);
    return;
  }
  state.codeZoomPercent = normalized;
  if (opts.persist) {
    storeEditorZoomPercent(normalized);
  }
  syncEditorZoomUi(state);
}

function applyEditorModeState(state: RuntimeState, announce = false): void {
  const workbenchController = requireWorkbenchController(state);
  const isEditWorkspacePage = workbenchController.isEditWorkspacePageActive();
  const canToggleMode = isEditWorkspacePage && workbenchController.isCurrentFileLocalizableVirtual();
  const wantsEditMode = canToggleMode && state.uiState.isEditable;
  const editable = wantsEditMode;
  const diagnosticsEnabled = isEditWorkspacePage && state.uiState.isEditable;
  const isDocsMode = resolveViewerWorkbenchPageMode(state.workbenchState.activePageId).isDocsSurface;
  const tabSize = isEditWorkspacePage ? WORKSPACE_EDITOR_TAB_SIZE : CODE_VIEWER_TAB_SIZE;
  state.editor.updateOptions({
    readOnly: !editable,
    domReadOnly: !editable,
    // Monaco sets up quick fixes when a file is shown or this option changes, not
    // when readOnly does, so a file that becomes editable needs the change here.
    lightbulb: { enabled: editable ? state.monaco.editor.ShowLightbulbIconMode.OnCode : state.monaco.editor.ShowLightbulbIconMode.Off },
    tabSize,
    // Keep diagnostics visible in Workspaces edit mode even when current file is read-only (non-virtual source).
    renderValidationDecorations: diagnosticsEnabled ? "on" : "off",
    "semanticHighlighting.enabled": true,
  });
  state.layout.modeSelectEl.value = wantsEditMode ? "edit" : "view";
  state.layout.modeSelectEl.disabled = !canToggleMode;
  state.layout.modeSelectEl.title = canToggleMode
    ? (
      wantsEditMode
        ? (
          editable
            ? text(state, "editor.mode.switchToView")
            : text(state, "editor.mode.viewerReadOnlyHint")
          )
        : text(state, "editor.mode.switchToEdit")
    )
    : (
      isEditWorkspacePage
        ? text(state, "editor.mode.viewerReadOnlyHint")
        : (isDocsMode ? text(state, "editor.mode.docsReadOnly") : text(state, "editor.mode.codeReadOnly"))
    );
  if (announce) {
    if (state.uiState.isEditable && !canToggleMode) {
      setStatus(state, text(state, "editor.mode.viewerReadOnlyHint"));
      return;
    }
    setStatus(
      state,
      wantsEditMode
        ? text(state, "editor.mode.edit")
        : text(state, "editor.mode.view"),
    );
  }
}

function refreshActiveFileStatus(state: RuntimeState): void {
  const fileId = state.documentState.currentFileId;
  if (!fileId) return;
  const model = getLiveModelForFile(state, fileId);
  if (!model) return;
  setStatus(state, buildFileStatusMessage(fileId, model.getLineCount(), {
    projectSymbolsReady: state.projectSymbolsReady,
    projectSymbolsFailed: state.projectSymbolsFailed,
  }, state.locale));
}

function scheduleActiveFileStatusRefresh(state: RuntimeState, delayMs: number): void {
  window.setTimeout(() => {
    refreshActiveFileStatus(state);
  }, Math.max(0, delayMs));
}

// The two panel views of the left rail (ui/side-views.ts); the tools register
// after them (bootstrap/highlight-preprocess-ui.ts). The files button keeps
// the generic "Files" name on every page.
function registerSidePanelViews(state: RuntimeState): void {
  const { sideViews, layout } = state;
  sideViews.register({
    id: "files",
    group: "panels",
    icon: SIDE_PANEL_ICONS.files,
    label: () => text(state, "layout.files.title"),
    element: layout.filesPanelEl,
  });
  sideViews.register({
    id: "outline",
    group: "panels",
    icon: SIDE_PANEL_ICONS.outline,
    label: () => text(state, "layout.outline.title"),
    element: layout.outlinePanelEl,
    // The graph page has no outline.
    isAvailable: () => layout.shellEl.dataset.idePageMode !== "graph",
  });
  sideViews.register({
    id: "includes",
    group: "panels",
    icon: SIDE_PANEL_ICONS.includes,
    label: () => text(state, "layout.includeTree.title"),
    element: layout.includeTreePanelEl,
    // The include hierarchy follows the graph's file.
    isAvailable: () => layout.shellEl.dataset.idePageMode === "graph",
  });
  // Grid track changes can cause transient cursor-hit mismatch until editor layout settles.
  sideViews.onChange(() => {
    window.requestAnimationFrame(() => state.editor.layout());
  });
}

// The viewer's file list and include graph, from Index v6. `versionDir` is the
// browser storage namespace (the page's data-viewer-version).
async function loadManifest(versionDir: string): Promise<ViewerManifest> {
  const [files, includeGraph] = await Promise.all([indexFileEntries(), indexIncludeGraph()]);
  if (!files) throw new Error("Index v6 is not available (/generated/v6/current.json)");
  const known = new Set(files.map((file) => file.fileId));
  return {
    schemaVersion: "4.0",
    generatedAt: "",
    versionDir,
    kind: "shader-ide-index",
    files: files
      .map((file) => ({
        fileId: file.fileId,
        fileKey: file.key,
        displayPath: file.fileId,
        language: file.language,
        lineCount: file.lineCount,
        symbolCount: 0,
        outlineCount: 0,
        includesCount: 0,
        filePath: "",
      }))
      .sort((a, b) => a.fileId.localeCompare(b.fileId)),
    includeGraph: (includeGraph ?? []).filter((edge) => known.has(edge.sourceFileId ?? "") && known.has(edge.target)),
    languageCatalogPath: "",
    domainIndexPaths: {} as ViewerManifest["domainIndexPaths"],
    typeTablePaths: [],
    bindingTablePaths: [],
    initialFileId: files.find((file) => !file.fileId.startsWith("<BUILTIN>/"))?.fileId ?? null,
  };
}

function resolveInitialFileId(state: RuntimeState, preferredFileId: string | null = null): string {
  if (preferredFileId && state.documentState.filesById.has(preferredFileId)) return preferredFileId;
  const fromDataset = decodeFileIdDatasetValue(state.root.dataset.fileId || "");
  if (fromDataset && state.documentState.filesById.has(fromDataset)) return fromDataset;
  if (state.manifest.initialFileId && state.documentState.filesById.has(state.manifest.initialFileId)) {
    return state.manifest.initialFileId;
  }
  const first = state.manifest.files[0]?.fileId;
  if (!first) {
    throw new Error("No files found in the index manifest");
  }
  return first;
}

function decodeFileIdDatasetValue(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function syncProjectSymbolUiState(state: RuntimeState): void {
  requireWorkbenchController(state).syncProjectSymbolUiState();
}

function parseEmbedSurfaceDataset(value: string | undefined): "none" | "code" {
  return value === "code" ? "code" : "none";
}

function parseEmbedModeDataset(value: string | undefined): "readonly" | "editable" {
  return value === "editable" ? "editable" : "readonly";
}

async function mountSingle(root: HTMLElement): Promise<void> {
  traceRuntime("bootstrap", "mount-start");
  clearLegacyStorage();
  const versionDir = root.dataset.viewerVersion;
  if (!versionDir) {
    throw new Error("Missing data-viewer-version on the IDE root.");
  }
  const routing = await resolveBootstrapRouting(root);
  const embedSurface = parseEmbedSurfaceDataset(root.dataset.ideEmbedSurface);
  const embedMode = parseEmbedModeDataset(root.dataset.ideEmbedMode);
  traceRuntime("bootstrap", "routing-resolved", {
    locale: routing.locale,
    routePageId: routing.routePageId,
    deepLinkPageId: routing.deepLink.pageId,
    deepLinkFileId: routing.deepLink.fileId,
    activeHelpDocId: routing.activeHelpDocId,
    embedSurface,
    embedMode,
    embedLineRange: routing.deepLink.embedLineRange,
  });
  root.setAttribute("data-ide-locale", routing.locale);
  root.setAttribute("data-ide-version-dir", versionDir);
  const settings = resolveBootstrapSettings(root);
  traceRuntime("bootstrap", "settings-resolved", {
    runtimeTraceEnabled: settings.runtimeTraceEnabled,
    inactiveDimmingEnabled: settings.inactiveDimmingEnabled,
    inactiveDimStrength: settings.inactiveDimStrength,
    lineWrapEnabled: settings.lineWrapEnabled,
    initialZoomPercent: settings.initialZoomPercent,
  });

  // The shell (toolbar, panels, tab strip) needs only the locale: draw it
  // before waiting for Monaco and the manifest, so the page shows the IDE at
  // once instead of an empty root (LCP). The routing step above has already
  // read the help catalog this replaces. Controls are wired further down.
  const layout = mountViewerLayout(root, routing.locale);
  applyInitialSideCollapse(layout.shellEl, defaultSideViewId(root));
  applyStoredPanelWidths(layout.shellEl);
  // The page mode drives the toolbar and footer layout (narrow screens);
  // the workbench sets the same value once it is wired.
  const initialSurfaceMode = resolveViewerWorkbenchPageMode(routing.routePageId).surfaceMode;
  layout.mainEl.dataset.idePageMode = initialSurfaceMode;
  layout.shellEl.dataset.idePageMode = initialSurfaceMode;
  // Rail buttons on this page before the views register (narrow toolbars
  // leave room for them): Files everywhere, Outline off the graph, and the
  // two code tools on the code page (registerSidePanelViews, highlight-preprocess-ui).
  const initialRailCount = initialSurfaceMode === "code" ? 4 : initialSurfaceMode === "graph" ? 1 : 2;
  layout.shellEl.style.setProperty("--ide-side-rail-count", String(initialRailCount));

  // The saved workspaces load with the rest, so the first analysis already
  // sees them (includes between workspace files resolve from the start).
  const [monaco, manifest, virtualWorkspace] = await Promise.all([
    loadMonaco(),
    loadManifest(versionDir),
    loadVirtualWorkspaceState(versionDir),
  ]);
  const catalog = await loadUnityLanguageCatalog(manifest);
  const quickStartGroups = startTopics(new Set(manifest.files.map(({ fileId }) => fileId)));
  traceRuntime("bootstrap", "assets-loaded", {
    versionDir,
    manifestFileCount: manifest.files.length,
    quickStartGroupCount: quickStartGroups.length,
  });

  registerShaderLanguages(monaco, catalog, {
    dimInactiveSemanticTokens: settings.inactiveDimmingEnabled,
  });
  const mobilePanelLayoutMedia = window.matchMedia(NARROW_LAYOUT_QUERY);
  // Narrow screens: no minimap, the code gets the width (2026-11-27).
  const minimapEnabledForViewport = () => embedSurface !== "code" && !mobilePanelLayoutMedia.matches;
  // Crossing the narrow width: minimap on or off, and that screen's own zoom
  // (phones start at 50%).
  const syncEditorForViewport = () => {
    state.editor.updateOptions({ minimap: { enabled: minimapEnabledForViewport() } });
    setEditorZoomPercent(state, loadStoredEditorZoomPercent(), { persist: false });
  };
  const { dialogApi } = createWorkspaceDialogController(layout);
  const initialFont = editorFontFromZoomPercent(settings.initialZoomPercent);
  monaco.editor.EditorZoom.setZoomLevel(initialFont.zoomLevel);
  const editor = monaco.editor.create(layout.editorEl, {
    language: "hlsl",
    theme: "shader-ide-dark",
    minimap: { enabled: minimapEnabledForViewport() },
    fontFamily: "IBM Plex Mono, Consolas, monospace",
    fontSize: initialFont.fontSize,
    scrollBeyondLastLine: false,
    wordWrap: settings.lineWrapEnabled ? "on" : "off",
    automaticLayout: true,
    mouseWheelZoom: false,
    // Start safe as read-only; effective editability is applied after page state is resolved.
    readOnly: true,
    domReadOnly: true,
    tabSize: CODE_VIEWER_TAB_SIZE,
    insertSpaces: true,
    glyphMargin: embedSurface !== "code",
    folding: embedSurface !== "code",
    lineDecorationsWidth: embedSurface === "code" ? 8 : undefined,
    overviewRulerLanes: embedSurface === "code" ? 0 : undefined,
    hideCursorInOverviewRuler: embedSurface === "code",
    renderLineHighlight: embedSurface === "code" ? "none" : "line",
    occurrencesHighlight: embedSurface === "code" ? "off" : "singleFile",
    selectionHighlight: embedSurface !== "code",
  });

  const state = createRuntimeState({
    root,
    virtualWorkspace,
    monaco,
    editor,
    locale: routing.locale,
    embedSurface,
    embedMode,
    embedLineRange: routing.deepLink.embedLineRange,
    localeRoutes: routing.localeRoutes,
    workbenchPageRoutes: routing.workbenchPageRoutes,
    helpCatalog: routing.helpCatalog,
    helpDocsById: routing.helpDocsById,
    activeHelpDocId: routing.activeHelpDocId,
    manifest,
    catalog,
    layout,
    routePageId: routing.routePageId,
    storedHighlightMacroSettings: settings.storedHighlightMacroSettings,
    storedAnalysisBridgeSettings: settings.storedAnalysisBridgeSettings,
    runtimeTraceEnabled: settings.runtimeTraceEnabled,
    inactiveDimmingEnabled: settings.inactiveDimmingEnabled,
    inactiveDimStrength: settings.inactiveDimStrength,
    lineWrapEnabled: settings.lineWrapEnabled,
    quickStartGroups,
    initialZoomPercent: settings.initialZoomPercent,
  });
  mountActivityView(state.layout.activityEl, (key, params) => text(state, key, params));
  // "/" goes to the Index search on the Index page, else to the Files search.
  bindFilesSearchShortcut(() => (state.layout.indexSearchInputEl.offsetParent ? state.layout.indexSearchInputEl : state.layout.filesSearchInputEl));
  bindIndexKeyboard(state.layout.indexSearchInputEl, state.layout.indexListEl);
  registerSidePanelViews(state);
  const panelResizers = mountPanelResizers(state.layout.shellEl, { side: state.layout.sideSlotEl }, {
    resize: text(state, "layout.panel.resize"),
  });
  onIndexProblem((problem) => {
    if (problem === "outdated") {
      setActivityNotice({ key: "layout.status.indexOutdated", actionKey: "activity.action.reload", action: () => window.location.reload() });
    } else if (problem === "unavailable") {
      // The retry also loads the Index page's symbols when they failed with the index.
      setActivityNotice({
        key: "activity.index.unavailable",
        actionKey: "activity.action.retry",
        error: true,
        action: () => void retryIndexLoad().then((loaded) => {
          if (loaded && state.projectSymbolsFailed) void projectSymbolHydrationController?.requestProjectSymbolHydration();
        }),
      });
    } else {
      setActivityNotice(null);
    }
  });
  setWorkspaceSourceProvider(() =>
    listVirtualWorkspaceFiles(state.virtualWorkspace).map((file) => [file.fileId, String(file.source || "")]));
  // A file's profile: the selected keywords with the rendering
  // environment (as profile tokens), and the host shader and pass chosen in
  // its analysis settings (stored only when the user picked one).
  setProfileProvider((fileId) => {
    const settings = state.analysisBridgeSettingsByFileId.get(fileId);
    return {
      keywords: profileKeywordTokens(state.highlightEnabledMacros, state.renderingEnvironment),
      hostShader: settings?.hostShaderFileId ?? null,
      hostPass: settings?.hostPass ?? null,
    };
  });
  if (typeof mobilePanelLayoutMedia.addEventListener === "function") {
    mobilePanelLayoutMedia.addEventListener("change", syncEditorForViewport);
  } else {
    // Safari < 14 has only the deprecated listener API.
    mobilePanelLayoutMedia.addListener(syncEditorForViewport);
  }
  let editorDocumentController: EditorDocumentController | null = null;
  let modelLifecycleController: ModelLifecycleController | null = null;
  let projectSymbolHydrationController: ReturnType<typeof createProjectSymbolHydrationController> | null = null;
  let workbenchController: WorkbenchController | null = null;
  const requireMountedEditorDocumentController = (): EditorDocumentController => {
    if (!editorDocumentController) {
      throw new Error("Editor document controller has not been initialized.");
    }
    return editorDocumentController;
  };
  const requireMountedWorkbenchController = (): WorkbenchController => {
    if (!workbenchController) {
      throw new Error("Workbench controller has not been initialized.");
    }
    return workbenchController;
  };
  const documentSourceController = createDocumentSourceController(state);
  const highlightController = createHighlightPreprocessController(state, {
    text,
    setStatus,
    flushPendingDocumentUpdate: (_state, fileId) => requireMountedEditorDocumentController().flushPendingDocumentUpdate(fileId),
    loadFilePayload: (_state, fileId) => documentSourceController.loadFilePayload(fileId),
    refreshSemanticTokensForActiveModel: () => requireMountedEditorDocumentController().refreshSemanticTokensForActiveModel(),
    registerShaderLanguages,
    triggerFileDownload,
    requestProjectSymbolHydration: () => projectSymbolHydrationController
      ? projectSymbolHydrationController.requestProjectSymbolHydration()
      : Promise.reject(new Error("Project symbol hydration controller has not been initialized.")),
    clearRecentHistory: () => requireMountedWorkbenchController().clearRecentHistory(),
    resetWorkspaceData: () => requireMountedWorkbenchController().resetWorkspaceData(),
    dialogApi,
    resetScreenLayout: () => {
      clearStoredEditorZoomPercents();
      setEditorZoomPercent(state, defaultEditorZoomPercent(), { persist: false });
      panelResizers.reset();
    },
  });
  traceRuntime("bootstrap", "controller-created", {
    controller: "highlight-preprocess",
  });
  projectSymbolHydrationController = createProjectSymbolHydrationController(state, {
    text,
    setStatus,
    syncProjectSymbolUiState,
    scheduleActiveFileStatusRefresh,
  });
  traceRuntime("bootstrap", "controller-created", {
    controller: "project-symbol-hydration",
  });
  workbenchController = createWorkbenchController(state, {
    text,
    dialogApi,
    setStatus,
    openFile: (_state, fileId, focusLine, focusCol) =>
      requireMountedEditorDocumentController().openFile(fileId, focusLine, focusCol),
    loadFilePayload: (_state, fileId) => documentSourceController.loadFilePayload(fileId),
    navigateToEntry: (_state, entry, options) => requireMountedEditorDocumentController().navigateToEntry(entry, options),
    applyEditorModeState,
    applyAllKnownDiagnostics: () => requireMountedEditorDocumentController().applyAllKnownDiagnostics(),
    refreshWorkspaceIncludeGraph: async (nextState) => {
      rebuildAllVirtualIncludeEdges(nextState);
      refreshIncludeTargets(nextState);
    },
    triggerFileDownload,
    registerHighlightUiBindings: () => highlightController.registerUiBindings(),
    syncHighlightUi: () => highlightController.syncUi(),
    refreshHighlightInactiveRanges: () => highlightController.refreshInactiveRangesForActiveFile(),
    updateNavigationButtons: () => requireMountedEditorDocumentController().updateNavigationButtons(),
  });
  workbenchControllerByState.set(state, workbenchController);
  traceRuntime("bootstrap", "controller-created", {
    controller: "workbench",
  });
  modelLifecycleController = createModelLifecycleController(state, {
    setStatus,
    documentSource: documentSourceController,
    refreshIncludeTargets,
    rebuildVirtualIncludeEdgesForFile,
    onLiveModelContentChanged: (fileId, version) =>
      requireMountedEditorDocumentController().handleLiveModelContentChanged(fileId, version),
  });
  traceRuntime("bootstrap", "controller-created", {
    controller: "model-lifecycle",
  });
  editorDocumentController = createEditorDocumentController(state, {
    text,
    setStatus,
    modelLifecycle: modelLifecycleController,
    refreshIncludeTargets,
    rebuildVirtualIncludeEdgesForFile,
    applyEditorModeState,
    highlight: {
      refreshInactiveRangesForActiveFile: (options) => highlightController.refreshInactiveRangesForActiveFile(options),
      handleActiveFileChanged: (fileId, options) => highlightController.handleActiveFileChanged(fileId, options),
      handleDocumentUpdated: (fileId) => highlightController.handleDocumentUpdated(fileId),
    },
    workbench: {
      captureActiveEditorCursor: () => workbenchController.captureActiveEditorCursor(),
      handleFileOpened: (fileId) => workbenchController.handleFileOpened(fileId),
      isEditWorkspacePageActive: () => workbenchController.isEditWorkspacePageActive(),
    },
  });
  traceRuntime("bootstrap", "controller-created", {
    controller: "editor-document",
  });
  const monacoRegistrationController: MonacoRegistrationController = createMonacoRegistrationController(state, {
    text,
    setStatus,
    editorDocument: editorDocumentController,
    modelLifecycle: modelLifecycleController,
    fileViews: {
      semanticTokensFor: (fileId) => highlightController.semanticTokensFor(fileId),
    },
    workbench: {
      isEditorEditableContext: () => workbenchController.isEditorEditableContext(),
      focusFilesSearch: () => workbenchController.focusFilesSearch(),
      closeFileTab: (fileId) => workbenchController.closeFileTab(fileId),
    },
    scheduleActiveFileStatusRefresh: (delayMs) => scheduleActiveFileStatusRefresh(state, delayMs),
    setEditorZoomPercent: (nextPercent, options) => setEditorZoomPercent(state, nextPercent, options),
    syncEditorZoomUi: () => syncEditorZoomUi(state),
  });
  traceRuntime("bootstrap", "controller-created", {
    controller: "monaco-registration",
  });
  state.root.dataset.inactiveDimStrength = state.inactiveDimStrength;
  rememberSavedCustomHighlightMacros(state, state.highlightEnabledMacros);
  highlightController.syncUi();
  traceRuntime("bootstrap", "highlight-ui-synced");
  await runBootstrapStartupFlow(state, {
    routing,
    text: (key, params) => text(state, key, params),
    workbenchController,
    highlightController,
    editorDocumentController,
    refreshTopbarCounter: () => {
      void refreshTopbarCounter(state.layout.topbarCounterEl);
    },
    rebuildIncludeGraph: () => {
      rebuildAllVirtualIncludeEdges(state);
      state.includeTargetsBySource = buildIncludeTargetsMap(composeIncludeGraph(state));
    },
    registerRuntime: async () => {
      await monacoRegistrationController.registerProviders();
      monacoRegistrationController.registerEditorCommands();
      workbenchController.registerUiBindings();
      registerDocsTocResizeObserver(state);
      modelLifecycleController.registerEditorModelListeners();
      monacoRegistrationController.registerEditorMetricsSync();
      monacoRegistrationController.registerEditorZoomControls();
      applyEditorModeState(state, false);
      workbenchController.syncUi();
    },
    resolveInitialFileId: (preferredFileId) => resolveInitialFileId(state, preferredFileId),
    scheduleProjectSymbolHydration: () => {
      if (!projectSymbolHydrationController) {
        throw new Error("Project symbol hydration controller has not been initialized.");
      }
      projectSymbolHydrationController.scheduleProjectSymbolHydration();
    },
    setStatus: (nextText) => {
      setStatus(state, nextText);
    },
  });
}

export async function mountShaderIde(roots: HTMLElement[]): Promise<void> {
  // Each root's locale text (English is bundled; others are one chunk each).
  await Promise.all(roots.map((root) => loadUiText(parseViewerLocale(root.dataset.locale))));
  for (const root of roots) {
    // Keep each viewer isolated so one failing root doesn't block others.
    try {
      // eslint-disable-next-line no-await-in-loop
      await mountSingle(root);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      traceRuntimeError("bootstrap", "mount-failed", error);
      renderBootstrapError(root, reason);
      console.error("[shader-ide]", error);
    }
  }
}

