import { outlineOf } from "./index-v6-bridge";
import { applyDiagnosticMarkers } from "./file-view-controller";
import { buildFileStatusMessage } from "../viewer/loading-status";
import { renderOutlinePanel } from "../ui/outline-panel";
import {
  normalizeTabCursor,
  safeSessionStorageSet,
} from "../state/session-storage";
import {
  isVirtualFileId,
  persistVirtualWorkspaceState,
  updateVirtualFileSource,
} from "../state/virtual-workspace-state";
import { traceRuntime } from "../runtime-trace";
import {
  type RuntimeState,
  type ViewerNavigationEntry,
} from "./runtime-state";
import type { ModelLifecycleController } from "./model-lifecycle-controller";
import {
  getLiveModelForFile,
  getModelFileId,
  getTrackedModelFileIds,
  getTrackedModelVersion,
} from "./model-registry";

type TextFn = (
  state: RuntimeState,
  key: string,
  params?: Record<string, string | number>,
) => string;

export type EditorDocumentControllerDeps = {
  text: TextFn;
  setStatus: (state: RuntimeState, text: string) => void;
  modelLifecycle: Pick<ModelLifecycleController, "ensureModel" | "captureLiveModelSnapshot">;
  refreshIncludeTargets: (state: RuntimeState) => void;
  rebuildVirtualIncludeEdgesForFile: (state: RuntimeState, fileId: string) => void;
  applyEditorModeState: (state: RuntimeState, announce?: boolean) => void;
  highlight: {
    refreshInactiveRangesForActiveFile: (options?: { forceRequest?: boolean }) => Promise<void>;
    handleActiveFileChanged: (
      fileId: string,
      options?: { awaitDecorations?: boolean; refreshContextIfOpen?: boolean },
    ) => Promise<void>;
    handleDocumentUpdated: (fileId: string) => void;
  };
  workbench: {
    captureActiveEditorCursor: () => void;
    handleFileOpened: (fileId: string | null) => void;
    isEditWorkspacePageActive: () => boolean;
  };
};

export type EditorDocumentController = {
  flushPendingDocumentUpdate: (fileId: string) => Promise<void>;
  handleLiveModelContentChanged: (fileId: string, version: number) => void;
  applyDiagnosticsForFile: (fileId: string) => void;
  applyAllKnownDiagnostics: () => void;
  refreshSemanticTokensForActiveModel: () => void;
  openFile: (fileId: string, focusLine?: number, focusCol?: number) => Promise<void>;
  navigateToEntry: (
    entry: ViewerNavigationEntry,
    options?: { trackHistory?: boolean; clearForward?: boolean },
  ) => Promise<void>;
  navigateHistory: (direction: "back" | "forward") => Promise<void>;
  updateNavigationButtons: () => void;
};

function setFileStatus(
  state: RuntimeState,
  deps: EditorDocumentControllerDeps,
  fileId: string,
  lineCount: number,
): void {
  deps.setStatus(
    state,
    buildFileStatusMessage(fileId, lineCount, {
      projectSymbolsReady: state.projectSymbolsReady,
      projectSymbolsFailed: state.projectSymbolsFailed,
    }, state.locale),
  );
}

function normalizeNavEntry(fileId: string, line: number, col: number): ViewerNavigationEntry {
  return {
    fileId,
    line: Math.max(1, Math.floor(Number(line || 1))),
    col: Math.max(1, Math.floor(Number(col || 1))),
  };
}

function isSameNavEntry(a: ViewerNavigationEntry | null, b: ViewerNavigationEntry | null): boolean {
  if (!a || !b) return false;
  return a.fileId === b.fileId && a.line === b.line && a.col === b.col;
}

function pushNavBack(state: RuntimeState, entry: ViewerNavigationEntry): void {
  const MAX_NAV_STACK = 240;
  state.navBack.push(entry);
  if (state.navBack.length > MAX_NAV_STACK) {
    state.navBack.splice(0, state.navBack.length - MAX_NAV_STACK);
  }
}

function clampEditorPositionForModel(
  model: import("monaco-editor").editor.ITextModel,
  line: number,
  col: number,
): { lineNumber: number; column: number } {
  const safeLine = Math.max(1, Math.min(Math.floor(Number(line || 1)), model.getLineCount()));
  const maxCol = Math.max(1, model.getLineMaxColumn(safeLine));
  const safeCol = Math.max(1, Math.min(Math.floor(Number(col || 1)), maxCol));
  return { lineNumber: safeLine, column: safeCol };
}

export function createEditorDocumentController(
  state: RuntimeState,
  deps: EditorDocumentControllerDeps,
): EditorDocumentController {
  async function sendDocumentUpdate(fileId: string): Promise<void> {
    traceRuntime("document", "update-send-start", {
      fileId,
      hasInFlight: state.updateInFlightByFileId.has(fileId),
    });
    const inFlight = state.updateInFlightByFileId.get(fileId);
    if (inFlight) {
      await inFlight;
      return;
    }
    const run = (async () => {
      const model = getLiveModelForFile(state, fileId);
      const entry = state.documentState.filesById.get(fileId);
      if (!model || !entry) return;
      state.fileViewByFileId.delete(fileId);
      const snapshot = await deps.modelLifecycle.captureLiveModelSnapshot(fileId);
      const source = snapshot.source;
      // Workspace files are saved in the workspace store; only
      // edits to package files are kept per tab.
      if (!isVirtualFileId(fileId)) {
        safeSessionStorageSet(state.documentState.sessionStoragePrefix + fileId, source);
      }
      if (isVirtualFileId(fileId)) {
        if (snapshot.version === getTrackedModelVersion(state, fileId)) {
          updateVirtualFileSource(state.virtualWorkspace, fileId, source);
        }
        persistVirtualWorkspaceState(state.virtualWorkspace);
        deps.rebuildVirtualIncludeEdgesForFile(state, fileId);
        deps.refreshIncludeTargets(state);
      }
      deps.highlight.handleDocumentUpdated(fileId);
      traceRuntime("document", "update-send-complete", {
        fileId,
        version: snapshot.version,
        sourceLength: snapshot.source.length,
      });
    })().finally(() => {
      state.updateInFlightByFileId.delete(fileId);
    });
    state.updateInFlightByFileId.set(fileId, run);
    await run;
  }

  async function flushPendingDocumentUpdate(fileId: string): Promise<void> {
    const existing = state.updateTimers.get(fileId);
    if (!existing) return;
    traceRuntime("document", "update-flush", {
      fileId,
    });
    window.clearTimeout(existing);
    state.updateTimers.delete(fileId);
    await sendDocumentUpdate(fileId);
  }

  function debounceUpdateDocument(fileId: string): void {
    const existing = state.updateTimers.get(fileId);
    if (existing) {
      window.clearTimeout(existing);
    }
    const timer = window.setTimeout(() => {
      state.updateTimers.delete(fileId);
      void sendDocumentUpdate(fileId).catch((error) => {
        console.warn("[shader-ide] updateDocument failed", { fileId, error });
      });
    }, 160);
    state.updateTimers.set(fileId, timer);
  }

  function handleLiveModelContentChanged(fileId: string, version: number): void {
    state.fileViewByFileId.delete(fileId);
    if (isVirtualFileId(fileId)) {
      const model = getLiveModelForFile(state, fileId);
      if (model) updateVirtualFileSource(state.virtualWorkspace, fileId, model.getValue());
    }
    debounceUpdateDocument(fileId);
  }

  // Markers come from the file's view; package files have none.
  function applyDiagnosticsForFile(fileId: string): void {
    applyDiagnosticMarkers(state, fileId);
  }

  function applyAllKnownDiagnostics(): void {
    for (const fileId of getTrackedModelFileIds(state)) {
      applyDiagnosticsForFile(fileId);
    }
  }

  // Outline of the current file's profile, rendered when it
  // arrives so a slow source never holds up the tab. Profile changes re-run it.
  function refreshOutlineForCurrentFile(): void {
    const fileId = state.documentState.currentFileId;
    const model = fileId ? getLiveModelForFile(state, fileId) : null;
    if (!fileId || !model) return;
    void outlineOf(fileId, String(model.getValue?.() ?? "")).then((outline) => outline ?? []).then((outline) => {
      if (state.documentState.currentFileId !== fileId) return;
      renderOutlinePanel({
        outline,
        listEl: state.layout.outlineListEl,
        emptyText: deps.text(state, "outline.empty"),
        filterPlaceholder: deps.text(state, "outline.filter"),
        onSelect: (nextLine, nextCol) => {
          state.editor.revealPositionInCenter({ lineNumber: nextLine, column: nextCol });
          state.editor.setPosition({ lineNumber: nextLine, column: nextCol });
          state.editor.focus();
          state.sideViews.closeAfterPickOnNarrow("outline");
        },
      });
    }, (error: unknown) => {
      traceRuntime("document", "outline-request-failed", {
        fileId,
        error: error instanceof Error ? error.message : String(error),
      });
    });
  }

  // Profile changed (keywords, host) or the file is shown again: semantic
  // tokens (with the view's dimming) and the outline follow the new profile.
  function refreshSemanticTokensForActiveModel(): void {
    const currentFileId = state.documentState.currentFileId;
    if (!currentFileId) {
      state.editor.setModel(null);
      return;
    }
    const model = getLiveModelForFile(state, currentFileId);
    if (!model || (typeof model.isDisposed === "function" && model.isDisposed())) {
      state.editor.setModel(null);
      return;
    }
    if (state.editor.getModel() !== model) {
      const viewState = state.editor.saveViewState();
      state.editor.setModel(model);
      if (viewState) {
        state.editor.restoreViewState(viewState);
      }
    }
    try {
      state.semanticTokensDidChange.fire();
      traceRuntime("document", "semantic-tokens-provider-invalidate", {
        fileId: currentFileId,
      });
      state.editor.trigger("shader-ide", "editor.action.forceRetokenize", null);
      traceRuntime("document", "semantic-tokens-force-retokenize", {
        fileId: currentFileId,
      });
    } catch (error) {
      console.warn("[shader-ide] semantic token retokenize failed", { fileId: currentFileId, error });
    }
    refreshOutlineForCurrentFile();
    state.editor.focus();
  }

  function updateNavigationButtons(): void {
    state.layout.navBackEl.disabled = state.navBack.length === 0;
    state.layout.navForwardEl.disabled = state.navForward.length === 0;
  }

  function captureCurrentNavigationEntry(): ViewerNavigationEntry | null {
    const model = state.editor.getModel();
    const position = state.editor.getPosition();
    if (!model || !position) {
      return state.currentNav;
    }
    try {
      const fileId = getModelFileId(state, model);
      return normalizeNavEntry(fileId, position.lineNumber, position.column);
    } catch {
      return state.currentNav;
    }
  }

  async function navigateToEntry(
    entry: ViewerNavigationEntry,
    options?: {
      trackHistory?: boolean;
      clearForward?: boolean;
    },
  ): Promise<void> {
    const normalized = normalizeNavEntry(entry.fileId, entry.line, entry.col);
    traceRuntime("navigation", "navigate-to-entry", {
      fileId: normalized.fileId,
      line: normalized.line,
      col: normalized.col,
      trackHistory: options?.trackHistory === true,
      clearForward: options?.clearForward !== false,
    });
    if (options?.trackHistory) {
      const current = captureCurrentNavigationEntry();
      if (current && !isSameNavEntry(current, normalized)) {
        pushNavBack(state, current);
        if (options?.clearForward !== false) {
          state.navForward = [];
        }
      }
    }
    await openFile(normalized.fileId, normalized.line, normalized.col);
    state.currentNav = normalized;
    updateNavigationButtons();
  }

  async function navigateHistory(direction: "back" | "forward"): Promise<void> {
    traceRuntime("navigation", "navigate-history", {
      direction,
      backDepth: state.navBack.length,
      forwardDepth: state.navForward.length,
    });
    const current = captureCurrentNavigationEntry();
    if (direction === "back") {
      const target = state.navBack.pop() || null;
      if (!target) {
        updateNavigationButtons();
        return;
      }
      if (current && !isSameNavEntry(current, target)) {
        state.navForward.push(current);
      }
      await navigateToEntry(target, { trackHistory: false, clearForward: false });
      return;
    }

    const target = state.navForward.pop() || null;
    if (!target) {
      updateNavigationButtons();
      return;
    }
    if (current && !isSameNavEntry(current, target)) {
      pushNavBack(state, current);
    }
    await navigateToEntry(target, { trackHistory: false, clearForward: false });
  }

  function setEditorHiddenAreas(
    ranges: Array<{
      startLineNumber: number;
      startColumn: number;
      endLineNumber: number;
      endColumn: number;
    }>,
  ): void {
    // `setHiddenAreas` is internal to Monaco (not in its public types); the
    // embed line range is the only user, and it is skipped if it goes away.
    const editor = state.editor as typeof state.editor & { setHiddenAreas?: (ranges: unknown[], source: string) => void };
    if (typeof editor.setHiddenAreas !== "function") {
      return;
    }
    editor.setHiddenAreas(ranges, "ide-embed-line-range");
  }

  function resolveEmbedLineRangeForModel(
    model: import("monaco-editor").editor.ITextModel,
  ): { startLine: number; endLine: number } | null {
    if (state.embedSurface !== "code" || !state.embedLineRange) {
      return null;
    }
    const maxLine = Math.max(1, model.getLineCount());
    const startLine = Math.max(1, Math.min(state.embedLineRange.startLine, maxLine));
    const endLine = Math.max(startLine, Math.min(state.embedLineRange.endLine, maxLine));
    return { startLine, endLine };
  }

  function applyEmbedLineRangeForModel(
    model: import("monaco-editor").editor.ITextModel,
  ): { startLine: number; endLine: number } | null {
    const range = resolveEmbedLineRangeForModel(model);
    if (!range) {
      setEditorHiddenAreas([]);
      return null;
    }
    const hiddenAreas: Array<{
      startLineNumber: number;
      startColumn: number;
      endLineNumber: number;
      endColumn: number;
    }> = [];
    if (range.startLine > 1) {
      hiddenAreas.push({
        startLineNumber: 1,
        startColumn: 1,
        endLineNumber: range.startLine - 1,
        endColumn: model.getLineMaxColumn(range.startLine - 1),
      });
    }
    const lineCount = Math.max(1, model.getLineCount());
    if (range.endLine < lineCount) {
      hiddenAreas.push({
        startLineNumber: range.endLine + 1,
        startColumn: 1,
        endLineNumber: lineCount,
        endColumn: model.getLineMaxColumn(lineCount),
      });
    }
    setEditorHiddenAreas(hiddenAreas);
    return range;
  }

  function focusEditorPosition(
    model: import("monaco-editor").editor.ITextModel,
    line: number,
    col: number,
  ): { line: number; col: number } {
    const rawTarget = clampEditorPositionForModel(model, line, col);
    const embedLineRange = applyEmbedLineRangeForModel(model);
    const target = embedLineRange
      ? clampEditorPositionForModel(
          model,
          Math.min(Math.max(rawTarget.lineNumber, embedLineRange.startLine), embedLineRange.endLine),
          rawTarget.column,
        )
      : rawTarget;
    const embedRangeSelection = embedLineRange
      ? {
          startLineNumber: embedLineRange.startLine,
          startColumn: 1,
          endLineNumber: embedLineRange.endLine,
          endColumn: model.getLineMaxColumn(embedLineRange.endLine),
        }
      : null;
    if (embedRangeSelection && typeof state.editor.revealRangeInCenter === "function") {
      state.editor.revealRangeInCenter(embedRangeSelection);
    } else if (embedLineRange && typeof state.editor.revealLinesInCenter === "function") {
      state.editor.revealLinesInCenter(embedLineRange.startLine, embedLineRange.endLine);
    } else {
      state.editor.revealPositionInCenter(target);
    }
    state.editor.setPosition(target);
    state.editor.setSelection(embedRangeSelection || {
      startLineNumber: target.lineNumber,
      startColumn: target.column,
      endLineNumber: target.lineNumber,
      endColumn: target.column,
    });
    state.editor.focus();

    window.requestAnimationFrame(() => {
      const currentModel = state.editor.getModel();
      if (!currentModel || currentModel !== model) return;
      if (embedRangeSelection && typeof state.editor.revealRangeInCenter === "function") {
        state.editor.revealRangeInCenter(embedRangeSelection);
      } else if (embedLineRange && typeof state.editor.revealLinesInCenter === "function") {
        state.editor.revealLinesInCenter(embedLineRange.startLine, embedLineRange.endLine);
      } else {
        state.editor.revealPositionInCenter(target);
      }
      state.editor.setPosition(target);
      state.editor.setSelection(embedRangeSelection || {
        startLineNumber: target.lineNumber,
        startColumn: target.column,
        endLineNumber: target.lineNumber,
        endColumn: target.column,
      });
    });

    return { line: target.lineNumber, col: target.column };
  }

  async function openFile(fileId: string, focusLine?: number, focusCol?: number): Promise<void> {
    traceRuntime("document", "open-file-start", {
      fileId,
      focusLine: focusLine ?? null,
      focusCol: focusCol ?? null,
      embedLineRange: state.embedSurface === "code" ? state.embedLineRange : null,
      previousFileId: state.documentState.currentFileId,
    });
    deps.workbench.captureActiveEditorCursor();
    const model = await deps.modelLifecycle.ensureModel(fileId);
    state.editor.setModel(model);
    state.documentState.currentFileId = fileId;
    deps.applyEditorModeState(state, false);
    const explicitLine = Number(focusLine);
    const explicitCol = Number(focusCol);
    const hasExplicitLine = Number.isFinite(explicitLine) && explicitLine > 0;
    const hasExplicitCol = Number.isFinite(explicitCol) && explicitCol > 0;
    const storedCursor = state.tabCursorByFileId.get(fileId);
    const line = hasExplicitLine
      ? Math.max(1, Math.floor(explicitLine))
      : Math.max(1, Math.floor(Number(storedCursor?.line || 1)));
    const col = hasExplicitCol
      ? Math.max(1, Math.floor(explicitCol))
      : (hasExplicitLine ? 1 : Math.max(1, Math.floor(Number(storedCursor?.col || 1))));
    const focused = focusEditorPosition(model, line, col);
    state.tabCursorByFileId.set(fileId, normalizeTabCursor(focused.line, focused.col));
    state.currentNav = normalizeNavEntry(fileId, focused.line, focused.col);

    state.layout.outlineListEl.innerHTML = "";
    refreshOutlineForCurrentFile();
    deps.workbench.handleFileOpened(fileId);

    setFileStatus(state, deps, fileId, model.getLineCount());
    applyDiagnosticsForFile(fileId);
    await deps.highlight.handleActiveFileChanged(fileId, {
      awaitDecorations: true,
      refreshContextIfOpen: true,
    });
    updateNavigationButtons();
    traceRuntime("document", "open-file-complete", {
      fileId,
      line: focused.line,
      col: focused.col,
      lineCount: model.getLineCount(),
    });
  }

  return {
    flushPendingDocumentUpdate,
    handleLiveModelContentChanged,
    applyDiagnosticsForFile,
    applyAllKnownDiagnostics,
    refreshSemanticTokensForActiveModel,
    openFile,
    navigateToEntry,
    navigateHistory,
    updateNavigationButtons,
  };
}
