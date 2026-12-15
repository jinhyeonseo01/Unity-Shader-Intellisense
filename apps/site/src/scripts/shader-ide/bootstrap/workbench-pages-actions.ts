import { getViewerText, type ViewerLocale } from "../i18n";
import { renderOutlinePanel } from "../ui/outline-panel";
import { syncDocsTocActiveFromScroll } from "../docs/toc";
import { commitPendingWorkspaceEdits } from "./pending-workspace-edits";
import { copyText } from "../../shared/clipboard";
import {
  IDE_EMBED_END_LINE_QUERY_PARAM,
  IDE_EMBED_MODE_QUERY_PARAM,
  IDE_EMBED_START_LINE_QUERY_PARAM,
  IDE_EMBED_SURFACE_QUERY_PARAM,
} from "../../../lib/ide-page-config";
import {
  SHARE_WORKSPACE_QUERY_PARAM,
} from "../workspace/share-link";
import { isQuickStartTabId, QUICK_START_TAB_ID } from "./quick-start";
import { traceRuntime } from "../runtime-trace";
import { tryGetModelFileId } from "./model-registry";
import { SITE_NAME } from "../../../lib/site-config";
import { writePreferredLocale } from "../state/locale-preference";
import { getVirtualFileById, listVirtualWorkspaceFiles } from "../state/virtual-workspace-state";
import type { RuntimeState } from "./runtime-state";
import type { WorkbenchPagesSessionController } from "./workbench-pages-session";
import type { WorkbenchPagesSurfaceController } from "./workbench-pages-surface";

type TextFn = (
  state: RuntimeState,
  key: string,
  params?: Record<string, string | number>,
) => string;

export type WorkbenchPagesActionsDeps = {
  text: TextFn;
  setStatus: (state: RuntimeState, text: string) => void;
  openFile: (state: RuntimeState, fileId: string, focusLine?: number, focusCol?: number) => Promise<void>;
  triggerFileDownload: (fileName: string, content: string, mimeType?: string) => void;
  syncHighlightUi: () => void;
  refreshHighlightInactiveRanges: () => Promise<void>;
  updateNavigationButtons: () => void;
  applyEditorModeState: (state: RuntimeState, announce?: boolean) => void;
  applyAllKnownDiagnostics: (state: RuntimeState) => void;
  workspace: {
    hideContextMenu: () => void;
    buildWorkspaceShareSnapshot: () => {
      encodedPayload: string;
      preferredFileId: string | null;
      fileCount: number;
      rawBytes: number;
      compressedBytes: number;
    };
    isEditorEditableContext: () => boolean;
  };
  session: WorkbenchPagesSessionController;
  surface: WorkbenchPagesSurfaceController;
};

type BuildShareUrlOptions = {
  embedSurface?: "code" | null;
  embedMode?: "readonly" | "editable" | null;
  embedLineRange?: { startLine: number; endLine: number } | null;
  line?: number | null;
  col?: number | null;
};

type EmbedAvailability = {
  enabled: boolean;
  reason: "surface" | "code" | "workspace" | null;
};

const DEFAULT_EMBED_IFRAME_HEIGHT_PX = 640;
const EMBED_IFRAME_MIN_HEIGHT_PX = 120;
const EMBED_IFRAME_MAX_HEIGHT_PX = 720;
// Give code-only embeds some breathing room so the selected lines do not sit flush to the viewport.
const EMBED_IFRAME_VERTICAL_PADDING_PX = 48;
const DEFAULT_EMBED_IFRAME_LINE_HEIGHT_PX = 19;

export type WorkbenchPagesActionsController = {
  activateQuickStartTab: (options?: { ensureTab?: boolean; focusEditor?: boolean }) => void;
  handleFileOpened: (fileId: string | null) => void;
  closeFileTab: (fileId: string) => Promise<void>;
  closeAllFileTabs: () => Promise<void>;
  focusFilesSearch: () => void;
  syncUi: () => void;
  registerUiBindings: () => void;
  activateWorkspacePageForEditing: (fileId?: string) => boolean;
};

export function createWorkbenchPagesActionsController(
  state: RuntimeState,
  deps: WorkbenchPagesActionsDeps,
): WorkbenchPagesActionsController {
  function activateQuickStartTab(options?: { ensureTab?: boolean; focusEditor?: boolean }): void {
    deps.session.captureActiveEditorCursor();
    if (options?.ensureTab !== false) {
      deps.session.ensureFileTabOpen(QUICK_START_TAB_ID);
    }
    state.workbenchState.activeTabFileId = QUICK_START_TAB_ID;
    state.documentState.currentFileId = null;
    state.currentNav = null;
    state.editor.setModel(null);
    void deps.refreshHighlightInactiveRanges();
    renderOutlinePanel({
      outline: [],
      listEl: state.layout.outlineListEl,
      emptyText: getViewerText(state.locale, "outline.empty"),
      filterPlaceholder: getViewerText(state.locale, "outline.filter"),
      onSelect: () => {},
    });
    deps.surface.renderTabStrip();
    deps.surface.renderFilesList(null);
    deps.surface.syncToolbarTransferButtons();
    deps.session.syncActiveFileQueryParam(null);
    if (state.sideViews.isShown("analyzer")) {
      state.highlightContextMacros = [];
      state.highlightContextSourceFileIds = [];
      state.highlightContextGroups = [];
      deps.syncHighlightUi();
    }
    deps.updateNavigationButtons();
    if (options?.focusEditor) {
      state.editor.focus();
    }
    deps.session.persistSessionSnapshot(undefined, { resume: true });
  }

  function resolveActiveCodeFileId(currentModelFileId?: string | null): string | null {
    const fileId = currentModelFileId || state.documentState.currentFileId || null;
    if (!fileId || !state.documentState.filesById.has(fileId)) {
      return null;
    }
    return fileId;
  }

  function resolveShareFallbackFileId(currentModelFileId?: string | null): string {
    let shareFileId = currentModelFileId || state.documentState.currentFileId || "";
    if (!shareFileId || !state.documentState.filesById.has(shareFileId)) {
      shareFileId = state.manifest.initialFileId || state.manifest.files[0]?.fileId || "";
    }
    return shareFileId;
  }

  function resolveEmbedAvailability(): EmbedAvailability {
    if (deps.session.isDocsPageActive() || deps.session.isIndexPageActive() || deps.session.isGraphPageActive()) {
      return { enabled: false, reason: "surface" };
    }
    if (deps.session.isEditWorkspacePageActive()) {
      return listVirtualWorkspaceFiles(state.virtualWorkspace).length > 0
        ? { enabled: true, reason: null }
        : { enabled: false, reason: "workspace" };
    }
    const model = state.editor.getModel();
    const currentModelFileId = model ? tryGetModelFileId(state, model) : null;
    return resolveActiveCodeFileId(currentModelFileId)
      ? { enabled: true, reason: null }
      : { enabled: false, reason: "code" };
  }

  function resolveSelectedEmbedLineRange(currentModelFileId?: string | null): {
    line: number | null;
    col: number | null;
    embedLineRange: { startLine: number; endLine: number } | null;
  } {
    if (!currentModelFileId || !state.documentState.filesById.has(currentModelFileId)) {
      return { line: null, col: null, embedLineRange: null };
    }
    const selection = state.editor.getSelection?.();
    if (!selection) {
      return { line: null, col: null, embedLineRange: null };
    }
    const startLine = Number(selection.startLineNumber || 0);
    const endLine = Number(selection.endLineNumber || 0);
    const startColumn = Number(selection.startColumn || 0);
    const endColumn = Number(selection.endColumn || 0);
    const hasSelection = Number.isFinite(startLine)
      && Number.isFinite(endLine)
      && Number.isFinite(startColumn)
      && Number.isFinite(endColumn)
      && (startLine !== endLine || startColumn !== endColumn);
    if (!hasSelection) {
      return { line: null, col: null, embedLineRange: null };
    }
    return {
      line: Math.max(1, Math.min(startLine, endLine)),
      col: Math.max(1, startLine <= endLine ? startColumn : endColumn),
      embedLineRange: {
        startLine: Math.max(1, Math.min(startLine, endLine)),
        endLine: Math.max(1, Math.max(startLine, endLine)),
      },
    };
  }

  function buildShareUrl(options?: BuildShareUrlOptions): {
    url: string;
    workspaceMeta: {
      fileCount: number;
      rawBytes: number;
      compressedBytes: number;
      preferredFileId: string | null;
    } | null;
  } {
    const pageId = state.workbenchState.activePageId;
    const url = new URL(state.workbenchPageRoutes[pageId], window.location.origin);
    const model = state.editor.getModel();
    const position = state.editor.getPosition();
    const currentModelFileId = model ? tryGetModelFileId(state, model) : null;
    const defaultLine = Math.max(1, position?.lineNumber || 1);
    const defaultCol = Math.max(1, position?.column || 1);
    const currentLine = options?.line && Number.isFinite(options.line) && options.line > 0
      ? Math.max(1, Math.floor(options.line))
      : defaultLine;
    const currentCol = options?.col && Number.isFinite(options.col) && options.col > 0
      ? Math.max(1, Math.floor(options.col))
      : defaultCol;

    if (deps.session.isEditWorkspacePageActive()) {
      const share = deps.workspace.buildWorkspaceShareSnapshot();
      url.searchParams.set(SHARE_WORKSPACE_QUERY_PARAM, share.encodedPayload);
      if (share.preferredFileId) {
        url.searchParams.set("file", share.preferredFileId);
        const isCurrentFile = currentModelFileId === share.preferredFileId;
        url.searchParams.set("line", String(isCurrentFile ? currentLine : 1));
        url.searchParams.set("col", String(isCurrentFile ? currentCol : 1));
        applyEmbedParams(url, isCurrentFile ? options : { ...options, embedLineRange: null });
      } else {
        applyEmbedParams(url, { ...options, embedLineRange: null });
      }
      return {
        url: url.toString(),
        workspaceMeta: {
          fileCount: share.fileCount,
          rawBytes: share.rawBytes,
          compressedBytes: share.compressedBytes,
          preferredFileId: share.preferredFileId,
        },
      };
    }

    if (deps.session.isDocsPageActive()) {
      if (state.activeHelpDocId) {
        url.searchParams.set("doc", state.activeHelpDocId);
      }
      applyEmbedParams(url, options);
      return { url: url.toString(), workspaceMeta: null };
    }

    if (deps.session.isIndexPageActive() || deps.session.isGraphPageActive()) {
      applyEmbedParams(url, options);
      return { url: url.toString(), workspaceMeta: null };
    }

    const shareFileId = resolveShareFallbackFileId(currentModelFileId);
    if (shareFileId) {
      const isCurrentFile = currentModelFileId === shareFileId;
      url.searchParams.set("file", shareFileId);
      url.searchParams.set("line", String(isCurrentFile ? currentLine : 1));
      url.searchParams.set("col", String(isCurrentFile ? currentCol : 1));
      applyEmbedParams(url, isCurrentFile ? options : { ...options, embedLineRange: null });
    } else {
      applyEmbedParams(url, { ...options, embedLineRange: null });
    }
    return { url: url.toString(), workspaceMeta: null };
  }

  function escapeHtmlAttribute(value: string): string {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function countSourceLines(source: string): number {
    const text = String(source || "");
    if (text.length === 0) {
      return 1;
    }
    let lineCount = 1;
    for (let index = 0; index < text.length; index += 1) {
      if (text.charCodeAt(index) === 10) {
        lineCount += 1;
      }
    }
    return lineCount;
  }

  function resolveEmbedIframeLineHeightPx(): number {
    const monacoEditorOptions = state.monaco?.editor?.EditorOption;
    const editorGetOption = state.editor?.getOption;
    if (monacoEditorOptions && typeof editorGetOption === "function") {
      const configuredLineHeight = Number(editorGetOption.call(state.editor, monacoEditorOptions.lineHeight));
      if (Number.isFinite(configuredLineHeight) && configuredLineHeight > 0) {
        return Math.max(1, Math.floor(configuredLineHeight));
      }
      const configuredFontSize = Number(editorGetOption.call(state.editor, monacoEditorOptions.fontSize));
      if (Number.isFinite(configuredFontSize) && configuredFontSize > 0) {
        return Math.max(1, Math.round(configuredFontSize * 1.4));
      }
    }
    return DEFAULT_EMBED_IFRAME_LINE_HEIGHT_PX;
  }

  function resolveEmbedVisibleLineCount(
    currentModelFileId?: string | null,
    options?: {
      embedLineRange?: { startLine: number; endLine: number } | null;
      workspacePreferredFileId?: string | null;
    },
  ): number | null {
    if (options?.embedLineRange) {
      return Math.max(1, options.embedLineRange.endLine - options.embedLineRange.startLine + 1);
    }
    const model = state.editor.getModel();
    if (model && currentModelFileId) {
      return Math.max(1, model.getLineCount());
    }
    const workspacePreferredFileId = options?.workspacePreferredFileId || null;
    if (workspacePreferredFileId) {
      const virtualFile = getVirtualFileById(state.virtualWorkspace, workspacePreferredFileId);
      if (virtualFile) {
        return countSourceLines(virtualFile.source);
      }
    }
    return null;
  }

  function resolveEmbedIframeHeightPx(
    currentModelFileId?: string | null,
    options?: {
      embedLineRange?: { startLine: number; endLine: number } | null;
      workspacePreferredFileId?: string | null;
    },
  ): number {
    const visibleLineCount = resolveEmbedVisibleLineCount(currentModelFileId, options);
    if (!visibleLineCount) {
      return DEFAULT_EMBED_IFRAME_HEIGHT_PX;
    }
    const desiredHeight = (visibleLineCount * resolveEmbedIframeLineHeightPx()) + EMBED_IFRAME_VERTICAL_PADDING_PX;
    return Math.max(
      EMBED_IFRAME_MIN_HEIGHT_PX,
      Math.min(EMBED_IFRAME_MAX_HEIGHT_PX, Math.ceil(desiredHeight)),
    );
  }

  function buildEmbedSnippet(url: string, heightPx: number): string {
    return `<iframe src="${escapeHtmlAttribute(url)}" title="${SITE_NAME} embed" style="width:100%;height:${heightPx}px;max-height:${EMBED_IFRAME_MAX_HEIGHT_PX}px;border:0;display:block;"></iframe>`;
  }

  function applyEmbedParams(url: URL, options?: BuildShareUrlOptions): void {
    if (options?.embedSurface === "code") {
      url.searchParams.set(IDE_EMBED_SURFACE_QUERY_PARAM, "code");
      url.searchParams.set(IDE_EMBED_MODE_QUERY_PARAM, options.embedMode === "editable" ? "editable" : "readonly");
      if (options.embedLineRange) {
        url.searchParams.set(IDE_EMBED_START_LINE_QUERY_PARAM, String(options.embedLineRange.startLine));
        url.searchParams.set(IDE_EMBED_END_LINE_QUERY_PARAM, String(options.embedLineRange.endLine));
      } else {
        url.searchParams.delete(IDE_EMBED_START_LINE_QUERY_PARAM);
        url.searchParams.delete(IDE_EMBED_END_LINE_QUERY_PARAM);
      }
      return;
    }
    url.searchParams.delete(IDE_EMBED_SURFACE_QUERY_PARAM);
    url.searchParams.delete(IDE_EMBED_MODE_QUERY_PARAM);
    url.searchParams.delete(IDE_EMBED_START_LINE_QUERY_PARAM);
    url.searchParams.delete(IDE_EMBED_END_LINE_QUERY_PARAM);
  }

  async function copyShareLink(): Promise<void> {
    const share = buildShareUrl();
    const copied = await copyText(share.url);
    if (!copied) {
      deps.setStatus(state, deps.text(state, "status.share.copy.failed", { url: share.url }));
      return;
    }
    if (share.workspaceMeta) {
      deps.setStatus(state, deps.text(state, "status.share.copied.workspace", {
        fileCount: share.workspaceMeta.fileCount,
        compressedBytes: share.workspaceMeta.compressedBytes,
      }));
      return;
    }
    if (deps.session.isDocsPageActive()) {
      deps.setStatus(state, deps.text(state, "status.share.copied.document"));
      return;
    }
    deps.setStatus(state, deps.text(state, "status.share.copied.code"));
  }

  async function copyEmbedSnippet(): Promise<void> {
    const availability = resolveEmbedAvailability();
    if (!availability.enabled) {
      const key = availability.reason === "workspace"
        ? "status.embed.unavailable.workspace"
        : (availability.reason === "code" ? "status.embed.unavailable.code" : "status.embed.unavailable.surface");
      deps.setStatus(state, deps.text(state, key));
      return;
    }
    const model = state.editor.getModel();
    const currentModelFileId = model ? tryGetModelFileId(state, model) : null;
    const selectedEmbedRange = resolveSelectedEmbedLineRange(currentModelFileId);
    const share = buildShareUrl({
      embedSurface: "code",
      embedMode: "readonly",
      embedLineRange: selectedEmbedRange.embedLineRange,
      line: selectedEmbedRange.line,
      col: selectedEmbedRange.col,
    });
    const iframeHeightPx = resolveEmbedIframeHeightPx(currentModelFileId, {
      embedLineRange: selectedEmbedRange.embedLineRange,
      workspacePreferredFileId: share.workspaceMeta?.preferredFileId || null,
    });
    const snippet = buildEmbedSnippet(share.url, iframeHeightPx);
    const copied = await copyText(snippet);
    if (!copied) {
      deps.setStatus(state, deps.text(state, "status.embed.copy.failed"));
      return;
    }
    if (share.workspaceMeta) {
      if (snippet.length > 7000) {
        deps.setStatus(state, deps.text(state, "status.embed.copied.workspaceLong", {
          fileCount: share.workspaceMeta.fileCount,
          iframeChars: snippet.length,
        }));
        return;
      }
      deps.setStatus(state, deps.text(state, "status.embed.copied.workspace", {
        fileCount: share.workspaceMeta.fileCount,
        compressedBytes: share.workspaceMeta.compressedBytes,
      }));
      return;
    }
    deps.setStatus(state, deps.text(state, "status.embed.copied.code"));
  }

  function exportCurrentFile(): void {
    const model = state.editor.getModel();
    if (!model) return;
    const fileId = tryGetModelFileId(state, model);
    if (!fileId) return;
    const content = String(model.getValue() || "");
    deps.triggerFileDownload(fileId.split("/").at(-1) || "shader.hlsl", content);
  }

  async function exportActiveHelpDoc(): Promise<void> {
    const active = deps.surface.resolveHelpDocById(state.activeHelpDocId);
    if (!active || !(await deps.surface.ensureHelpDocContent(active))) {
      deps.setStatus(state, deps.text(state, "status.export.doc.skipped"));
      return;
    }
    const fileName = `${active.docId || "document"}.md`;
    deps.triggerFileDownload(fileName, String(active.markdown || ""));
    deps.setStatus(state, deps.text(state, "status.export.doc.done", { fileName }));
  }

  function handleFileOpened(fileId: string | null): void {
    traceRuntime("workbench", "handle-file-opened", {
      fileId,
      activePageId: state.workbenchState.activePageId,
    });
    if (fileId) {
      deps.session.ensureFileTabOpen(fileId);
    }
    deps.surface.renderTabStrip();
    deps.surface.renderFilesList(fileId);
    deps.surface.syncToolbarTransferButtons();
    deps.session.syncActiveFileQueryParam(fileId);
    deps.session.persistSessionSnapshot(undefined, { resume: true });
  }

  async function closeFileTab(fileId: string): Promise<void> {
    traceRuntime("workbench", "close-file-tab", {
      fileId,
      openTabCount: state.workbenchState.openTabFileIds.length,
    });
    deps.session.captureActiveEditorCursor();
    const tabs = state.workbenchState.openTabFileIds;
    const index = tabs.indexOf(fileId);
    if (index < 0) return;

    tabs.splice(index, 1);
    if (tabs.length === 0) {
      activateQuickStartTab({ ensureTab: true });
      deps.session.persistSessionSnapshot(undefined, { resume: true });
      return;
    }

    const activeFileId = state.workbenchState.activeTabFileId;
    if (activeFileId !== fileId) {
      deps.surface.renderTabStrip();
      return;
    }

    const fallbackIndex = Math.max(0, Math.min(index, tabs.length - 1));
    const nextFileId = tabs[fallbackIndex] || tabs[0];
    if (!nextFileId) {
      activateQuickStartTab({ ensureTab: true });
      return;
    }
    if (isQuickStartTabId(nextFileId)) {
      activateQuickStartTab({ ensureTab: false, focusEditor: true });
      deps.session.persistSessionSnapshot(undefined, { resume: true });
      return;
    }
    await deps.openFile(state, nextFileId);
    deps.session.persistSessionSnapshot(undefined, { resume: true });
  }

  async function closeAllFileTabs(): Promise<void> {
    traceRuntime("workbench", "close-all-file-tabs", {
      openTabCount: state.workbenchState.openTabFileIds.length,
    });
    deps.session.captureActiveEditorCursor();
    state.workbenchState.openTabFileIds.splice(0, state.workbenchState.openTabFileIds.length);
    activateQuickStartTab({ ensureTab: true, focusEditor: true });
    deps.session.persistSessionSnapshot(undefined, { resume: true });
  }

  function focusFilesSearch(): void {
    traceRuntime("workbench", "focus-files-search", {
      activePageId: state.workbenchState.activePageId,
    });
    if (!state.sideViews.isShown("files")) state.sideViews.show("files");
    state.layout.filesSearchInputEl.focus();
    state.layout.filesSearchInputEl.select();
  }

  function syncUi(): void {
    traceRuntime("workbench", "sync-ui", {
      activePageId: state.workbenchState.activePageId,
    });
    deps.surface.renderFeatureNavigation();
    deps.surface.syncLanguageSelector();
    deps.surface.syncProjectSymbolUiState();
    deps.surface.applyWorkbenchPageState();
    deps.surface.renderTabStrip();
    deps.surface.syncToolbarTransferButtons();
  }

  function registerUiBindings(): void {
    traceRuntime("workbench", "register-ui-bindings");
    state.layout.languageSelectEl.addEventListener("change", () => {
      const nextLocale = state.layout.languageSelectEl.value as ViewerLocale;
      if (nextLocale === state.locale) return;
      deps.session.persistSessionSnapshot();
      writePreferredLocale(nextLocale);
      const url = deps.surface.buildLanguageSwitchUrl(nextLocale);
      if (url === window.location.href) window.location.reload();
      else window.location.assign(url);
    });

    state.layout.featureNavEl.addEventListener("click", (event) => {
      const target = event.target as HTMLElement | null;
      const link = target?.closest?.("a[data-ide-feature]") as HTMLAnchorElement | null;
      if (!link) return;
      deps.session.persistSessionSnapshot();
    });

    state.layout.filesSearchInputEl.addEventListener("input", () => {
      deps.workspace.hideContextMenu();
      state.uiState.filesQuery = state.layout.filesSearchInputEl.value || "";
      deps.surface.renderFilesList(state.documentState.currentFileId);
    });

    state.layout.indexSearchInputEl.addEventListener("input", () => {
      state.indexQuery = state.layout.indexSearchInputEl.value || "";
      deps.session.persistSessionSnapshot(undefined, { resume: true });
      if (!deps.session.isIndexPageActive()) return;
      deps.surface.renderIndexPage();
    });

    state.layout.indexKindSelectEl.addEventListener("change", () => {
      state.indexKindFilter = state.layout.indexKindSelectEl.value || "all";
      deps.session.persistSessionSnapshot(undefined, { resume: true });
      if (!deps.session.isIndexPageActive()) return;
      deps.surface.renderIndexPage();
    });

    state.layout.docsPageEl.addEventListener("scroll", () => {
      if (!deps.session.isDocsPageActive()) return;
      syncDocsTocActiveFromScroll(state);
    }, { passive: true });

    state.layout.modeSelectEl.addEventListener("change", () => {
      if (!deps.session.isEditWorkspacePageActive()) {
        state.uiState.isEditable = false;
        deps.applyEditorModeState(state, false);
        deps.setStatus(state, deps.session.isDocsPageActive()
          ? deps.text(state, "editor.mode.docsReadOnly")
          : deps.text(state, "editor.mode.codeReadOnly"));
        deps.applyAllKnownDiagnostics(state);
        return;
      }
      state.uiState.isEditable = state.layout.modeSelectEl.value === "edit";
      deps.applyEditorModeState(state, true);
      if (state.uiState.isEditable && !deps.workspace.isEditorEditableContext()) {
        deps.applyAllKnownDiagnostics(state);
        return;
      }
      deps.applyAllKnownDiagnostics(state);
    });

    state.layout.exportButtonEl.addEventListener("click", () => {
      deps.workspace.hideContextMenu();
      if (deps.session.isGraphPageActive()) {
        return;
      }
      if (deps.session.isDocsPageActive()) {
        void exportActiveHelpDoc();
        return;
      }
      exportCurrentFile();
    });

    state.layout.shareButtonEl.addEventListener("click", () => {
      deps.workspace.hideContextMenu();
      void copyShareLink();
    });

    state.layout.embedButtonEl.addEventListener("click", () => {
      deps.workspace.hideContextMenu();
      void copyEmbedSnippet();
    });

    // Leaving the page (or hiding it, which on mobile may be the last chance):
    // the workspace takes the editor text first (W2), then the session.
    const persistBeforeLeaving = () => {
      commitPendingWorkspaceEdits(state);
      deps.session.persistSessionSnapshot();
    };
    window.addEventListener("pagehide", persistBeforeLeaving);
    window.addEventListener("beforeunload", persistBeforeLeaving);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") persistBeforeLeaving();
    });
  }

  function activateWorkspacePageForEditing(fileId?: string): boolean {
    if (state.workbenchState.activePageId !== "edit") {
      const url = deps.session.buildWorkbenchNavigationUrl("edit", {
        fileId: fileId || null,
        line: 1,
        col: 1,
      });
      window.location.assign(url.toString());
      return false;
    }
    state.workspaceEditModeInitialized = true;
    state.uiState.isEditable = true;
    deps.surface.applyWorkbenchPageState();
    return true;
  }

  return {
    activateQuickStartTab,
    handleFileOpened,
    closeFileTab,
    closeAllFileTabs,
    focusFilesSearch,
    syncUi,
    registerUiBindings,
    activateWorkspacePageForEditing,
  };
}
