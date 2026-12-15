import {
  IDE_FILE_INDEX_ROUTE_PATH,
  IDE_SYMBOL_INDEX_ROUTE_PATH,
  IDE_SYMBOL_ROUTE_PREFIX,
  isIdeFileRoutePath,
  isIdeFolderRoutePath,
  isIdeSymbolRoutePath,
} from "./ide-file-routes.mjs";
import {
  IDE_DEFAULT_LOCALE,
  IDE_LOCALE_ORDER,
  IDE_PAGE_ROUTES,
} from "./ide-route-config.mjs";
import { getLocaleInfo } from "./locale-codes.mjs";

export { IDE_FILE_INDEX_ROUTE_PATH } from "./ide-file-routes.mjs";
export { IDE_PAGE_ROUTES } from "./ide-route-config.mjs";

export const DEFAULT_SEO_LOCALE = IDE_DEFAULT_LOCALE;
export const SUPPORTED_SEO_LOCALES = [...IDE_LOCALE_ORDER];
export const INDEXABLE_HOME_LOCALES = new Set(SUPPORTED_SEO_LOCALES);
// Language of the shader source pages (files, folders, symbols and their
// indexes): one route each, English facts about the source.
export const SOURCE_CONTENT_LOCALE = "en";

const REMOVED_LEGACY_ROUTE_PATHS = new Set([
  "/viewer/",
  "/viewer-v2/",
  "/en/viewer/",
  "/en/viewer-v2/",
]);
const REQUIRED_SITEMAP_ROUTE_PATHS = [
  ...SUPPORTED_SEO_LOCALES.filter((locale) => INDEXABLE_HOME_LOCALES.has(locale)).map((locale) =>
    locale === DEFAULT_SEO_LOCALE ? "/" : `/${getLocaleInfo(locale).prefix}/`,
  ),
  ...SUPPORTED_SEO_LOCALES.flatMap((locale) => Object.values(IDE_PAGE_ROUTES[locale])),
  IDE_FILE_INDEX_ROUTE_PATH,
  IDE_SYMBOL_INDEX_ROUTE_PATH,
];

let ideRouteLookupCache = null;

function splitPathSuffix(pathname) {
  const normalized = String(pathname || "/").trim();
  if (!normalized) return { pathOnly: "/", suffix: "" };
  const match = normalized.match(/^([^?#]*)([?#].*)?$/);
  const pathOnly = match?.[1] || "/";
  const suffix = match?.[2] || "";
  return { pathOnly, suffix };
}

function decodePathname(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function normalizeRoutePath(pathname) {
  const { pathOnly, suffix } = splitPathSuffix(pathname);
  const raw = decodePathname(String(pathOnly || "/").trim());
  if (!raw || raw === "/") return `/${suffix}`;
  const segments = raw.replace(/^\/+|\/+$/g, "");
  if (!segments) return `/${suffix}`;
  if (segments.endsWith("/index")) {
    return `/${segments.slice(0, -"/index".length)}/${suffix}`;
  }
  return `/${segments}/${suffix}`;
}

export function normalizeExactRoutePath(pathname) {
  const { pathOnly, suffix } = splitPathSuffix(pathname);
  const raw = decodePathname(String(pathOnly || "/").trim());
  if (!raw || raw === "/") return `/${suffix}`;
  const segments = raw.replace(/^\/+|\/+$/g, "");
  if (!segments) return `/${suffix}`;
  return `/${segments}/${suffix}`;
}

function stripLocalePrefix(pathname) {
  const normalized = normalizeRoutePath(pathname);
  for (const locale of SUPPORTED_SEO_LOCALES) {
    if (locale === DEFAULT_SEO_LOCALE) continue;
    const prefix = `/${getLocaleInfo(locale).prefix}`;
    if (normalized === prefix || normalized === `${prefix}/`) {
      return { locale, baseRoutePath: "/" };
    }
    if (normalized.startsWith(`${prefix}/`)) {
      return {
        locale,
        baseRoutePath: normalizeRoutePath(normalized.slice(prefix.length)),
      };
    }
  }
  return { locale: DEFAULT_SEO_LOCALE, baseRoutePath: normalized };
}

function getIdeRouteLookup() {
  if (ideRouteLookupCache) {
    return ideRouteLookupCache;
  }

  const lookup = new Map();
  for (const locale of SUPPORTED_SEO_LOCALES) {
    const pageRoutes = IDE_PAGE_ROUTES[locale];
    for (const [page, routePath] of Object.entries(pageRoutes)) {
      lookup.set(normalizeExactRoutePath(routePath), {
        locale,
        workbenchPage: page,
      });
    }
  }
  ideRouteLookupCache = lookup;
  return ideRouteLookupCache;
}

export function getSeoRoutePolicy(pathname) {
  const exactPath = normalizeExactRoutePath(pathname);
  const normalizedPath = normalizeRoutePath(pathname);

  if (REMOVED_LEGACY_ROUTE_PATHS.has(exactPath)) {
    return {
      pathname: exactPath,
      locale: null,
      baseRoutePath: null,
      kind: "removed-legacy",
      workbenchPage: null,
      localizedContentAvailable: false,
      indexable: false,
      sitemapEligible: false,
      reason: "removed-legacy-route",
    };
  }

  const ideRoute = getIdeRouteLookup().get(exactPath);
  if (ideRoute) {
    const isCodeRoute = ideRoute.workbenchPage === "code";
    return {
      pathname: exactPath,
      locale: ideRoute.locale,
      baseRoutePath: IDE_PAGE_ROUTES[DEFAULT_SEO_LOCALE][ideRoute.workbenchPage],
      kind: "ide",
      workbenchPage: ideRoute.workbenchPage,
      localizedContentAvailable: true,
      indexable: true,
      sitemapEligible: true,
      reason: isCodeRoute ? "primary-ide-route" : "secondary-ide-route",
    };
  }

  if (exactPath === IDE_FILE_INDEX_ROUTE_PATH) {
    return {
      pathname: exactPath,
      locale: DEFAULT_SEO_LOCALE,
      baseRoutePath: IDE_FILE_INDEX_ROUTE_PATH,
      kind: "ide-file-index",
      workbenchPage: null,
      localizedContentAvailable: true,
      indexable: true,
      sitemapEligible: true,
      singleLocale: true,
      contentLocale: SOURCE_CONTENT_LOCALE,
      reason: "shader-file-index-route",
    };
  }

  if (isIdeFileRoutePath(exactPath)) {
    return {
      pathname: exactPath,
      locale: DEFAULT_SEO_LOCALE,
      baseRoutePath: exactPath,
      kind: "ide-file",
      workbenchPage: "code",
      localizedContentAvailable: true,
      indexable: true,
      sitemapEligible: true,
      singleLocale: true,
      contentLocale: SOURCE_CONTENT_LOCALE,
      reason: "shader-file-ide-entry-route",
    };
  }

  if (isIdeFolderRoutePath(exactPath)) {
    return {
      pathname: exactPath,
      locale: DEFAULT_SEO_LOCALE,
      baseRoutePath: exactPath,
      kind: "ide-folder",
      workbenchPage: null,
      localizedContentAvailable: true,
      indexable: true,
      sitemapEligible: true,
      singleLocale: true,
      contentLocale: SOURCE_CONTENT_LOCALE,
      reason: "shader-folder-index-route",
    };
  }

  if (exactPath === IDE_SYMBOL_INDEX_ROUTE_PATH) {
    return {
      pathname: exactPath,
      locale: DEFAULT_SEO_LOCALE,
      baseRoutePath: IDE_SYMBOL_INDEX_ROUTE_PATH,
      kind: "ide-symbol-index",
      workbenchPage: null,
      localizedContentAvailable: true,
      indexable: true,
      sitemapEligible: true,
      singleLocale: true,
      contentLocale: SOURCE_CONTENT_LOCALE,
      reason: "shader-symbol-index-route",
    };
  }

  if (isIdeSymbolRoutePath(exactPath)) {
    return {
      pathname: exactPath,
      locale: DEFAULT_SEO_LOCALE,
      baseRoutePath: IDE_SYMBOL_ROUTE_PREFIX,
      kind: "ide-symbol",
      workbenchPage: "code",
      localizedContentAvailable: true,
      indexable: true,
      sitemapEligible: true,
      singleLocale: true,
      contentLocale: SOURCE_CONTENT_LOCALE,
      reason: "shader-symbol-ide-entry-route",
    };
  }

  const { locale, baseRoutePath } = stripLocalePrefix(normalizedPath);
  if (baseRoutePath === "/") {
    const indexable = INDEXABLE_HOME_LOCALES.has(locale);
    return {
      pathname: normalizedPath,
      locale,
      baseRoutePath,
      kind: "home",
      workbenchPage: null,
      localizedContentAvailable: true,
      indexable,
      sitemapEligible: indexable,
      reason: indexable ? "indexable-home-route" : "support-locale-home-route",
    };
  }

  return {
    pathname: normalizedPath,
    locale,
    baseRoutePath,
    kind: "unknown",
    workbenchPage: null,
    localizedContentAvailable: false,
    indexable: false,
    sitemapEligible: false,
    reason: "unknown-route",
  };
}

export function isSitemapEligiblePath(pathname) {
  return getSeoRoutePolicy(pathname).sitemapEligible;
}

export function getRemovedLegacyRoutePaths() {
  return [...REMOVED_LEGACY_ROUTE_PATHS];
}

export function getRequiredSitemapRoutePaths() {
  return [...REQUIRED_SITEMAP_ROUTE_PATHS];
}
