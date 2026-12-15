import type { ViewerHelpLocale } from "./help-doc-types";

// Full help catalog JSON of a locale (src/pages/ide-help-docs/[locale].json.ts).
// The page and the browser both name it: a source or symbol page shown in the
// visitor's own language loads that language's catalog.
export function getViewerHelpCatalogUrl(locale: ViewerHelpLocale): string {
  return `/ide-help-docs/${locale}.json`;
}
