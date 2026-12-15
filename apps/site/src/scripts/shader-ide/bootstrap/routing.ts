import type { ViewerHelpCatalog, ViewerHelpDoc } from "../docs/help-doc-types";
import {
  parseDeepLinkStateFromUrl as parseDeepLinkStateFromUrlCore,
  resolveConfiguredSiteOrigin as resolveConfiguredSiteOriginCore,
  type ParsedDeepLinkState,
} from "../workspace/share-link";
import {
  parseViewerWorkbenchPageId,
  type ViewerWorkbenchPageId,
} from "../state/workbench-state";
import type { ViewerLocale } from "../i18n";
import type { ViewerLocaleRouteMap } from "./runtime-state";
import {
  buildHelpDocsById,
  loadHelpCatalog,
  parseHelpDocIdFromUrl,
  parsePreloadedHelpCatalog,
  resolveInitialActiveHelpDocId,
} from "./routing-help-docs";
import {
  normalizeRoutePath,
  parseViewerLocale,
  resolveLocaleRouteMap,
} from "./routing-locale";

export type BootstrapRouting = {
  locale: ViewerLocale;
  localeRoutes: ViewerLocaleRouteMap;
  routePageId: ViewerWorkbenchPageId;
  workbenchPageRoutes: Record<ViewerWorkbenchPageId, string>;
  deepLink: ParsedDeepLinkState;
  deepLinkHelpDocId: string | null;
  helpCatalog: ViewerHelpCatalog;
  helpDocsById: Map<string, ViewerHelpDoc>;
  activeHelpDocId: string | null;
};

export {
  normalizeRoutePath,
  parseHelpDocIdFromUrl,
  parsePreloadedHelpCatalog,
  parseViewerLocale,
  resolveLocaleRouteMap,
};

export function parseDeepLinkStateFromUrl(): ParsedDeepLinkState {
  return parseDeepLinkStateFromUrlCore();
}

export function resolveConfiguredSiteOrigin(): string {
  return resolveConfiguredSiteOriginCore();
}

export async function resolveBootstrapRouting(root: HTMLElement): Promise<BootstrapRouting> {
  const locale = parseViewerLocale(root.dataset.locale);
  const localeRoutes = resolveLocaleRouteMap(root);
  const routePageId = parseViewerWorkbenchPageId(root.dataset.workbenchPage) || "code";
  const deepLink = parseDeepLinkStateFromUrl();
  const deepLinkHelpDocId = parseHelpDocIdFromUrl();
  const helpCatalog =
    parsePreloadedHelpCatalog(root, locale) || (await loadHelpCatalog(root.dataset.helpCatalogUrl || "", locale));
  const helpDocsById = buildHelpDocsById(helpCatalog);
  return {
    locale,
    localeRoutes,
    routePageId,
    workbenchPageRoutes: localeRoutes[locale],
    deepLink,
    deepLinkHelpDocId,
    helpCatalog,
    helpDocsById,
    activeHelpDocId: resolveInitialActiveHelpDocId(helpCatalog, deepLinkHelpDocId),
  };
}
