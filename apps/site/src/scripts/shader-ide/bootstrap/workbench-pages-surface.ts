import { LOCALES } from "../../../lib/locale-core";
import { EN_VIEWER_TEXT as EN_TEXT } from "../../../i18n/ui";
import type { ViewerTextKey } from "../i18n-types";
import { getViewerText, getViewerWorkbenchPages, type ViewerLocale } from "../i18n";
import { renderFeatureNav } from "../ui/feature-nav";
import { collapseAllFilesFolders, expandFilesFolder, renderFilesPanel } from "../ui/files-panel";
import { copyTreeRelativePath } from "./tree-copy-path";
import { renderTopTabs } from "../ui/top-tabs";
import { renderDocsSitemap } from "../ui/docs-sitemap";
import { getViewerContextActions, getViewerFolderContextActions, type ViewerContextActionId, type ViewerFolderContextActionId } from "../viewer/context-menu";
import { showContextMenu } from "../../shared/ui/context-menu";
import {
  renderSymbolIndexEntries,
  type ViewerIndexSymbolEntry,
} from "../ui/symbol-index-page";
import { querySymbolIndex } from "../index/symbol-index-query";
import { hideDocsToc, renderDocsToc, resetDocsTocState } from "../docs/toc";
import { SHADER_REFGRAPH_STATE_CHANGED_EVENT, dispatchShaderRefGraphSetRoot, type ShaderRefGraphStateChangedDetail } from "../graph/events";
import { shaderStructureOf } from "./index-v6-bridge";
import type { ReferenceGraphManifest } from "@clerin/shader-include-graph/types";
import { moveTabFileToEnd, reorderTabFiles } from "../state/tab-strip-state";
import { SHARE_PAGE_QUERY_PARAM } from "../workspace/share-link";
import { isVirtualFileId, listVirtualWorkspaceFiles } from "../state/virtual-workspace-state";
import { resolveViewerWorkbenchPageMode } from "../state/workbench-state";
import { isQuickStartTabId, QUICK_START_TAB_ID } from "./quick-start";
import { IDE_FILE_INDEX_ROUTE_PATH, isIdeSymbolRoutePath, parsePackageRoutePath } from "../../../lib/ide-file-routes.mjs";
import { packageLabelOf } from "../../../lib/source-list-format.mjs";
import { fileIdRoot } from "@clerin/shader-engine/preprocess/include-resolver";
import type { RuntimeState, ViewerNavigationEntry } from "./runtime-state";
import type { WorkspaceRuntimeController } from "./workspace-runtime-controller";
import { traceRuntime } from "../runtime-trace";
import type { ViewerHelpDoc } from "../docs/help-doc-types";
import type { WorkbenchPagesSessionController } from "./workbench-pages-session";
import { tryGetModelFileId } from "./model-registry";
import { createHelpDocContentLoader } from "./routing-help-docs";

type TextFn = (
  state: RuntimeState,
  key: string,
  params?: Record<string, string | number>,
) => string;

type NavigateToEntryFn = (
  state: RuntimeState,
  entry: ViewerNavigationEntry,
  options?: { trackHistory?: boolean; clearForward?: boolean },
) => Promise<void>;

export type WorkbenchPagesSurfaceDeps = {
  text: TextFn;
  setStatus: (state: RuntimeState, text: string) => void;
  openFile: (state: RuntimeState, fileId: string, focusLine?: number, focusCol?: number) => Promise<void>;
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
  function hasEmbeddableCodeFile(): boolean {
    const model = state.editor.getModel();
    const currentModelFileId = model ? tryGetModelFileId(state, model) : null;
    const fileId = currentModelFileId ?? state.documentState.currentFileId ?? null;
    return !!fileId && state.documentState.filesById.has(fileId);
  }

  function quickStartRow(fileId: string): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "shader-ide-quick-start-row";
    button.title = fileId;
    const slash = fileId.lastIndexOf("/");
    const name = fileId.slice(slash + 1);
    const dot = name.lastIndexOf(".");
    const ext = dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
    const badge = document.createElement("span");
    badge.className = `shader-ide-quick-start-ext is-${ext}`;
    badge.textContent = ext;
    badge.setAttribute("aria-hidden", "true");
    const label = document.createElement("span");
    label.className = "shader-ide-quick-start-name";
    label.textContent = name;
    const folder = document.createElement("span");
    folder.className = "shader-ide-quick-start-folder";
    // "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl" -> "URP · ShaderLibrary"
    const folderPath = fileId.slice(fileIdRoot(fileId).length + 1, Math.max(0, slash));
    folder.textContent = folderPath ? `${packageLabelOf(fileId)} · ${folderPath}` : packageLabelOf(fileId);
    button.append(badge, label, folder);
    button.addEventListener("click", () => {
      void deps.openFile(state, fileId);
    });
    return button;
  }

  function renderEditorQuickStart(): void {
    const showQuickStart = state.workbenchState.activePageId === "code" && isQuickStartTabId(state.workbenchState.activeTabFileId);
    state.layout.quickStartEl.hidden = !showQuickStart;
    state.layout.editorEl.hidden = showQuickStart;
    if (!showQuickStart) {
      window.requestAnimationFrame(() => {
        state.editor.layout();
      });
      return;
    }

    const container = state.layout.quickStartEl;
    container.innerHTML = "";
    const page = document.createElement("div");
    page.className = "shader-ide-quick-start-page";

    const header = document.createElement("header");
    header.className = "shader-ide-quick-start-header";
    const heading = document.createElement("h2");
    heading.className = "shader-ide-quick-start-title";
    heading.textContent = deps.text(state, "quickstart.heading");
    const description = document.createElement("p");
    description.className = "shader-ide-quick-start-description";
    description.textContent = deps.text(state, "quickstart.description");
    header.append(heading, description);
    page.appendChild(header);

    const grid = document.createElement("div");
    grid.className = "shader-ide-quick-start-grid";
    for (const group of state.quickStartGroups) {
      const fileIds = group.fileIds.filter((fileId) => state.documentState.filesById.has(fileId));
      if (fileIds.length === 0) continue;
      const section = document.createElement("section");
      section.className = `shader-ide-quick-start-topic is-${group.kind}`;
      const title = document.createElement("h3");
      title.className = "shader-ide-quick-start-topic-title";
      title.textContent = deps.text(state, `quickstart.topic.${group.kind}.title` as ViewerTextKey);
      const note = document.createElement("p");
      note.className = "shader-ide-quick-start-topic-note";
      note.textContent = deps.text(state, `quickstart.topic.${group.kind}.note` as ViewerTextKey);
      const list = document.createElement("div");
      list.className = "shader-ide-quick-start-rows";
      for (const fileId of fileIds) list.appendChild(quickStartRow(fileId));
      section.append(title, note, list);
      grid.appendChild(section);
    }

    if (grid.childElementCount === 0) {
      const empty = document.createElement("p");
      empty.className = "shader-ide-quick-start-empty";
      empty.textContent = deps.text(state, "quickstart.empty");
      page.appendChild(empty);
    } else {
      page.appendChild(grid);
    }
    container.appendChild(page);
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

  function resolveHelpDocById(docId: string | null): ViewerHelpDoc | null {
    const key = String(docId || "").trim();
    if (!key) return null;
    return state.helpDocsById.get(key) || null;
  }

  function isDocsImageHref(href: string | null): boolean {
    const normalized = String(href || "").trim().toLowerCase();
    return /\.(?:png|jpe?g|webp|gif|svg)(?:[?#].*)?$/.test(normalized);
  }

  function closeDocsImageLightbox(): void {
    state.layout.docsLightboxEl.hidden = true;
    state.layout.docsLightboxEl.setAttribute("aria-hidden", "true");
    state.layout.docsLightboxImageEl.removeAttribute("src");
    state.layout.docsLightboxImageEl.alt = "";
    state.layout.docsLightboxCaptionEl.hidden = true;
    state.layout.docsLightboxCaptionEl.textContent = "";
  }

  function openDocsImageLightbox(src: string, altText: string): void {
    state.layout.docsLightboxImageEl.src = src;
    state.layout.docsLightboxImageEl.alt = altText;
    if (altText) {
      state.layout.docsLightboxCaptionEl.hidden = false;
      state.layout.docsLightboxCaptionEl.textContent = altText;
    } else {
      state.layout.docsLightboxCaptionEl.hidden = true;
      state.layout.docsLightboxCaptionEl.textContent = "";
    }
    state.layout.docsLightboxEl.hidden = false;
    state.layout.docsLightboxEl.setAttribute("aria-hidden", "false");
  }

  function decorateDocsMedia(): void {
    const anchors = state.layout.docsContentEl.querySelectorAll<HTMLAnchorElement>("a[href]");
    for (const anchor of anchors) {
      if (!isDocsImageHref(anchor.getAttribute("href"))) continue;
      if (!anchor.querySelector("img")) continue;
      anchor.classList.add("shader-ide-docs-image-link");
    }
  }

  function resolveDocsLinkTarget(anchor: HTMLAnchorElement): ViewerHelpDoc | null {
    if (anchor.target && anchor.target !== "_self") return null;
    let url: URL;
    try {
      url = new URL(anchor.href, window.location.href);
    } catch {
      return null;
    }
    if (url.origin !== window.location.origin || url.pathname !== window.location.pathname) return null;
    const docId = url.searchParams.get("doc");
    return docId ? state.helpDocsById.get(docId) ?? null : null;
  }

  function bindDocsImageLightbox(): void {
    state.layout.docsContentEl.addEventListener("click", (event) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      const anchor = target.closest<HTMLAnchorElement>("a[href]");
      if (!anchor || !state.layout.docsContentEl.contains(anchor)) return;
      if (!isDocsImageHref(anchor.getAttribute("href"))) {
        // Links between docs (`?doc=<id>`) switch the article in place.
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const linkedDoc = resolveDocsLinkTarget(anchor);
        if (!linkedDoc) return;
        event.preventDefault();
        selectHelpDoc(linkedDoc.docId);
        return;
      }
      const image = anchor.querySelector<HTMLImageElement>("img");
      if (!image) return;
      event.preventDefault();
      openDocsImageLightbox(anchor.href, image.alt || anchor.title || "");
    });

    state.layout.docsLightboxCloseEl.addEventListener("click", () => {
      closeDocsImageLightbox();
    });

    state.layout.docsLightboxEl.addEventListener("click", (event) => {
      if (event.target === state.layout.docsLightboxEl) {
        closeDocsImageLightbox();
      }
    });

    window.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !state.layout.docsLightboxEl.hidden) {
        closeDocsImageLightbox();
      }
    });
  }

  // Pages other than Documents embed only the doc index; bodies are fetched
  // once from the catalog JSON the first time a doc is shown.
  const loadHelpDocContent = createHelpDocContentLoader(
    state.layout.shellEl.closest<HTMLElement>("[data-shader-ide-root]")?.dataset.helpCatalogUrl || "",
    state.locale,
    state.helpDocsById,
  );
  let renderedHelpDocId: string | null = null;

  async function ensureHelpDocContent(doc: ViewerHelpDoc | null): Promise<boolean> {
    if (!doc) return false;
    if (doc.contentLoaded) return true;
    return (await loadHelpDocContent()) && doc.contentLoaded;
  }

  function listHelpDocs(): Array<{ doc: ViewerHelpDoc; sectionLabel: string }> {
    return state.helpCatalog.sections.flatMap((section) =>
      section.docs.map((doc) => ({ doc, sectionLabel: section.label })));
  }

  function formatHelpDocDate(iso: string): string {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!match) return iso;
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    try {
      return new Intl.DateTimeFormat(state.locale, { dateStyle: "medium" }).format(date);
    } catch {
      return iso;
    }
  }

  function selectHelpDoc(docId: string): void {
    state.activeHelpDocId = docId;
    deps.session.persistSessionSnapshot(undefined, { resume: true });
    renderFilesList(state.documentState.currentFileId);
    renderActiveHelpDoc();
  }

  function buildHelpDocHeader(doc: ViewerHelpDoc, sectionLabel: string): HTMLElement {
    const header = document.createElement("header");
    header.className = "shader-ide-docs-header";
    const eyebrow = document.createElement("p");
    eyebrow.className = "shader-ide-docs-eyebrow";
    const section = document.createElement("span");
    section.textContent = sectionLabel;
    eyebrow.append(section);
    if (doc.updated) {
      const updated = document.createElement("time");
      updated.dateTime = doc.updated;
      updated.textContent = deps.text(state, "docs.meta.updated", { date: formatHelpDocDate(doc.updated) });
      eyebrow.append(updated);
    }
    const title = document.createElement("h1");
    title.className = "shader-ide-docs-title";
    title.textContent = doc.title;
    header.append(eyebrow, title);
    if (doc.summary) {
      const lead = document.createElement("p");
      lead.className = "shader-ide-docs-lead";
      lead.textContent = doc.summary;
      header.append(lead);
    }
    if (doc.fallbackLocale) {
      const note = document.createElement("p");
      note.className = "shader-ide-docs-fallback";
      note.textContent = deps.text(state, "docs.fallback.notice");
      header.append(note);
    }
    return header;
  }

  function buildHelpDocPager(index: number, docs: Array<{ doc: ViewerHelpDoc; sectionLabel: string }>): HTMLElement | null {
    const prev = docs[index - 1]?.doc;
    const next = docs[index + 1]?.doc;
    if (!prev && !next) return null;
    const nav = document.createElement("nav");
    nav.className = "shader-ide-docs-pager";
    const link = (doc: ViewerHelpDoc | undefined, kind: "prev" | "next"): HTMLElement => {
      if (!doc) {
        const spacer = document.createElement("span");
        spacer.setAttribute("aria-hidden", "true");
        return spacer;
      }
      const anchor = document.createElement("a");
      anchor.className = `shader-ide-docs-pager-link is-${kind}`;
      const url = new URL(window.location.href);
      url.searchParams.set("doc", doc.docId);
      anchor.href = url.toString();
      const label = document.createElement("span");
      label.className = "shader-ide-docs-pager-label";
      label.textContent = deps.text(state, kind === "prev" ? "docs.pager.prev" : "docs.pager.next");
      const title = document.createElement("span");
      title.className = "shader-ide-docs-pager-title";
      title.textContent = doc.title;
      anchor.append(label, title);
      anchor.addEventListener("click", (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
        event.preventDefault();
        selectHelpDoc(doc.docId);
      });
      return anchor;
    };
    nav.append(link(prev, "prev"), link(next, "next"));
    return nav;
  }

  function renderHelpDocMessage(key: "docs.empty.notFound" | "docs.loading" | "docs.loadFailed"): void {
    closeDocsImageLightbox();
    const message = document.createElement("p");
    message.className = "shader-ide-docs-message";
    message.textContent = deps.text(state, key);
    state.layout.docsContentEl.replaceChildren(message);
    resetDocsTocState(state);
    hideDocsToc(state);
  }

  function renderActiveHelpDoc(): void {
    const docs = listHelpDocs();
    const active = resolveHelpDocById(state.activeHelpDocId) || docs[0]?.doc || null;
    if (!active) {
      renderHelpDocMessage("docs.empty.notFound");
      return;
    }
    state.activeHelpDocId = active.docId;
    if (deps.session.isDocsPageActive()) {
      const url = new URL(window.location.href);
      if (url.searchParams.get("doc") !== active.docId) {
        url.searchParams.set("doc", active.docId);
        window.history.replaceState(window.history.state, "", url.toString());
      }
    }
    if (!active.contentLoaded) {
      renderedHelpDocId = null;
      renderHelpDocMessage("docs.loading");
      void ensureHelpDocContent(active).then((ok) => {
        if (state.activeHelpDocId !== active.docId) return;
        if (ok) renderActiveHelpDoc();
        else renderHelpDocMessage("docs.loadFailed");
      });
      return;
    }

    const index = docs.findIndex((entry) => entry.doc === active);
    const body = document.createElement("div");
    body.className = "shader-ide-docs-body";
    body.setAttribute("data-ide-docs-body", "");
    const html = String(active.html || "").trim();
    if (html) {
      body.innerHTML = html;
    } else {
      const fallback = document.createElement("pre");
      fallback.textContent = active.markdown;
      body.append(fallback);
    }
    const parts: HTMLElement[] = [buildHelpDocHeader(active, docs[index]?.sectionLabel || ""), body];
    const pager = buildHelpDocPager(index, docs);
    if (pager) parts.push(pager);
    state.layout.docsContentEl.replaceChildren(...parts);
    closeDocsImageLightbox();
    decorateDocsMedia();
    renderDocsToc(state);
    if (renderedHelpDocId !== active.docId) {
      renderedHelpDocId = active.docId;
      state.layout.docsPageEl.scrollTop = 0;
    }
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
    renderEditorQuickStart();
  }

  function resolveGraphRootDatasetFileId(): string | null {
    const candidate = String(state.layout.graphRootEl.dataset.fileId || "").trim();
    return candidate && state.documentState.filesById.has(candidate) ? candidate : null;
  }

  function ensureGraphRootDataset(): void {
    state.layout.graphRootEl.dataset.viewerVersion = state.manifest.versionDir;
    const fileId = state.graphSelectedFileId
      || resolveGraphRootDatasetFileId()
      || state.manifest.initialFileId
      || state.manifest.files[0]?.fileId
      || "";
    if (fileId) {
      state.layout.graphRootEl.dataset.fileId = fileId;
    } else {
      delete state.layout.graphRootEl.dataset.fileId;
    }
  }

  function selectGraphRootFromFilesPanel(fileId: string): void {
    if (!fileId || !state.documentState.filesById.has(fileId)) return;
    state.graphSelectedFileId = fileId;
    ensureGraphRootDataset();
    renderFilesList(fileId);
    deps.session.persistSessionSnapshot(undefined, { resume: true });
    dispatchShaderRefGraphSetRoot(state.layout.graphRootEl, { fileId });
  }

  // The viewer's files and include graph (Index v6, see bootstrap loadManifest) with the
  // workspace laid over them: its files, and their includes as the analysis worker resolves
  // them (`state.virtualIncludeEdgesBySource`). The graph page is read once per page load.
  function graphManifestWithWorkspace(): ReferenceGraphManifest {
    const workspaceFiles = listVirtualWorkspaceFiles(state.virtualWorkspace);
    return {
      files: [
        ...state.manifest.files,
        ...workspaceFiles.map((file) => ({
          fileId: file.fileId,
          fileKey: file.fileId,
          displayPath: file.path,
          language: file.language,
          workspace: true,
        })),
      ],
      includeGraph: [
        ...state.manifest.includeGraph,
        ...workspaceFiles.flatMap((file) => state.virtualIncludeEdgesBySource.get(file.fileId) || []),
      ],
    };
  }

  // "Show in Graph" (Shaders and workspace menus): the graph with this file as its root. From
  // another page it is a page load, as the feature navigation is, so the graph reads the
  // workspace as it is now (edits are committed on leaving the page).
  function showFileInGraph(fileId: string): void {
    if (!state.documentState.filesById.has(fileId)) return;
    if (state.workbenchState.activePageId === "graph") {
      selectGraphRootFromFilesPanel(fileId);
      return;
    }
    window.location.assign(deps.session.buildWorkbenchNavigationUrl("graph", { fileId }).toString());
  }

  async function ensureGraphPageMounted(): Promise<void> {
    ensureGraphRootDataset();
    if (state.graphBootstrapped) return;
    if (state.graphBootstrapPromise) {
      await state.graphBootstrapPromise;
      return;
    }
    state.graphBootstrapPromise = import("../../reference-graph/reference-graph")
      .then(({ mountShaderReferenceGraphs }) => {
        // The graph moved to another file or changed its settings: mark the file, keep the session.
        state.layout.graphRootEl.addEventListener(SHADER_REFGRAPH_STATE_CHANGED_EVENT, (event: Event) => {
          const { fileId } = (event as CustomEvent<ShaderRefGraphStateChangedDetail>).detail;
          if (!deps.session.isGraphPageActive()) return;
          if (state.documentState.filesById.has(fileId)) state.graphSelectedFileId = fileId;
          renderFilesList(fileId);
          deps.session.persistSessionSnapshot(undefined, { resume: true });
        });
        mountShaderReferenceGraphs([state.layout.graphRootEl], graphManifestWithWorkspace(), {
          menuEl: state.layout.workspaceContextMenuEl,
          loadShaderStructure: shaderStructureOf,
          treeListEl: state.layout.includeTreeListEl,
          findFile: () => {
            if (!state.sideViews.isShown("files")) state.sideViews.show("files");
            state.layout.filesSearchInputEl.focus();
            state.layout.filesSearchInputEl.select();
          },
        });
        state.graphBootstrapped = true;
      })
      .finally(() => {
        state.graphBootstrapPromise = null;
      });
    await state.graphBootstrapPromise;
  }

  function updateSymbolsPageState(): void {
    if (state.projectSymbolsReady) {
      state.layout.symbolsSummaryEl.textContent = deps.text(state, "layout.symbols.summary.ready", {
        symbolCount: state.projectSymbolCount,
      });
      state.layout.symbolsDetailEl.textContent = deps.text(state, "layout.symbols.detail.ready");
      return;
    }
    if (state.projectSymbolsFailed) {
      state.layout.symbolsSummaryEl.textContent = getViewerText(state.locale, "status.symbol.failed.text");
      state.layout.symbolsDetailEl.textContent = getViewerText(
        state.locale,
        "status.symbol.failed.title",
      );
      return;
    }
    state.layout.symbolsSummaryEl.textContent = getViewerText(state.locale, "layout.symbols.summary.loading");
    state.layout.symbolsDetailEl.textContent = getViewerText(state.locale, "layout.symbols.detail.loading");
  }

  function syncIndexKindFilterOptions(): void {
    const select = state.layout.indexKindSelectEl;
    const previous = String(state.indexKindFilter || "all").trim().toLowerCase() || "all";
    const options = state.indexKindOptions.length > 0 ? state.indexKindOptions : ["all"];
    const renderKey = `${state.locale}\u0000${options.join("\u0001")}`;
    if (state.indexKindOptionsRenderKey !== renderKey || select.options.length !== options.length) {
      select.innerHTML = "";
      for (const optionValue of options) {
        const option = document.createElement("option");
        option.value = optionValue;
        const kindKey = `index.kind.${optionValue}`;
        option.textContent = optionValue === "all"
          ? deps.text(state, "index.kind.all")
          : (kindKey in EN_TEXT ? deps.text(state, kindKey as ViewerTextKey) : optionValue);
        select.appendChild(option);
      }
      state.indexKindOptionsRenderKey = renderKey;
    }
    state.indexKindFilter = options.includes(previous) ? previous : "all";
    select.value = state.indexKindFilter;
  }

  async function openIndexEntryInViewer(entry: ViewerIndexSymbolEntry): Promise<void> {
    if (!state.documentState.filesById.has(entry.fileId)) return;
    state.workbenchState.activePageId = "code";
    applyWorkbenchPageState();
    renderFeatureNavigation();
    deps.session.syncActivePageRoutePath();
    await deps.navigateToEntry(state, {
      fileId: entry.fileId,
      line: entry.line,
      col: entry.col,
    }, {
      trackHistory: true,
      clearForward: true,
    });
  }

  // Package and file type chips. Both are multi-select; an empty
  // list means no filter. Chips sit under the search box, always visible.
  const INDEX_PACKAGES = ["URP", "URP_CONFIG", "CORE", "BUILTIN"];
  const INDEX_PACKAGE_LABELS: Record<string, string> = { URP: "URP", URP_CONFIG: "URP Config", CORE: "Core", BUILTIN: "Built-in" };
  const INDEX_TYPES = [".shader", ".hlsl", ".cginc", ".compute"];
  const packageOfFileId = (fileId: string) => /^<([^>]+)>/.exec(fileId)?.[1] ?? "";
  const typeOfFileId = (fileId: string) => {
    const dot = fileId.lastIndexOf(".");
    const ext = dot >= 0 ? fileId.slice(dot).toLowerCase() : "";
    return ext === ".hlsli" ? ".hlsl" : ext === ".cg" ? ".cginc" : ext;
  };

  function renderIndexFilters(): void {
    const el = state.layout.indexFiltersEl;
    el.replaceChildren();
    const group = (label: string, values: string[], selected: string[], text: (value: string) => string) => {
      const section = document.createElement("div");
      section.className = "shader-ide-index-filter-group";
      section.setAttribute("role", "group");
      section.setAttribute("aria-label", label);
      const heading = document.createElement("span");
      heading.className = "shader-ide-files-filter-heading";
      heading.textContent = label;
      section.appendChild(heading);
      for (const value of values) {
        const on = selected.includes(value);
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = `shader-ide-files-chip${on ? " is-on" : ""}`;
        chip.setAttribute("aria-pressed", on ? "true" : "false");
        chip.textContent = text(value);
        chip.addEventListener("click", () => {
          const at = selected.indexOf(value);
          if (at >= 0) selected.splice(at, 1);
          else selected.push(value);
          deps.session.persistSessionSnapshot(undefined, { resume: true });
          renderIndexPage();
        });
        section.appendChild(chip);
      }
      return section;
    };
    el.append(
      group(deps.text(state, "files.filter.packages"), INDEX_PACKAGES, state.indexPackageFilter, (v) => INDEX_PACKAGE_LABELS[v] ?? v),
      group(deps.text(state, "files.filter.types"), INDEX_TYPES, state.indexTypeFilter, (v) => v),
    );
    if (state.indexPackageFilter.length + state.indexTypeFilter.length > 0) {
      const reset = document.createElement("button");
      reset.type = "button";
      reset.className = "shader-ide-files-filter-reset";
      reset.textContent = deps.text(state, "files.filter.reset");
      reset.addEventListener("click", () => {
        state.indexPackageFilter.length = 0;
        state.indexTypeFilter.length = 0;
        deps.session.persistSessionSnapshot(undefined, { resume: true });
        renderIndexPage();
      });
      el.appendChild(reset);
    }
  }

  // Index search state in the address: ?q=&kind=&pkg=&type=.
  // Read once on the first Index render (overrides the restored session), then
  // kept in sync with replaceState so a search can be shared as a link.
  let indexUrlStateRead = false;
  function readIndexUrlState(): void {
    if (indexUrlStateRead) return;
    indexUrlStateRead = true;
    const params = new URL(window.location.href).searchParams;
    const list = (key: string, allowed: string[]) =>
      (params.get(key) || "").split(",").map((v) => v.trim()).filter((v) => allowed.includes(v));
    if (params.has("q")) state.indexQuery = params.get("q") || "";
    if (params.has("kind")) state.indexKindFilter = (params.get("kind") || "all").toLowerCase();
    if (params.has("pkg")) state.indexPackageFilter.splice(0, Infinity, ...list("pkg", INDEX_PACKAGES));
    if (params.has("type")) state.indexTypeFilter.splice(0, Infinity, ...list("type", INDEX_TYPES));
    if (state.layout.indexSearchInputEl.value !== state.indexQuery) state.layout.indexSearchInputEl.value = state.indexQuery;
  }

  function writeIndexUrlState(): void {
    if (!deps.session.isIndexPageActive()) return;
    const url = new URL(window.location.href);
    const set = (key: string, value: string) => {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    };
    set("q", state.indexQuery.trim());
    set("kind", state.indexKindFilter === "all" ? "" : state.indexKindFilter);
    set("pkg", state.indexPackageFilter.join(","));
    set("type", state.indexTypeFilter.join(","));
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", url);
  }

  function renderIndexPage(): void {
    state.layout.indexTitleEl.textContent = deps.text(state, "index.title");
    state.layout.indexDescriptionEl.textContent = deps.text(state, "index.description");
    readIndexUrlState();
    syncIndexKindFilterOptions();
    renderIndexFilters();
    writeIndexUrlState();

    const isLoading = !state.projectSymbolsReady && !state.projectSymbolsFailed && state.projectIndexEntries.length === 0;
    const isFailed = state.projectSymbolsFailed && state.projectIndexEntries.length === 0;

    if (isLoading) {
      state.layout.indexListEl.innerHTML = "";
      state.layout.indexSummaryEl.textContent = deps.text(state, "index.summary.loading");
      state.layout.indexEmptyEl.textContent = deps.text(state, "index.empty.loading");
      state.layout.indexEmptyEl.hidden = false;
      return;
    }

    if (isFailed) {
      state.layout.indexListEl.innerHTML = "";
      state.layout.indexSummaryEl.textContent = deps.text(state, "index.summary.failed");
      state.layout.indexEmptyEl.textContent = deps.text(state, "index.empty.failed");
      state.layout.indexEmptyEl.hidden = false;
      return;
    }

    const queryResult = querySymbolIndex(
      state.indexQueryCache,
      state.projectIndexEntries,
      state.indexQuery,
      state.indexKindFilter,
    );
    const packages = state.indexPackageFilter;
    const types = state.indexTypeFilter;
    const filteredEntries = packages.length + types.length === 0
      ? queryResult.entries
      : queryResult.entries.filter((entry) =>
        (packages.length === 0 || packages.includes(packageOfFileId(entry.fileId)))
        && (types.length === 0 || types.includes(typeOfFileId(entry.fileId))));
    const result = renderSymbolIndexEntries({
      entries: filteredEntries,
      listEl: state.layout.indexListEl,
      emptyEl: state.layout.indexEmptyEl,
      onNavigate: (entry) => {
        void openIndexEntryInViewer(entry);
      },
      getPositionLabel: (entry) => deps.text(state, "index.item.position", {
        fileId: entry.fileId,
        line: entry.line,
        col: entry.col,
      }),
      goToLabel: deps.text(state, "index.item.goTo"),
      symbolPageLabel: deps.text(state, "index.item.symbolPage"),
    });

    if (result.visible === 0) {
      state.layout.indexEmptyEl.textContent = deps.text(state, "index.empty.filtered");
      state.layout.indexEmptyEl.hidden = false;
    }

    const kindLabel = state.indexKindFilter === "all"
      ? deps.text(state, "index.kindLabel.all")
      : (`index.kind.${state.indexKindFilter}` in EN_TEXT
        ? deps.text(state, `index.kind.${state.indexKindFilter}` as ViewerTextKey)
        : state.indexKindFilter);
    state.layout.indexSummaryEl.textContent = deps.text(state, "index.summary.ready", {
      visible: result.visible,
      total: queryResult.total,
      kind: kindLabel,
    });
  }

  function renderFilesList(activeFileId: string | null): void {
    applyFilesPanelModeState();
    const resolvedActiveFileId = deps.session.isGraphPageActive()
      ? (resolveGraphRootDatasetFileId() || state.graphSelectedFileId || activeFileId)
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
        onSelect: (docId) => selectHelpDoc(docId),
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
          selectGraphRootFromFilesPanel(fileId);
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
      ensureGraphRootDataset();
      state.graphSelectedFileId = resolveGraphRootDatasetFileId();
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
      closeDocsImageLightbox();
      hideDocsToc(state);
    }
    state.layout.tabStripEl.hidden = !isCodePage;
    state.layout.symbolsPageEl.classList.remove("is-active");
    state.layout.shortcutsPageEl.classList.remove("is-active");
    state.layout.symbolsPageEl.hidden = true;
    state.layout.shortcutsPageEl.hidden = true;
    if (deps.session.isEditWorkspacePageActive() && !state.workspaceEditModeInitialized) {
      state.uiState.isEditable = state.embedSurface !== "code" || state.embedMode === "editable";
      state.workspaceEditModeInitialized = true;
    }
    applyFilesPanelModeState();
    deps.applyEditorModeState(state, false);
    if (isDocsPage) {
      renderActiveHelpDoc();
    } else if (isIndexPage) {
      renderIndexPage();
    } else if (isGraphPage) {
      void ensureGraphPageMounted().catch((error) => {
        console.error("[shader-ide] graph bootstrap failed", error);
        deps.setStatus(state, String(error instanceof Error ? error.message : error));
      });
    } else {
      ensureGraphRootDataset();
      deps.applyAllKnownDiagnostics(state);
    }
    renderFilesList(state.documentState.currentFileId);
    renderEditorQuickStart();
    window.requestAnimationFrame(() => {
      if (isCodePage) {
        state.editor.layout();
      }
    });
  }

  function syncProjectSymbolUiState(): void {
    updateSymbolsPageState();
    if (deps.session.isIndexPageActive()) {
      renderIndexPage();
    }
  }

  bindDocsImageLightbox();

  return {
    renderTabStrip,
    renderFilesList,
    renderIndexPage,
    renderFeatureNavigation,
    syncLanguageSelector,
    buildLanguageSwitchUrl,
    applyWorkbenchPageState,
    syncToolbarTransferButtons: applyFilesPanelModeState,
    syncProjectSymbolUiState,
    resolveHelpDocById,
    ensureHelpDocContent,
    showFileInGraph,
  };
}
