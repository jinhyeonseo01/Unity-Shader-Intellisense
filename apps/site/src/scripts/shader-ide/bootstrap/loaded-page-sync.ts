import { parsePackageRoutePath } from "../../../lib/ide-file-routes.mjs";
import { SITE_NAME } from "../../../lib/site-config";
import { sourcePageTitle, type SourceVersions } from "../../../lib/source-page-seo";
import { normalizeRoutePath } from "./routing-locale";

// The document title and the panels under the IDE (page intro, symbol, full
// source) are built for the page that was loaded. The IDE moves between files
// and pages by rewriting the address only, so they follow the address: on the
// loaded page they are its own; on another package file's address the title
// is the one that file's page is built with, elsewhere the site name, and the
// panels, which describe the loaded page, are hidden.
const LOADED_PAGE_PANEL_SELECTOR = "[data-ide-page-intro], [data-ide-symbol-panel], [data-ide-file-source-index]";

export function createLoadedPageSync(root: HTMLElement): () => void {
  const loadedPath = normalizeRoutePath(window.location.pathname);
  const loadedTitle = document.title;
  const versions = parseSourceVersions(root.dataset.sourceVersions);
  const panels = [...document.querySelectorAll<HTMLElement>(LOADED_PAGE_PANEL_SELECTOR)];
  return () => {
    const path = normalizeRoutePath(window.location.pathname);
    const onLoadedPage = path === loadedPath;
    for (const panel of panels) panel.hidden = !onLoadedPage;
    const title = onLoadedPage ? loadedTitle : titleOfAddress(path, versions);
    if (document.title !== title) document.title = title;
  };
}

function titleOfAddress(path: string, versions: SourceVersions | null): string {
  const parsed = parsePackageRoutePath(path);
  if (!parsed?.isFile || !versions) return SITE_NAME;
  return sourcePageTitle([parsed.scope, ...parsed.segments].join("/"), versions);
}

function parseSourceVersions(raw: string | undefined): SourceVersions | null {
  try {
    const value = JSON.parse(raw || "null") as Partial<SourceVersions> | null;
    return typeof value?.package === "string" && typeof value.editor === "string"
      ? { package: value.package, editor: value.editor }
      : null;
  } catch {
    return null;
  }
}
