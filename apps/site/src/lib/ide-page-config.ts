import {
  getHtmlLangByLocale,
  getOgLocaleByLocale,
  normalizeSeoPath as normalizeSeoPathBase,
  toAbsoluteSeoUrl as toAbsoluteSeoUrlBase,
  type SeoPathKind,
} from "./seo";
import {
  IDE_DEFAULT_LOCALE as IDE_DEFAULT_LOCALE_BASE,
  IDE_LOCALE_ORDER as IDE_LOCALE_ORDER_BASE,
  IDE_PAGE_ROUTES as IDE_PAGE_ROUTES_BASE,
} from "./ide-route-config.mjs";
import type { LocaleCode } from "./locale-core";

export type IdeLocale = LocaleCode;
export type IdeWorkbenchPage = "code" | "edit" | "index" | "graph" | "docs";
export type IdeEmbedSurface = "none" | "code";
export type IdeEmbedMode = "readonly" | "editable";
export type IdeEmbedLineRange = {
  startLine: number;
  endLine: number;
};
export type IdeEmbedState = {
  surface: IdeEmbedSurface;
  mode: IdeEmbedMode;
};

type SearchParamsLike = {
  get: (name: string) => string | null;
};

type IdePageRouteMap = Record<IdeLocale, Record<IdeWorkbenchPage, string>>;

export const IDE_LOCALE_ORDER = IDE_LOCALE_ORDER_BASE as IdeLocale[];
export const IDE_DEFAULT_LOCALE = IDE_DEFAULT_LOCALE_BASE as IdeLocale;
export const IDE_EMBED_SURFACE_QUERY_PARAM = "embed";
export const IDE_EMBED_MODE_QUERY_PARAM = "embedMode";
export const IDE_EMBED_START_LINE_QUERY_PARAM = "startLine";
export const IDE_EMBED_END_LINE_QUERY_PARAM = "endLine";

export const IDE_PAGE_ROUTES = IDE_PAGE_ROUTES_BASE as IdePageRouteMap;

export type IdeRootDataset = {
  locale: IdeLocale;
  workbenchPage: IdeWorkbenchPage;
  embedSurface: IdeEmbedSurface;
  embedMode: IdeEmbedMode;
  /** `IDE_PAGE_ROUTES` as JSON: locale -> workbench page -> path. */
  localeRoutes: string;
};

export function getIdePageRoute(locale: IdeLocale, page: IdeWorkbenchPage): string {
  return IDE_PAGE_ROUTES[locale][page];
}

export function getAlternateLocales(locale: IdeLocale): IdeLocale[] {
  return IDE_LOCALE_ORDER.filter((item) => item !== locale);
}

export function getIdeHtmlLang(locale: IdeLocale): string {
  return getHtmlLangByLocale(locale);
}

export function getIdeOgLocale(locale: IdeLocale): string {
  return getOgLocaleByLocale(locale);
}

export function normalizeIdeEmbedSurface(value: string | null | undefined): IdeEmbedSurface {
  return value === "code" ? "code" : "none";
}

export function normalizeIdeEmbedMode(value: string | null | undefined): IdeEmbedMode {
  return value === "editable" ? "editable" : "readonly";
}

function parsePositiveInt(value: string | null | undefined): number | null {
  const parsed = Number.parseInt(String(value || "").trim(), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return null;
  return parsed;
}

export function normalizeIdeEmbedLineRange(
  startValue: string | null | undefined,
  endValue: string | null | undefined,
): IdeEmbedLineRange | null {
  const startLine = parsePositiveInt(startValue);
  const endLine = parsePositiveInt(endValue);
  if (!startLine || !endLine) return null;
  return {
    startLine: Math.min(startLine, endLine),
    endLine: Math.max(startLine, endLine),
  };
}

export function resolveIdeEmbedState(
  workbenchPage: IdeWorkbenchPage,
  searchParams: SearchParamsLike,
): IdeEmbedState {
  const requestedSurface = normalizeIdeEmbedSurface(searchParams.get(IDE_EMBED_SURFACE_QUERY_PARAM));
  if (requestedSurface !== "code") {
    return { surface: "none", mode: "readonly" };
  }
  if (workbenchPage !== "code" && workbenchPage !== "edit") {
    return { surface: "none", mode: "readonly" };
  }
  const requestedMode = normalizeIdeEmbedMode(searchParams.get(IDE_EMBED_MODE_QUERY_PARAM));
  return {
    surface: "code",
    mode: workbenchPage === "edit" ? requestedMode : "readonly",
  };
}

export function buildIdeRootDataset(
  locale: IdeLocale,
  workbenchPage: IdeWorkbenchPage,
  embedState: IdeEmbedState = { surface: "none", mode: "readonly" },
): IdeRootDataset {
  return {
    locale,
    workbenchPage,
    embedSurface: embedState.surface,
    embedMode: embedState.mode,
    localeRoutes: JSON.stringify(IDE_PAGE_ROUTES),
  };
}

export function normalizeSeoPath(pathname: string): string {
  return normalizeSeoPathBase(pathname);
}

export function toAbsoluteSeoUrl(
  pathname: string,
  astroSite: URL | undefined,
  astroUrl: URL,
  kind: SeoPathKind = "route",
): string {
  return toAbsoluteSeoUrlBase(pathname, astroSite, astroUrl, kind);
}
