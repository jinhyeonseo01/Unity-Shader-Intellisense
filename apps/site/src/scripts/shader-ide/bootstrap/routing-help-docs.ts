import type {
  ViewerHelpCatalog,
  ViewerHelpDoc,
  ViewerHelpLocale,
  ViewerHelpSection,
} from "../docs/help-doc-types";
import type { ViewerLocale } from "../i18n";

export function parseHelpDocIdFromUrl(url: URL = new URL(window.location.href)): string | null {
  const raw = String(url.searchParams.get("doc") || "").trim();
  return raw || null;
}

type Loose = Record<string, unknown> | null | undefined;

function parseHelpDoc(value: unknown): ViewerHelpDoc | null {
  const raw = value as Loose;
  const docId = String(raw?.docId || "").trim();
  const title = String(raw?.title || "").trim();
  if (!docId || !title) return null;
  const markdown = String(raw?.markdown || "");
  const html = String(raw?.html || "");
  const fallbackLocale = String(raw?.fallbackLocale || "").trim();
  return {
    docId,
    title,
    summary: String(raw?.summary || "").trim(),
    updated: String(raw?.updated || "").trim(),
    aliases: Array.isArray(raw?.aliases) ? (raw.aliases as unknown[]).map((alias: unknown) => String(alias || "").trim()).filter(Boolean) : [],
    fallbackLocale: (fallbackLocale || null) as ViewerHelpLocale | null,
    contentLoaded: raw?.contentLoaded === true || !!markdown || !!html,
    markdown,
    html,
  };
}

/** Parses a catalog payload (the embedded script tag or the catalog JSON). */
export function parseHelpCatalogPayload(parsed: unknown, locale: ViewerLocale): ViewerHelpCatalog | null {
  const catalog = parsed as Partial<ViewerHelpCatalog> | null;
  if (!catalog || catalog.locale !== locale || !Array.isArray(catalog.sections)) return null;
  return {
    locale,
    sections: catalog.sections
      .map((section): ViewerHelpSection | null => {
        const raw = section as Loose;
        const sectionId = String(raw?.sectionId || "").trim();
        const label = String(raw?.label || "").trim();
        if (!sectionId || !label) return null;
        const docsRaw: unknown[] = Array.isArray(raw?.docs) ? raw.docs : [];
        const docs = docsRaw.map(parseHelpDoc).filter((doc): doc is ViewerHelpDoc => !!doc);
        if (docs.length === 0) return null;
        return { sectionId: sectionId as ViewerHelpSection["sectionId"], label, docs };
      })
      .filter((section): section is ViewerHelpSection => !!section),
  };
}

export function parsePreloadedHelpCatalog(
  root: HTMLElement,
  locale: ViewerLocale,
): ViewerHelpCatalog | null {
  const payloadEl = root.querySelector<HTMLScriptElement>("[data-ide-help-catalog]");
  const raw = String(payloadEl?.textContent || "").trim();
  if (!raw) return null;
  try {
    return parseHelpCatalogPayload(JSON.parse(raw), locale);
  } catch (error) {
    console.warn("[shader-ide] failed to parse preloaded help catalog", error);
    return null;
  }
}

/**
 * Catalog when the page embeds none for this locale: a source or symbol page
 * shown in the visitor's language (it embeds the English one) loads that
 * language's catalog JSON. An empty catalog when that fails.
 */
export async function loadHelpCatalog(catalogUrl: string, locale: ViewerHelpLocale): Promise<ViewerHelpCatalog> {
  const empty: ViewerHelpCatalog = { locale, sections: [] };
  if (!catalogUrl) return empty;
  try {
    const response = await fetch(catalogUrl, { credentials: "same-origin" });
    const catalog = response.ok ? parseHelpCatalogPayload(await response.json(), locale) : null;
    return catalog ?? empty;
  } catch (error) {
    console.warn("[shader-ide] failed to load help catalog", error);
    return empty;
  }
}

/**
 * Fills doc bodies from the catalog JSON (`data-help-catalog-url`). Pages other
 * than Documents embed only the index, so the first doc shown there triggers
 * one fetch; the doc objects are updated in place so the sidebar sections and
 * the id map keep pointing at the same entries. Resolves false on failure.
 */
export function createHelpDocContentLoader(
  catalogUrl: string,
  locale: ViewerLocale,
  helpDocsById: Map<string, ViewerHelpDoc>,
): () => Promise<boolean> {
  let pending: Promise<boolean> | null = null;
  return () => {
    if (pending) return pending;
    if (!catalogUrl) return Promise.resolve(false);
    pending = fetch(catalogUrl, { credentials: "same-origin" })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        const full = payload ? parseHelpCatalogPayload(payload, locale) : null;
        if (!full) return false;
        for (const section of full.sections) {
          for (const doc of section.docs) {
            const target = helpDocsById.get(doc.docId);
            if (!target) continue;
            target.markdown = doc.markdown;
            target.html = doc.html;
            target.contentLoaded = true;
          }
        }
        return true;
      })
      .catch((error) => {
        console.warn("[shader-ide] failed to load help docs", error);
        return false;
      })
      .then((ok) => {
        if (!ok) pending = null; // allow a retry on the next open
        return ok;
      });
    return pending;
  };
}

/** docId and every alias map to the doc. */
export function buildHelpDocsById(helpCatalog: ViewerHelpCatalog): Map<string, ViewerHelpDoc> {
  const helpDocsById = new Map<string, ViewerHelpDoc>();
  for (const section of helpCatalog.sections) {
    for (const doc of section.docs) {
      helpDocsById.set(doc.docId, doc);
    }
  }
  for (const section of helpCatalog.sections) {
    for (const doc of section.docs) {
      for (const alias of doc.aliases) {
        if (!helpDocsById.has(alias)) helpDocsById.set(alias, doc);
      }
    }
  }
  return helpDocsById;
}

export function resolveInitialActiveHelpDocId(
  helpCatalog: ViewerHelpCatalog,
  deepLinkHelpDocId: string | null,
): string | null {
  const helpDocsById = buildHelpDocsById(helpCatalog);
  const linked = deepLinkHelpDocId ? helpDocsById.get(deepLinkHelpDocId) : null;
  if (linked) return linked.docId;
  return helpCatalog.sections.flatMap((section) => section.docs)[0]?.docId || null;
}
