export type ViewerDocsTocEntry = {
  id: string;
  level: number;
  text: string;
  headingEl: HTMLHeadingElement;
  linkEl: HTMLButtonElement;
};

type DocsTocRuntimeState = {
  docsTocEntries: ViewerDocsTocEntry[];
  docsTocActiveId: string | null;
  docsTocResizeObserver: ResizeObserver | null;
  layout: {
    docsPageEl: HTMLElement;
    docsTocEl: HTMLElement;
    docsTocListEl: HTMLElement;
    docsContentEl: HTMLElement;
  };
};

// Show TOC only when docs page has enough horizontal room for content + right sidebar.
const DOCS_TOC_MIN_WIDTH_PX = 1000;
const DOCS_TOC_SCROLL_OFFSET_PX = 96;
// Smooth-scroll landing can end at fractional pixels (e.g. 96.2px), so keep a tiny
// tolerance to prevent TOC active marker drifting to the previous heading.
const DOCS_TOC_ACTIVE_TOLERANCE_PX = 2;
// Near the document bottom, target headings cannot always reach the offset line.
// In that range, prefer the heading closest to the offset to avoid TOC mismatch.
const DOCS_TOC_BOTTOM_SNAP_RANGE_PX = DOCS_TOC_SCROLL_OFFSET_PX;

function slugifyDocsHeading(text: string): string {
  const normalized = String(text || "")
    .trim()
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[!"#$%&'()*+,./:;<=>?@[\\\]^`{|}~]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  return normalized || "section";
}

function ensureDocsHeadingId(heading: HTMLHeadingElement, usedIds: Set<string>): string {
  const existingId = String(heading.id || "").trim();
  if (existingId && !usedIds.has(existingId)) {
    usedIds.add(existingId);
    return existingId;
  }

  const text = String(heading.textContent || "").trim();
  const baseSlug = slugifyDocsHeading(text);
  let candidate = baseSlug;
  let suffix = 2;
  while (usedIds.has(candidate)) {
    candidate = `${baseSlug}-${suffix}`;
    suffix += 1;
  }
  heading.id = candidate;
  usedIds.add(candidate);
  return candidate;
}

function setDocsTocActiveEntry(state: DocsTocRuntimeState, docId: string | null): void {
  if (state.docsTocActiveId === docId) return;
  state.docsTocActiveId = docId;
  for (const entry of state.docsTocEntries) {
    entry.linkEl.classList.toggle("is-active", entry.id === docId);
  }
}

export function resetDocsTocState(state: DocsTocRuntimeState): void {
  state.layout.docsTocListEl.replaceChildren();
  state.docsTocEntries = [];
  state.docsTocActiveId = null;
}

export function hideDocsToc(state: DocsTocRuntimeState): void {
  state.layout.docsPageEl.classList.remove("is-docs-toc-visible");
  state.layout.docsTocEl.hidden = true;
}

export function syncDocsTocVisibility(state: DocsTocRuntimeState): void {
  const hasEntries = state.docsTocEntries.length > 0;
  const hasSpace = state.layout.docsPageEl.clientWidth >= DOCS_TOC_MIN_WIDTH_PX;
  const visible = hasEntries && hasSpace;
  state.layout.docsPageEl.classList.toggle("is-docs-toc-visible", visible);
  state.layout.docsTocEl.hidden = !visible;
}

export function syncDocsTocActiveFromScroll(state: DocsTocRuntimeState): void {
  if (state.docsTocEntries.length === 0) {
    setDocsTocActiveEntry(state, null);
    return;
  }
  const pageEl = state.layout.docsPageEl;
  const pageTop = pageEl.getBoundingClientRect().top;
  const threshold = DOCS_TOC_SCROLL_OFFSET_PX + DOCS_TOC_ACTIVE_TOLERANCE_PX;
  let activeId = state.docsTocEntries[0].id;
  let activeDistance = Number.POSITIVE_INFINITY;
  let firstBelowThreshold: { id: string; distance: number } | null = null;
  for (const entry of state.docsTocEntries) {
    const headingTop = entry.headingEl.getBoundingClientRect().top - pageTop;
    if (headingTop <= threshold) {
      activeId = entry.id;
      activeDistance = Math.abs(threshold - headingTop);
      continue;
    }
    firstBelowThreshold = {
      id: entry.id,
      distance: Math.abs(headingTop - threshold),
    };
    break;
  }
  if (firstBelowThreshold) {
    const maxScrollTop = Math.max(0, pageEl.scrollHeight - pageEl.clientHeight);
    const remaining = Math.max(0, maxScrollTop - pageEl.scrollTop);
    const isNearBottom = remaining <= DOCS_TOC_BOTTOM_SNAP_RANGE_PX;
    if (isNearBottom && firstBelowThreshold.distance < activeDistance) {
      activeId = firstBelowThreshold.id;
    }
  }
  setDocsTocActiveEntry(state, activeId);
}

export function scrollDocsHeadingIntoView(state: DocsTocRuntimeState, entry: ViewerDocsTocEntry): void {
  const pageTop = state.layout.docsPageEl.getBoundingClientRect().top;
  const headingTop = entry.headingEl.getBoundingClientRect().top;
  const nextScrollTop = state.layout.docsPageEl.scrollTop + (headingTop - pageTop) - DOCS_TOC_SCROLL_OFFSET_PX;
  state.layout.docsPageEl.scrollTo({
    top: Math.max(0, nextScrollTop),
    behavior: "smooth",
  });
  setDocsTocActiveEntry(state, entry.id);
}

export function renderDocsToc(state: DocsTocRuntimeState): void {
  resetDocsTocState(state);

  const headings = Array.from(
    state.layout.docsContentEl.querySelectorAll<HTMLHeadingElement>("[data-ide-docs-body] :is(h2, h3, h4)"),
  );
  if (headings.length === 0) {
    hideDocsToc(state);
    return;
  }

  const usedIds = new Set<string>();
  const rawEntries: Array<{ id: string; level: number; text: string; headingEl: HTMLHeadingElement }> = [];
  for (const heading of headings) {
    const textValue = String(heading.textContent || "").trim();
    if (!textValue) continue;
    const level = Number(heading.tagName.replace(/^H/i, ""));
    if (!Number.isFinite(level)) continue;
    const id = ensureDocsHeadingId(heading, usedIds);
    rawEntries.push({
      id,
      level,
      text: textValue,
      headingEl: heading,
    });
  }

  if (rawEntries.length === 0) {
    hideDocsToc(state);
    return;
  }

  const baseLevel = rawEntries.reduce((minLevel, entry) => Math.min(minLevel, entry.level), rawEntries[0]!.level);
  const fragment = document.createDocumentFragment();
  state.docsTocEntries = rawEntries.map((entry) => {
    const normalizedLevel = Math.max(1, Math.min(4, entry.level - baseLevel + 1));
    const button = document.createElement("button");
    button.type = "button";
    button.className = `shader-ide-docs-toc-link is-level-${normalizedLevel}`;
    button.dataset.ideDocsTocId = entry.id;
    button.textContent = entry.text;
    button.title = entry.text;
    const tocEntry: ViewerDocsTocEntry = {
      ...entry,
      level: normalizedLevel,
      linkEl: button,
    };
    button.addEventListener("click", () => {
      scrollDocsHeadingIntoView(state, tocEntry);
    });
    fragment.appendChild(button);
    return tocEntry;
  });

  state.layout.docsTocListEl.appendChild(fragment);
  syncDocsTocVisibility(state);
  syncDocsTocActiveFromScroll(state);
}

export function registerDocsTocResizeObserver(state: DocsTocRuntimeState): void {
  if (typeof ResizeObserver !== "function") {
    window.addEventListener("resize", () => {
      syncDocsTocVisibility(state);
    });
    return;
  }
  const observer = new ResizeObserver(() => {
    syncDocsTocVisibility(state);
  });
  observer.observe(state.layout.docsPageEl);
  state.docsTocResizeObserver = observer;
}
