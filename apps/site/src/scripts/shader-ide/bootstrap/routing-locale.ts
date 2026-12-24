import type { ViewerLocale } from "../i18n";
import { SUPPORTED_LOCALE_CODES, normalizeLocaleCode } from "../../../lib/locale-core";
import { IDE_PAGE_ROUTES } from "../../../lib/ide-route-config.mjs";
import type { ViewerLocaleRouteMap } from "./runtime-state-types";
import type { ViewerWorkbenchPageId } from "../state/workbench-state";

export function normalizeRoutePath(pathname: string): string {
  const normalized = String(pathname || "").trim().replace(/\\/g, "/");
  if (!normalized) return "/";
  const withLeadingSlash = normalized.startsWith("/") ? normalized : `/${normalized}`;
  const noTrailingSlash = withLeadingSlash.replace(/\/+$/, "");
  if (!noTrailingSlash) return "/";
  return `${noTrailingSlash}/`;
}

export function parseViewerLocale(value: unknown): ViewerLocale {
  return normalizeLocaleCode(value);
}

// The page passes every locale's workbench routes as one JSON dataset
// (`data-locale-routes`, built from IDE_PAGE_ROUTES).
export function resolveLocaleRouteMap(root: HTMLElement): ViewerLocaleRouteMap {
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(root.dataset.localeRoutes || "null");
  } catch {
    parsed = null;
  }
  const routes = {} as ViewerLocaleRouteMap;
  for (const locale of SUPPORTED_LOCALE_CODES) {
    const raw = (parsed as Record<string, Record<string, unknown>> | null)?.[locale] ?? {};
    const page = (id: ViewerWorkbenchPageId) => normalizeRoutePath(String(raw[id] ?? IDE_PAGE_ROUTES[locale][id]));
    routes[locale] = { code: page("code"), edit: page("edit"), index: page("index"), graph: page("graph"), docs: page("docs") };
  }
  return routes;
}
