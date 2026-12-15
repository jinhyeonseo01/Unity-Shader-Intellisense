import { SUPPORTED_LOCALE_CODES } from "../../../lib/locale-core";
import type { ViewerLocale } from "../i18n-types";
import { getViewerHelpCatalogUrl } from "../docs/help-catalog-url";

// The IDE language a visitor last used. Package source and symbol pages have
// one URL for every language and are built in English, the language of the
// source facts they show; a visitor who has used the IDE in another language
// sees that language there. Crawlers keep no storage, so they always read the
// English page, and the URL never changes with the language.
const LOCALE_PREFERENCE_STORAGE_KEY = "shader-ide.locale.v1";

function readPreferredLocale(): ViewerLocale | null {
  try {
    const value = window.localStorage.getItem(LOCALE_PREFERENCE_STORAGE_KEY);
    return SUPPORTED_LOCALE_CODES.find((code) => code === value) ?? null;
  } catch {
    return null;
  }
}

export function writePreferredLocale(locale: ViewerLocale): void {
  try {
    window.localStorage.setItem(LOCALE_PREFERENCE_STORAGE_KEY, locale);
  } catch {
    // Without storage the source pages stay in English.
  }
}

/**
 * Before the IDE mounts: a source or symbol page (`data-preserve-source-route-path`)
 * takes the preferred language; a page of one language records it. Embedded
 * IDEs do neither, so a site embedding one does not change the visitor's language.
 */
export function applyLocalePreference(root: HTMLElement, embedded: boolean): void {
  if (embedded) return;
  const pageLocale = root.dataset.locale as ViewerLocale | undefined;
  if (!root.dataset.preserveSourceRoutePath) {
    if (pageLocale) writePreferredLocale(pageLocale);
    return;
  }
  const preferred = readPreferredLocale();
  if (!preferred || preferred === pageLocale) return;
  root.dataset.locale = preferred;
  root.dataset.helpCatalogUrl = getViewerHelpCatalogUrl(preferred);
}
