import {
  buildWorkbenchRecentHistorySnapshot,
  clearWorkbenchRecentHistorySnapshot,
  parseWorkbenchRecentHistorySnapshot,
  persistWorkbenchRecentHistorySnapshot,
  readWorkbenchRecentHistorySnapshotRaw,
  type WorkbenchRecentHistorySnapshotV1,
} from "../state/recent-history-storage";
import { isVirtualFileId } from "../state/virtual-workspace-state";
import {
  readReferenceGraphSettingsDataset,
  writeReferenceGraphSettingsDataset,
} from "../../reference-graph/settings-dataset";
import type { ReferenceGraphSettings } from "@clerin/shader-include-graph/graph-settings";
import {
  normalizeTabCursor,
  safeSessionStorageGet,
  safeSessionStorageRemove,
  safeSessionStorageSet,
  toWorkbenchSessionStorageKey,
  type WorkbenchSessionSnapshotV1,
} from "../state/session-storage";
import {
  buildWorkbenchSessionSnapshot as buildWorkbenchSessionSnapshotCore,
  parseWorkbenchSessionSnapshot as parseWorkbenchSessionSnapshotCore,
  restoreWorkbenchSessionSnapshot as restoreWorkbenchSessionSnapshotCore,
} from "../state/workbench-session";
import { ensureTabFileOpen } from "../state/tab-strip-state";
import {
  IDE_EMBED_END_LINE_QUERY_PARAM,
  IDE_EMBED_MODE_QUERY_PARAM,
  IDE_EMBED_START_LINE_QUERY_PARAM,
  IDE_EMBED_SURFACE_QUERY_PARAM,
  SHARE_PAGE_QUERY_PARAM,
} from "../workspace/share-link";
import {
  isEditorWorkbenchPageId,
  resolveViewerWorkbenchPageMode,
  type ViewerWorkbenchPageId,
  type ViewerWorkbenchSurfaceMode,
} from "../state/workbench-state";
import { tryGetModelFileId } from "./model-registry";
import { normalizeRoutePath } from "./routing";
import { createLoadedPageSync } from "./loaded-page-sync";
import { hasIdeFileRoute, parsePackageRoutePath, toIdeFileRoutePath } from "../../../lib/ide-file-routes.mjs";
import type { RuntimeState, ViewerNavigationEntry } from "./runtime-state";
import { QUICK_START_TAB_ID } from "./quick-start";

export type WorkbenchPagesSessionController = {
  primeRecentHistoryState: () => boolean;
  persistSessionSnapshot: (
    pageId?: ViewerWorkbenchPageId,
    options?: { resume?: boolean },
  ) => void;
  clearEditWorkspaceRestoreState: () => void;
  readSessionSnapshot: (pageId: ViewerWorkbenchPageId) => WorkbenchSessionSnapshotV1<ViewerWorkbenchPageId> | null;
  restoreSessionSnapshot: (snapshot: WorkbenchSessionSnapshotV1<ViewerWorkbenchPageId>) => boolean;
  restoreRecentHistoryForCurrentPage: () => boolean;
  clearRecentHistory: () => void;
  isEditWorkspacePageActive: () => boolean;
  isIndexPageActive: () => boolean;
  isGraphPageActive: () => boolean;
  isDocsPageActive: () => boolean;
  buildWorkbenchNavigationUrl: (
    pageId: ViewerWorkbenchPageId,
    options?: { fileId?: string | null; line?: number | null; col?: number | null },
  ) => URL;
  syncActivePageRoutePath: () => void;
  syncActiveFileQueryParam: (fileId: string | null) => void;
  ensureFileTabOpen: (fileId: string) => void;
  captureActiveEditorCursor: () => void;
};

type EditorWorkbenchPageId = Extract<ViewerWorkbenchPageId, "code" | "edit">;

function normalizeNavEntry(fileId: string, line: number, col: number): ViewerNavigationEntry {
  return {
    fileId,
    line: Math.max(1, Math.floor(Number(line || 1))),
    col: Math.max(1, Math.floor(Number(col || 1))),
  };
}

function isWorkbenchTabFileRestorable(
  state: RuntimeState,
  pageId: ViewerWorkbenchPageId,
  fileId: string,
): boolean {
  if (fileId === QUICK_START_TAB_ID) {
    return pageId === "code";
  }
  if (pageId === "edit") {
    return isVirtualFileId(fileId) && state.documentState.filesById.has(fileId);
  }
  return state.documentState.filesById.has(fileId);
}

export function createWorkbenchPagesSessionController(
  state: RuntimeState,
): WorkbenchPagesSessionController {
  let persistenceSuspended = false;
  // Created before the IDE first rewrites the address: it keeps the loaded page's own.
  const syncLoadedPage = createLoadedPageSync(state.root);

  function getActiveWorkbenchRoutePath(): string {
    return state.workbenchPageRoutes[state.workbenchState.activePageId];
  }

  function getPreservedSourceRoutePath(): string | null {
    const routePath = normalizeRoutePath(state.root.dataset.preserveSourceRoutePath || "");
    return routePath && routePath !== "/" ? routePath : null;
  }

  function getDatasetInitialFileId(): string | null {
    const rawFileId = String(state.root.dataset.fileId || "").trim();
    if (!rawFileId) return null;
    try {
      return decodeURIComponent(rawFileId);
    } catch {
      return rawFileId;
    }
  }

  function isCurrentPreservedSourceRoute(currentPath: string): boolean {
    const preservedPath = getPreservedSourceRoutePath();
    return !!preservedPath
      && currentPath === preservedPath
      && state.workbenchState.activePageId === "code";
  }

  function shouldPreserveInitialSourceRoute(currentPath: string, fileId: string | null): boolean {
    if (!isCurrentPreservedSourceRoute(currentPath)) return false;
    const datasetInitialFileId = getDatasetInitialFileId();
    return !!datasetInitialFileId && fileId === datasetInitialFileId;
  }

  function getWorkbenchSurfaceMode(): ViewerWorkbenchSurfaceMode {
    return resolveViewerWorkbenchPageMode(state.workbenchState.activePageId).surfaceMode;
  }

  function isEditWorkspacePageActive(): boolean {
    return state.workbenchState.activePageId === "edit";
  }

  function isIndexPageActive(): boolean {
    return getWorkbenchSurfaceMode() === "index";
  }

  function isGraphPageActive(): boolean {
    return getWorkbenchSurfaceMode() === "graph";
  }

  function isDocsPageActive(): boolean {
    return getWorkbenchSurfaceMode() === "docs";
  }

  function buildWorkbenchNavigationUrl(
    pageId: ViewerWorkbenchPageId,
    options?: { fileId?: string | null; line?: number | null; col?: number | null },
  ): URL {
    const url = new URL(state.workbenchPageRoutes[pageId], window.location.origin);
    const currentUrl = new URL(window.location.href);
    const embedSurface = currentUrl.searchParams.get(IDE_EMBED_SURFACE_QUERY_PARAM);
    const embedMode = currentUrl.searchParams.get(IDE_EMBED_MODE_QUERY_PARAM);
    const embedStartLine = currentUrl.searchParams.get(IDE_EMBED_START_LINE_QUERY_PARAM);
    const embedEndLine = currentUrl.searchParams.get(IDE_EMBED_END_LINE_QUERY_PARAM);
    if (embedSurface) {
      url.searchParams.set(IDE_EMBED_SURFACE_QUERY_PARAM, embedSurface);
    }
    if (embedMode) {
      url.searchParams.set(IDE_EMBED_MODE_QUERY_PARAM, embedMode);
    }
    if (embedStartLine) {
      url.searchParams.set(IDE_EMBED_START_LINE_QUERY_PARAM, embedStartLine);
    }
    if (embedEndLine) {
      url.searchParams.set(IDE_EMBED_END_LINE_QUERY_PARAM, embedEndLine);
    }
    if (options?.fileId) {
      url.searchParams.set("file", String(options.fileId));
    }
    if (options?.line && Number.isFinite(options.line) && options.line > 0) {
      url.searchParams.set("line", String(Math.max(1, Math.floor(options.line))));
    }
    if (options?.col && Number.isFinite(options.col) && options.col > 0) {
      url.searchParams.set("col", String(Math.max(1, Math.floor(options.col))));
    }
    return url;
  }

  function syncActivePageRoutePath(): void {
    writeActivePageRoutePath();
    syncLoadedPage();
  }

  function writeActivePageRoutePath(): void {
    const before = window.location.href;
    const targetPath = normalizeRoutePath(getActiveWorkbenchRoutePath());
    const currentUrl = new URL(window.location.href);
    const currentPath = normalizeRoutePath(currentUrl.pathname);
    currentUrl.searchParams.delete(SHARE_PAGE_QUERY_PARAM);
    if (!isDocsPageActive()) {
      currentUrl.searchParams.delete("doc");
    }
    if (isCurrentPreservedSourceRoute(currentPath)) {
      return;
    }
    if (currentPath === fileRoutePathOf(state.documentState.currentFileId)) {
      return;
    }
    if (currentPath !== targetPath) {
      currentUrl.pathname = targetPath;
    }
    const next = currentUrl.toString();
    if (next === before) return;
    window.history.replaceState(window.history.state, "", next);
  }

  // URL of the active file: on the code page a package file is
  // shown at its own entry page path (`/urp/ShaderLibrary/Lighting.hlsl/`), the
  // URL search engines index and people share. Entry pages serve every
  // language (the visitor's IDE language is applied there), so every locale
  // uses them; workspace files, which have no page, keep `<code page>?file=<id>`.
  function fileRoutePathOf(fileId: string | null): string | null {
    if (!fileId || state.workbenchState.activePageId !== "code") return null;
    if (!state.documentState.filesById.has(fileId) || !hasIdeFileRoute(fileId)) return null;
    return normalizeRoutePath(toIdeFileRoutePath(fileId));
  }

  // File the current URL shows: its `?file=`, its file page path, or the entry
  // page's own file (a symbol page).
  function urlFileIdOf(url: URL): string | null {
    const path = normalizeRoutePath(url.pathname);
    const parsed = parsePackageRoutePath(path);
    if (parsed?.isFile) return [parsed.scope, ...parsed.segments].join("/");
    if (isCurrentPreservedSourceRoute(path)) return getDatasetInitialFileId();
    return url.searchParams.get("file");
  }

  function syncActiveFileQueryParam(fileId: string | null): void {
    writeActiveFileUrl(fileId);
    syncLoadedPage();
  }

  function writeActiveFileUrl(fileId: string | null): void {
    const before = window.location.href;
    const currentUrl = new URL(window.location.href);
    const fileRoutePath = fileRoutePathOf(fileId);
    const targetPath = fileRoutePath ?? normalizeRoutePath(getActiveWorkbenchRoutePath());
    const currentPath = normalizeRoutePath(currentUrl.pathname);
    if (shouldPreserveInitialSourceRoute(currentPath, fileId)) {
      return;
    }
    // `line`/`col` belong to the file the URL was opened with; once another
    // file is active they are stale (e.g. `?line=17&col=11` after F12).
    if (fileId !== urlFileIdOf(currentUrl)) {
      currentUrl.searchParams.delete("line");
      currentUrl.searchParams.delete("col");
    }
    if (currentPath !== targetPath) {
      currentUrl.pathname = targetPath;
    }
    if (fileRoutePath) {
      currentUrl.searchParams.delete("file");
    } else if (!isEditorWorkbenchPageId(state.workbenchState.activePageId)) {
      currentUrl.searchParams.delete("file");
    } else if (
      fileId
      && state.documentState.filesById.has(fileId)
      && (
        state.workbenchState.activePageId !== "edit"
        || isVirtualFileId(fileId)
      )
    ) {
      currentUrl.searchParams.set("file", fileId);
    } else {
      currentUrl.searchParams.delete("file");
    }
    currentUrl.searchParams.delete(SHARE_PAGE_QUERY_PARAM);
    const next = currentUrl.toString();
    if (next === before) return;
    window.history.replaceState(window.history.state, "", next);
  }

  function ensureFileTabOpen(fileId: string): void {
    ensureTabFileOpen(state.workbenchState.openTabFileIds, fileId);
    state.workbenchState.activeTabFileId = fileId;
  }

  function captureActiveEditorCursor(): void {
    const model = state.editor.getModel();
    const position = state.editor.getPosition();
    if (!model || !position) return;
    try {
      const fileId = tryGetModelFileId(state, model);
      if (!fileId) return;
      state.tabCursorByFileId.set(fileId, normalizeTabCursor(position.lineNumber, position.column));
    } catch {
      // Ignore unmapped model while editor/model transitions are in-flight.
    }
  }

  function buildWorkbenchSessionSnapshot(
    pageId: EditorWorkbenchPageId,
  ): WorkbenchSessionSnapshotV1<EditorWorkbenchPageId> {
    captureActiveEditorCursor();
    return buildWorkbenchSessionSnapshotCore(
      pageId,
      state.workbenchState.openTabFileIds,
      state.workbenchState.activeTabFileId,
      state.tabCursorByFileId,
      (fileId) => isWorkbenchTabFileRestorable(state, pageId, fileId),
    );
  }

  function isWorkbenchSessionSnapshotMismatched(
    pageId: ViewerWorkbenchPageId,
    snapshot: WorkbenchSessionSnapshotV1<ViewerWorkbenchPageId>,
  ): boolean {
    for (const fileId of snapshot.openTabFileIds) {
      if (!isWorkbenchTabFileRestorable(state, pageId, fileId)) {
        return true;
      }
    }
    if (snapshot.activeTabFileId && !isWorkbenchTabFileRestorable(state, pageId, snapshot.activeTabFileId)) {
      return true;
    }
    for (const fileId of Object.keys(snapshot.tabCursorByFileId || {})) {
      if (!isWorkbenchTabFileRestorable(state, pageId, fileId)) {
        return true;
      }
    }
    return false;
  }

  function removeSessionSnapshot(pageId: ViewerWorkbenchPageId): void {
    if (!isEditorWorkbenchPageId(pageId)) return;
    safeSessionStorageRemove(toWorkbenchSessionStorageKey(state.manifest.versionDir, pageId));
  }

  function clearPersistedWorkbenchHistory(): void {
    clearWorkbenchRecentHistorySnapshot(state.manifest.versionDir);
    removeSessionSnapshot("code");
    removeSessionSnapshot("edit");
  }

  function clearEditWorkspaceRestoreState(): void {
    removeSessionSnapshot("edit");
    const existing = readValidatedRecentHistorySnapshot();
    if (!existing || !existing.editorPageSnapshots.edit) return;
    const next = buildWorkbenchRecentHistorySnapshot({
      editorPageSnapshots: {
        code: existing.editorPageSnapshots.code,
        edit: undefined,
      },
      graphSelectedFileId: existing.graphSelectedFileId,
      graphSettings: existing.graphSettings,
      activeHelpDocId: existing.activeHelpDocId,
      indexQuery: existing.indexQuery,
      indexKindFilter: existing.indexKindFilter,
    });
    persistWorkbenchRecentHistorySnapshot(state.manifest.versionDir, next);
  }

  function resolveGraphRootDatasetFileId(): string | null {
    const candidate = String(state.layout.graphRootEl.dataset.fileId || "").trim();
    return candidate && state.documentState.filesById.has(candidate) ? candidate : null;
  }

  function resolvePersistableGraphSelectedFileId(
    existingSnapshot?: WorkbenchRecentHistorySnapshotV1 | null,
  ): string | null {
    const candidate = resolveGraphRootDatasetFileId()
      || state.graphSelectedFileId
      || existingSnapshot?.graphSelectedFileId
      || "";
    return candidate && state.documentState.filesById.has(candidate) ? candidate : null;
  }

  function resolvePersistableGraphSettings(
    existingSnapshot?: WorkbenchRecentHistorySnapshotV1 | null,
  ): ReferenceGraphSettings | null {
    return readReferenceGraphSettingsDataset(state.layout.graphRootEl)
      || existingSnapshot?.graphSettings
      || null;
  }

  function applyGraphRecentHistorySnapshot(
    snapshot: WorkbenchRecentHistorySnapshotV1,
  ): boolean {
    const graphSelectedFileId = snapshot.graphSelectedFileId && state.documentState.filesById.has(snapshot.graphSelectedFileId)
      ? snapshot.graphSelectedFileId
      : null;
    state.graphSelectedFileId = graphSelectedFileId;
    if (graphSelectedFileId) {
      state.layout.graphRootEl.dataset.fileId = graphSelectedFileId;
    } else {
      delete state.layout.graphRootEl.dataset.fileId;
    }
    writeReferenceGraphSettingsDataset(
      state.layout.graphRootEl,
      snapshot.graphSettings || null,
    );
    return !!graphSelectedFileId || !!snapshot.graphSettings;
  }

  function readValidatedRecentHistorySnapshot(): WorkbenchRecentHistorySnapshotV1 | null {
    const raw = readWorkbenchRecentHistorySnapshotRaw(state.manifest.versionDir);
    if (!raw) return null;
    const parsed = parseWorkbenchRecentHistorySnapshot(raw);
    if (!parsed) {
      clearPersistedWorkbenchHistory();
      return null;
    }
    if (
      (parsed.editorPageSnapshots.code && isWorkbenchSessionSnapshotMismatched("code", parsed.editorPageSnapshots.code))
      || (parsed.editorPageSnapshots.edit && isWorkbenchSessionSnapshotMismatched("edit", parsed.editorPageSnapshots.edit))
      || (parsed.graphSelectedFileId && !state.documentState.filesById.has(parsed.graphSelectedFileId))
      || (parsed.activeHelpDocId && !state.helpDocsById.has(parsed.activeHelpDocId))
    ) {
      clearPersistedWorkbenchHistory();
      return null;
    }
    return parsed;
  }

  function persistRecentHistorySnapshotForCurrentState(): void {
    const existing = readValidatedRecentHistorySnapshot();
    const editorPageSnapshots: WorkbenchRecentHistorySnapshotV1["editorPageSnapshots"] = {
      ...(existing?.editorPageSnapshots || {}),
    };
    const activePageId = state.workbenchState.activePageId;
    if (isEditorWorkbenchPageId(activePageId)) {
      editorPageSnapshots[activePageId] = buildWorkbenchSessionSnapshot(activePageId);
    }
    const snapshot = buildWorkbenchRecentHistorySnapshot({
      editorPageSnapshots,
      graphSelectedFileId: resolvePersistableGraphSelectedFileId(existing),
      graphSettings: resolvePersistableGraphSettings(existing),
      activeHelpDocId: state.activeHelpDocId && state.helpDocsById.has(state.activeHelpDocId)
        ? state.activeHelpDocId
        : null,
      indexQuery: state.indexQuery,
      indexKindFilter: state.indexKindFilter || "all",
    });
    persistWorkbenchRecentHistorySnapshot(state.manifest.versionDir, snapshot);
  }

  function persistSessionSnapshot(
    pageId: ViewerWorkbenchPageId = state.workbenchState.activePageId,
    options?: { resume?: boolean },
  ): void {
    if (options?.resume) {
      persistenceSuspended = false;
    }
    if (persistenceSuspended) {
      return;
    }
    if (isEditorWorkbenchPageId(pageId)) {
      const key = toWorkbenchSessionStorageKey(state.manifest.versionDir, pageId);
      const snapshot = buildWorkbenchSessionSnapshot(pageId);
      safeSessionStorageSet(key, JSON.stringify(snapshot));
    }
    persistRecentHistorySnapshotForCurrentState();
  }

  function readSessionSnapshot(
    pageId: ViewerWorkbenchPageId,
  ): WorkbenchSessionSnapshotV1<ViewerWorkbenchPageId> | null {
    if (!isEditorWorkbenchPageId(pageId)) return null;
    const key = toWorkbenchSessionStorageKey(state.manifest.versionDir, pageId);
    const raw = safeSessionStorageGet(key);
    if (!raw) return null;
    const parsed = parseWorkbenchSessionSnapshotCore(raw, pageId);
    if (!parsed || isWorkbenchSessionSnapshotMismatched(pageId, parsed)) {
      safeSessionStorageRemove(key);
      return null;
    }
    return parsed;
  }

  function restoreSessionSnapshot(snapshot: WorkbenchSessionSnapshotV1<ViewerWorkbenchPageId>): boolean {
    if (!snapshot || !isEditorWorkbenchPageId(snapshot.pageId)) return false;
    const restored = restoreWorkbenchSessionSnapshotCore(
      snapshot,
      (fileId) => isWorkbenchTabFileRestorable(state, snapshot.pageId, fileId),
    );
    const { openTabFileIds, activeTabFileId, tabCursorByFileId } = restored;
    state.tabCursorByFileId = tabCursorByFileId;
    state.workbenchState.openTabFileIds = openTabFileIds;
    state.workbenchState.activeTabFileId = activeTabFileId;
    state.documentState.currentFileId = activeTabFileId && activeTabFileId !== QUICK_START_TAB_ID
      ? activeTabFileId
      : null;
    if (state.documentState.currentFileId) {
      const cursor = state.tabCursorByFileId.get(state.documentState.currentFileId);
      state.currentNav = cursor
        ? normalizeNavEntry(state.documentState.currentFileId, cursor.line, cursor.col)
        : null;
    } else {
      state.currentNav = null;
    }
    return openTabFileIds.length > 0 || !!activeTabFileId;
  }

  function restoreRecentHistoryForCurrentPage(): boolean {
    const snapshot = readValidatedRecentHistorySnapshot();
    if (!snapshot) return false;
    try {
      const restoredGraphState = applyGraphRecentHistorySnapshot(snapshot);
      if (state.workbenchState.activePageId === "graph") {
        return restoredGraphState;
      }
      if (state.workbenchState.activePageId === "docs") {
        if (!snapshot.activeHelpDocId) return false;
        state.activeHelpDocId = snapshot.activeHelpDocId;
        return true;
      }
      if (state.workbenchState.activePageId === "index") {
        state.indexQuery = snapshot.indexQuery;
        state.indexKindFilter = snapshot.indexKindFilter || "all";
        return !!snapshot.indexQuery || snapshot.indexKindFilter !== "all";
      }
      if (!isEditorWorkbenchPageId(state.workbenchState.activePageId)) {
        return false;
      }
      const editorSnapshot = snapshot.editorPageSnapshots[state.workbenchState.activePageId];
      if (!editorSnapshot) return false;
      return restoreSessionSnapshot(editorSnapshot);
    } catch {
      clearPersistedWorkbenchHistory();
      return false;
    }
  }

  function primeRecentHistoryState(): boolean {
    const snapshot = readValidatedRecentHistorySnapshot();
    if (!snapshot) return false;
    try {
      return applyGraphRecentHistorySnapshot(snapshot);
    } catch {
      clearPersistedWorkbenchHistory();
      return false;
    }
  }

  function clearRecentHistory(): void {
    persistenceSuspended = true;
    clearPersistedWorkbenchHistory();
  }

  return {
    primeRecentHistoryState,
    persistSessionSnapshot,
    clearEditWorkspaceRestoreState,
    readSessionSnapshot,
    restoreSessionSnapshot,
    restoreRecentHistoryForCurrentPage,
    clearRecentHistory,
    isEditWorkspacePageActive,
    isIndexPageActive,
    isGraphPageActive,
    isDocsPageActive,
    buildWorkbenchNavigationUrl,
    syncActivePageRoutePath,
    syncActiveFileQueryParam,
    ensureFileTabOpen,
    captureActiveEditorCursor,
  };
}
