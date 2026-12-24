import { LOCALES } from "../../../lib/locale-core";
import { getViewerText, getViewerWorkbenchPages, type ViewerLocale } from "../i18n";
import { renderFeatureNav } from "../ui/feature-nav";
import { collapseAllFilesFolders, expandFilesFolder, renderFilesPanel } from "../ui/files-panel";
import { copyTreeRelativePath } from "./tree-copy-path";
import { renderTopTabs } from "../ui/top-tabs";
import { renderDocsSitemap } from "../ui/docs-sitemap";
import { getViewerContextActions, getViewerFolderContextActions, type ViewerContextActionId, type ViewerFolderContextActionId } from "../viewer/context-menu";
import { showContextMenu } from "../../shared/ui/context-menu";
import { moveTabFileToEnd, reorderTabFiles } from "../state/tab-strip-state";
import { SHARE_PAGE_QUERY_PARAM } from "../workspace/share-link";
import { isVirtualFileId, listVirtualWorkspaceFiles } from "../state/virtual-workspace-state";
import { resolveViewerWorkbenchPageMode } from "../state/workbench-state";
import { isQuickStartTabId, QUICK_START_TAB_ID } from "./quick-start";
import { IDE_FILE_INDEX_ROUTE_PATH, isIdeSymbolRoutePath, parsePackageRoutePath } from "../../../lib/ide-file-routes.mjs";
import type { RuntimeState } from "./runtime-state-types";
import type { WorkspaceRuntimeController } from "./workspace-runtime-controller";
import { traceRuntime } from "../runtime-trace";
import type { ViewerHelpDoc } from "../docs/help-doc-types";
import type { WorkbenchPagesSessionController } from "./workbench-pages-session";
import { tryGetModelFileId } from "./model-registry";
import { createDocsPageController } from "./workbench-docs-page";
import { createGraphPageController } from "./workbench-graph-page";
import { createIndexPageController } from "./workbench-index-page";
import { createQuickStartPageController } from "./workbench-quick-start-page";
import type { NavigateToEntryFn, OpenFileFn, TextFn } from "./controller-types";

export type WorkbenchPagesSurfaceDeps = {
  text: TextFn;
  setStatus: (state: RuntimeState, text: string) => void;
  openFile: OpenFileFn;
  navigateToEntry: NavigateToEntryFn;
  applyEditorModeState: (state: RuntimeState, announce?: boolean) => void;
  applyAllKnownDiagnostics: (state: RuntimeState) => void;
  workspace: WorkspaceRuntimeController;
  session: WorkbenchPagesSessionController;
  onActivateQuickStartTab: (options?: { ensureTab?: boolean; focusEditor?: boolean }) => void;
  onCloseFileTab: (fileId: string) => Promise<void>;
  onCloseAllFileTabs: () => Promise<void>;
};

export type WorkbenchPagesSurfaceController = {
  renderTabStrip: () => void;
  renderFilesList: (activeFileId: string | null) => void;
  renderIndexPage: () => void;
  renderFeatureNavigation: () => void;
  syncLanguageSelector: () => void;
  buildLanguageSwitchUrl: (targetLocale: ViewerLocale) => string;
  applyWorkbenchPageState: () => void;
  syncToolbarTransferButtons: () => void;
  syncProjectSymbolUiState: () => void;
  resolveHelpDocById: (docId: string | null) => ViewerHelpDoc | null;
  /** Loads the doc body when only the index was embedded; false on failure. */
  ensureHelpDocContent: (doc: ViewerHelpDoc | null) => Promise<boolean>;
  showFileInGraph: (fileId: string) => void;
};

export function createWorkbenchPagesSurfaceController(
  state: RuntimeState,
  deps: WorkbenchPagesSurfaceDeps,
): WorkbenchPagesSurfaceController {
  const quickStart = createQuickStartPageController(state, deps);
  const docs = createDocsPageController(state, {
    text: deps.text,
    session: deps.session,
    renderFilesList: () => renderFilesList(state.documentState.currentFileId),
  });
  const graph = createGraphPageController(state, { session: deps.session, renderFilesList });
  const indexPage = createIndexPageController(state, {
    text: deps.text,
    session: deps.session,
    navigateToEntry: deps.navigateToEntry,
    applyActivePage: () => {
      applyWorkbenchPageState();
      renderFeatureNavigation();
      deps.session.syncActivePageRoutePath();
    },
  });

  function hasEmbeddableCodeFile(): boolean {
    const model = state.editor.getModel();
    const currentModelFileId = model ? tryGetModelFileId(state, model) : null;
    const fileId = currentModelFileId ?? state.documentState.currentFileId ?? null;
    return !!fileId && state.documentState.filesById.has(fileId);
  }

  function applyFilesPanelModeState(): void {
    const isEditPage = deps.session.isEditWorkspacePageActive();
    const isDocsPage = deps.session.isDocsPageActive();
    const isGraphPage = deps.session.isGraphPageActive();
    const isIndexPage = deps.session.isIndexPageActive();
    const workspaceFileCount = listVirtualWorkspaceFiles(state.virtualWorkspace).length;
    const embedEnabled = isEditPage
      ? workspaceFileCount > 0
      : (!isDocsPage && !isGraphPage && !isIndexPage && hasEmbeddableCodeFile());
    const embedTitleKey = isEditPage
      ? (embedEnabled ? "files.mode.workspace.embedTitle" : "files.mode.workspace.embedDisabledTitle")
      : ((isDocsPage || isGraphPage || isIndexPage)
        ? "files.mode.nonCode.embedDisabledTitle"
        : (embedEnabled ? "files.mode.code.embedTitle" : "files.mode.code.embedDisabledTitle"));
    state.layout.filesTitleEl.textContent = isEditPage
      ? getViewerText(state.locale, "files.mode.explorer.title")
      : (isDocsPage ? getViewerText(state.locale, "files.mode.sitemap.title") : getViewerText(state.locale, "layout.files.title"));
    state.layout.filesSubtitleEl.textContent = isEditPage
      ? state.virtualWorkspace.rootPath
      : isDocsPage
        ? getViewerText(state.locale, "files.mode.help.subtitle")
        : getViewerText(
          state.locale,
          isGraphPage && workspaceFileCount > 0 ? "files.mode.graph.subtitle" : "layout.files.subtitle.generated",
        );
    state.layout.filesSubtitleEl.hidden = isEditPage;
    state.layout.filesActionsEl.hidden = !isEditPage;
    state.layout.filesSearchInputEl.placeholder = isEditPage
      ? getViewerText(state.locale, "files.mode.workspace.search")
      : (isDocsPage
        ? getViewerText(state.locale, "files.mode.docs.search")
        : getViewerText(state.locale, "layout.files.search.generated"));
    state.layout.filesEmptyEl.textContent = isEditPage
      ? getViewerText(state.locale, "files.mode.workspace.empty")
      : (isDocsPage
        ? getViewerText(state.locale, "files.mode.docs.empty")
        : getViewerText(state.locale, "layout.files.empty.generated"));
    state.layout.exportButtonEl.setAttribute("aria-label", isDocsPage
      ? getViewerText(state.locale, "files.mode.docs.export")
      : getViewerText(state.locale, "layout.toolbar.export"));
    // Export means the current document on every page; the workspace ZIP lives in the explorer's More menu.
    state.layout.exportButtonEl.title = isDocsPage
      ? getViewerText(state.locale, "files.mode.docs.exportTitle")
      : getViewerText(state.locale, "files.mode.file.exportTitle");
    // The graph page has no document to view, edit, export or embed: those controls leave.
    state.layout.modeSelectEl.hidden = isGraphPage;
    state.layout.exportButtonEl.hidden = isGraphPage;
    state.layout.embedButtonEl.hidden = isGraphPage;
    state.layout.shareButtonEl.setAttribute("aria-label", getViewerText(state.locale, "layout.toolbar.share"));
    state.layout.shareButtonEl.title = isEditPage
      ? getViewerText(state.locale, "files.mode.workspace.shareTitle")
      : (isDocsPage ? getViewerText(state.locale, "files.mode.docs.shareTitle") : getViewerText(state.locale, "files.mode.code.shareTitle"));
    state.layout.embedButtonEl.setAttribute("aria-label", getViewerText(state.locale, "layout.toolbar.embed"));
    state.layout.embedButtonEl.title = deps.text(state, embedTitleKey);
    state.layout.embedButtonEl.disabled = !embedEnabled;
    state.layout.embedButtonEl.setAttribute("aria-disabled", embedEnabled ? "false" : "true");
    deps.workspace.updateWorkspaceSelectionBadge();
  }

  function reorderOpenTabs(
    draggedFileId: string,
    targetFileId: string,
    placement: "before" | "after",
  ): void {
    const changed = reorderTabFiles(state.workbenchState.openTabFileIds, draggedFileId, targetFileId, placement);
    if (!changed) return;
    renderTabStrip();
    deps.session.persistSessionSnapshot(undefined, { resume: true });
  }

  function reorderOpenTabsToEnd(draggedFileId: string): void {
    const changed = moveTabFileToEnd(state.workbenchState.openTabFileIds, draggedFileId);
    if (!changed) return;
    renderTabStrip();
    deps.session.persistSessionSnapshot(undefined, { resume: true });
  }

  function renderTabStrip(): void {
    const quickStartLabel = deps.text(state, "quickstart.tab.label");
    renderTopTabs({
      tabFileIds: state.workbenchState.openTabFileIds,
      activeFileId: state.workbenchState.activeTabFileId,
      filesById: state.documentState.filesById,
      containerEl: state.layout.tabStripEl,
      tabLabelById: {
        [QUICK_START_TAB_ID]: quickStartLabel,
      },
      isTabClosable: (fileId, tabCount) => !isQuickStartTabId(fileId) || tabCount > 1,
      onSelect: (fileId) => {
        if (isQuickStartTabId(fileId)) {
          deps.onActivateQuickStartTab({ ensureTab: false, focusEditor: true });
          return;
        }
        void deps.openFile(state, fileId);
      },
      onClose: (fileId) => {
        void deps.onCloseFileTab(fileId);
      },
      onReorder: (draggedFileId, targetFileId, placement) => {
        reorderOpenTabs(draggedFileId, targetFileId, placement);
      },
      onReorderToEnd: (draggedFileId) => {
        reorderOpenTabsToEnd(draggedFileId);
      },
      labels: {
        emptyText: getViewerText(state.locale, "tabs.empty"),
        closeTabTitle: getViewerText(state.locale, "tabs.close.title"),
        closeTabAria: (tabLabel: string) => getViewerText(state.locale, "tabs.close.aria", { label: tabLabel }),
        listTitle: (count: number) => getViewerText(state.locale, "tabs.list.title", { count }),
      },
      onContextMenu: (fileId, point) => {
        const hasViewerFile = state.documentState.filesById.has(fileId);
        const canLocalize = hasViewerFile && !isVirtualFileId(fileId);
        const canCloseCurrentTab = !isQuickStartTabId(fileId) || state.workbenchState.openTabFileIds.length > 1;
        const canCloseAllTabs = state.workbenchState.openTabFileIds.some((tabFileId) => !isQuickStartTabId(tabFileId));
        showContextMenu<ViewerContextActionId>({
          menuEl: state.layout.workspaceContextMenuEl,
          actions: getViewerContextActions(state.locale, canLocalize, {
            fileActionsEnabled: hasViewerFile,
            tabActions: {
              canCloseCurrentTab,
              canCloseAllTabs,
            },
          }),
          point,
          onAction: (actionId) => {
            if (actionId === "close-current-tab") {
              void deps.onCloseFileTab(fileId);
              return;
            }
            if (actionId === "close-all-tabs") {
              void deps.onCloseAllFileTabs();
              return;
            }
            void deps.workspace.runViewerContextAction(actionId as Exclude<ViewerContextActionId, "close-current-tab" | "close-all-tabs">, fileId);
          },
        });
      },
    });
    quickStart.render();
  }

  function renderFilesList(activeFileId: string | null): void {
    applyFilesPanelModeState();
    const resolvedActiveFileId = deps.session.isGraphPageActive()
      ? (graph.rootFileId() || state.graphSelectedFileId || activeFileId)
      : activeFileId;
    // Package filters belong to the code view's package tree only.
    const packageTree = !deps.session.isDocsPageActive() && !deps.session.isEditWorkspacePageActive();
    state.layout.filesFilterToggleEl.hidden = !packageTree;
    if (!packageTree) state.layout.filesFiltersEl.hidden = true;
    if (deps.session.isDocsPageActive()) {
      state.layout.filesListEl.classList.remove("shader-ide-list--workspace-tree");
      state.layout.filesListEl.classList.add("shader-ide-list--docs-sitemap");
      state.layout.filesListEl.oncontextmenu = null;
      renderDocsSitemap({
        sections: state.helpCatalog.sections,
        query: state.uiState.filesQuery,
        activeDocId: state.activeHelpDocId,
        listEl: state.layout.filesListEl,
        emptyEl: state.layout.filesEmptyEl,
        onSelect: (docId) => docs.selectHelpDoc(docId),
      });
      deps.workspace.updateWorkspaceSelectionBadge();
      return;
    }

    if (deps.session.isEditWorkspacePageActive()) {
      deps.workspace.renderWorkspaceFilesPanel(resolvedActiveFileId);
      return;
    }

    state.layout.filesListEl.classList.remove("shader-ide-list--docs-sitemap");
    state.layout.filesListEl.classList.add("shader-ide-list--workspace-tree");
    state.layout.filesListEl.oncontextmenu = null;
    deps.workspace.updateWorkspaceSelectionBadge();
    // The graph has the workspace's files too, so its panel lists them under `Assets`.
    const files = deps.session.isGraphPageActive()
      ? [
        ...listVirtualWorkspaceFiles(state.virtualWorkspace).flatMap((file) => state.documentState.filesById.get(file.fileId) ?? []),
        ...state.manifest.files,
      ]
      : state.manifest.files;
    renderFilesPanel({
      files,
      query: state.uiState.filesQuery,
      activeFileId: resolvedActiveFileId,
      listEl: state.layout.filesListEl,
      emptyEl: state.layout.filesEmptyEl,
      filtersEl: state.layout.filesFiltersEl,
      filterToggleEl: state.layout.filesFilterToggleEl,
      resultCountText: (count) => deps.text(state, "files.results.count", { count }),
      filterLabels: {
        packages: deps.text(state, "files.filter.packages"),
        types: deps.text(state, "files.filter.types"),
        reset: deps.text(state, "files.filter.reset"),
        active: (count) => deps.text(state, "files.filter.active", { count }),
      },
      quickStart: {
        label: deps.text(state, "quickstart.tab.label"),
        active: isQuickStartTabId(state.workbenchState.activeTabFileId),
        onSelect: () => {
          deps.onActivateQuickStartTab({ ensureTab: true, focusEditor: true });
        },
      },
      onSelect: (fileId) => {
        if (deps.session.isGraphPageActive()) {
          graph.selectRoot(fileId);
          return;
        }
        void deps.openFile(state, fileId);
        state.sideViews.closeAfterPickOnNarrow("files");
      },
      onContextMenu: (fileId, point) => {
        // On the Graph page a click already picks the file; "Open" belongs to the code view.
        deps.workspace.showViewerFileContextMenu(fileId, point, { canOpen: !deps.session.isGraphPageActive() });
      },
      onCopyPath: (path) => {
        void copyTreeRelativePath(state, deps, path);
      },
      onFolderContextMenu: (folderPath, point) => {
        showContextMenu<ViewerFolderContextActionId>({
          menuEl: state.layout.workspaceContextMenuEl,
          actions: getViewerFolderContextActions(state.locale),
          point,
          onAction: (actionId) => {
            if (actionId === "copy-relative-path") void copyTreeRelativePath(state, deps, folderPath);
            else if (actionId === "collapse-all") collapseAllFilesFolders();
            else expandFilesFolder(folderPath);
          },
        });
      },
    });
  }

  function renderFeatureNavigation(): void {
    renderFeatureNav({
      pages: getViewerWorkbenchPages(state.locale),
      activePageId: state.workbenchState.activePageId,
      pageRoutes: state.workbenchPageRoutes,
      containerEl: state.layout.featureNavEl,
      // Files tab: the static list of every source file. It is a
      // plain link to another page, so it sits last, after the IDE pages.
      extraLinks: [{
        id: "files",
        afterPageId: "docs",
        label: deps.text(state, "workbench.files.label"),
        description: deps.text(state, "workbench.files.description"),
        href: IDE_FILE_INDEX_ROUTE_PATH,
      }],
      menuTitle: deps.text(state, "layout.featureNav.menu.title"),
    });
  }

  function buildLanguageSwitchUrl(targetLocale: ViewerLocale): string {
    const currentUrl = new URL(window.location.href);
    // Source and symbol pages have one URL for every language: they stay put
    // and show the newly chosen language (state/locale-preference.ts).
    if (parsePackageRoutePath(currentUrl.pathname)?.isFile || isIdeSymbolRoutePath(currentUrl.pathname)) {
      return currentUrl.toString();
    }
    const targetPath = state.localeRoutes[targetLocale][state.workbenchState.activePageId];
    const nextParams = new URLSearchParams();
    currentUrl.searchParams.forEach((value, key) => {
      if (key === SHARE_PAGE_QUERY_PARAM) return;
      nextParams.append(key, value);
    });
    const query = nextParams.toString();
    const hash = currentUrl.hash || "";
    return `${targetPath}${query ? `?${query}` : ""}${hash}`;
  }

  function syncLanguageSelector(): void {
    const selectEl = state.layout.languageSelectEl;
    selectEl.innerHTML = "";
    // Registry order and native names (src/lib/locale-codes.mjs).
    for (const { code: locale, nativeName } of LOCALES) {
      if (!state.localeRoutes[locale]) continue;
      const optionEl = document.createElement("option");
      optionEl.value = locale;
      optionEl.textContent = nativeName;
      if (locale === state.locale) {
        optionEl.selected = true;
      }
      selectEl.appendChild(optionEl);
    }
    selectEl.value = state.locale;
    const labelTextEl = state.layout.languageLabelEl.querySelector<HTMLElement>(".shader-ide-language-label-text");
    if (labelTextEl) {
      labelTextEl.textContent = getViewerText(state.locale, "language.label");
    }
  }

  function applyWorkbenchPageState(): void {
    traceRuntime("workbench", "apply-page-state", {
      activePageId: state.workbenchState.activePageId,
      currentFileId: state.documentState.currentFileId,
    });
    deps.workspace.hideContextMenu();
    const resolvedMode = resolveViewerWorkbenchPageMode(state.workbenchState.activePageId);
    const isIndexPage = resolvedMode.isIndexSurface;
    const isGraphPage = resolvedMode.isGraphSurface;
    const isDocsPage = resolvedMode.isDocsSurface;
    const isCodePage = resolvedMode.isCodeSurface;
    state.layout.mainEl.dataset.idePageMode = resolvedMode.surfaceMode;
    state.layout.shellEl.dataset.idePageMode = resolvedMode.surfaceMode;
    if (isGraphPage) {
      graph.syncRootDataset();
      state.graphSelectedFileId = graph.rootFileId();
    }
    state.layout.shellEl.classList.remove("is-graph-focus");
    state.layout.shellEl.classList.toggle("is-graph-layout", isGraphPage);
    state.sideViews.sync(); // views depend on the page (no outline on the graph, tools on code pages)
    state.layout.codePageEl.classList.toggle("is-active", isCodePage);
    state.layout.codePageEl.hidden = !isCodePage;
    state.layout.indexPageEl.classList.toggle("is-active", isIndexPage);
    state.layout.indexPageEl.hidden = !isIndexPage;
    state.layout.graphPageEl.classList.toggle("is-active", isGraphPage);
    state.layout.graphPageEl.hidden = !isGraphPage;
    state.layout.docsPageEl.classList.toggle("is-active", isDocsPage);
    state.layout.docsPageEl.hidden = !isDocsPage;
    if (!isDocsPage) {
      docs.leave();
    }
    state.layout.tabStripEl.hidden = !isCodePage;
    if (deps.session.isEditWorkspacePageActive() && !state.workspaceEditModeInitialized) {
      state.uiState.isEditable = state.embedSurface !== "code" || state.embedMode === "editable";
      state.workspaceEditModeInitialized = true;
    }
    applyFilesPanelModeState();
    deps.applyEditorModeState(state, false);
    if (isDocsPage) {
      docs.render();
    } else if (isIndexPage) {
      indexPage.render();
    } else if (isGraphPage) {
      void graph.ensureMounted().catch((error) => {
        console.error("[shader-ide] graph bootstrap failed", error);
        deps.setStatus(state, String(error instanceof Error ? error.message : error));
      });
    } else {
      graph.syncRootDataset();
      deps.applyAllKnownDiagnostics(state);
    }
    renderFilesList(state.documentState.currentFileId);
    quickStart.render();
    window.requestAnimationFrame(() => {
      if (isCodePage) {
        state.editor.layout();
      }
    });
  }

  function syncProjectSymbolUiState(): void {
    if (deps.session.isIndexPageActive()) {
      indexPage.render();
    }
  }

  return {
    renderTabStrip,
    renderFilesList,
    renderIndexPage: indexPage.render,
    renderFeatureNavigation,
    syncLanguageSelector,
    buildLanguageSwitchUrl,
    applyWorkbenchPageState,
    syncToolbarTransferButtons: applyFilesPanelModeState,
    syncProjectSymbolUiState,
    resolveHelpDocById: docs.resolveHelpDocById,
    ensureHelpDocContent: docs.ensureHelpDocContent,
    showFileInGraph: graph.showFileInGraph,
  };
}
