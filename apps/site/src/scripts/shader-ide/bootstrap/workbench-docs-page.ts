// The Documents page: one help article with its header, pager, contents list and enlarged images.
import { hideDocsToc, renderDocsToc, resetDocsTocState } from "../docs/toc";
import type { ViewerHelpDoc } from "../docs/help-doc-types";
import type { TextFn } from "./controller-types";
import { createHelpDocContentLoader } from "./routing-help-docs";
import type { RuntimeState } from "./runtime-state-types";
import type { WorkbenchPagesSessionController } from "./workbench-pages-session";

export type DocsPageDeps = {
  text: TextFn;
  session: Pick<WorkbenchPagesSessionController, "isDocsPageActive" | "persistSessionSnapshot">;
  /** The sitemap marks the open article. */
  renderFilesList: () => void;
};

export type DocsPageController = {
  render: () => void;
  /** Closes what the page shows over other pages. */
  leave: () => void;
  selectHelpDoc: (docId: string) => void;
  resolveHelpDocById: (docId: string | null) => ViewerHelpDoc | null;
  /** Loads the doc body when only the index was embedded; false on failure. */
  ensureHelpDocContent: (doc: ViewerHelpDoc | null) => Promise<boolean>;
};

export function createDocsPageController(state: RuntimeState, deps: DocsPageDeps): DocsPageController {
  function resolveHelpDocById(docId: string | null): ViewerHelpDoc | null {
    const key = String(docId || "").trim();
    if (!key) return null;
    return state.helpDocsById.get(key) || null;
  }

  function isDocsImageHref(href: string | null): boolean {
    const normalized = String(href || "").trim().toLowerCase();
    return /\.(?:png|jpe?g|webp|gif|svg)(?:[?#].*)?$/.test(normalized);
  }

  function closeImage(): void {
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
      closeImage();
    });

    state.layout.docsLightboxEl.addEventListener("click", (event) => {
      if (event.target === state.layout.docsLightboxEl) {
        closeImage();
      }
    });

    window.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !state.layout.docsLightboxEl.hidden) {
        closeImage();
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
    deps.renderFilesList();
    render();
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
    closeImage();
    const message = document.createElement("p");
    message.className = "shader-ide-docs-message";
    message.textContent = deps.text(state, key);
    state.layout.docsContentEl.replaceChildren(message);
    resetDocsTocState(state);
    hideDocsToc(state);
  }

  function render(): void {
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
        if (ok) render();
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
    closeImage();
    decorateDocsMedia();
    renderDocsToc(state);
    if (renderedHelpDocId !== active.docId) {
      renderedHelpDocId = active.docId;
      state.layout.docsPageEl.scrollTop = 0;
    }
  }

  function leave(): void {
    closeImage();
    hideDocsToc(state);
  }

  bindDocsImageLightbox();

  return { render, leave, selectHelpDoc, resolveHelpDocById, ensureHelpDocContent };
}
