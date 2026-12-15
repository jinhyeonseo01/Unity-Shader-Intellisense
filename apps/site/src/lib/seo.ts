import { getLocaleInfo, type LocaleCode } from "./locale-core";

export type SeoLocale = LocaleCode;
export type SeoPathKind = "route" | "asset";

export function getHtmlLangByLocale(locale: SeoLocale): string {
  return getLocaleInfo(locale).htmlLang;
}

export function getOgLocaleByLocale(locale: SeoLocale): string {
  return getLocaleInfo(locale).ogLocale;
}

type SeoPathParts = {
  pathOnly: string;
  suffix: string;
};

function splitSeoPath(pathname: string): SeoPathParts {
  const normalized = String(pathname || "/").trim();
  if (!normalized || normalized === "/") {
    return { pathOnly: "/", suffix: "" };
  }
  const match = normalized.match(/^([^?#]*)([?#].*)?$/);
  const rawPathOnly = match?.[1] || normalized;
  const suffix = match?.[2] || "";
  const pathOnly = rawPathOnly.startsWith("/") ? rawPathOnly : `/${rawPathOnly}`;
  return { pathOnly, suffix };
}

// Route paths should end with "/" (except root which stays "/").
export function normalizeSeoRoutePath(pathname: string): string {
  const { pathOnly, suffix } = splitSeoPath(pathname);
  const withoutTrailingSlash = pathOnly.replace(/\/+$/, "");
  if (!withoutTrailingSlash) return `/${suffix}`;
  return `${withoutTrailingSlash}/${suffix}`;
}

// Static asset paths should not end with "/".
export function normalizeSeoAssetPath(pathname: string): string {
  const { pathOnly, suffix } = splitSeoPath(pathname);
  const withoutTrailingSlash = pathOnly.replace(/\/+$/, "");
  return `${withoutTrailingSlash || "/"}${suffix}`;
}

export function normalizeSeoPath(pathname: string): string {
  return normalizeSeoRoutePath(pathname);
}

export function toAbsoluteSeoUrl(
  pathname: string,
  astroSite: URL | undefined,
  astroUrl: URL,
  kind: SeoPathKind = "route",
): string {
  const normalizedPath =
    kind === "asset" ? normalizeSeoAssetPath(pathname) : normalizeSeoRoutePath(pathname);
  return astroSite
    ? new URL(normalizedPath, astroSite).toString()
    : new URL(normalizedPath, astroUrl).toString();
}

// Search results cut titles near 60 characters and descriptions near 160.
export const SEO_TITLE_BUDGET = 60;
export const SEO_DESCRIPTION_BUDGET = 160;

/** `<title> | <site>` when it fits the title budget, else the title alone. */
export function withSiteName(title: string, siteName: string): string {
  const full = `${title} | ${siteName}`;
  return full.length <= SEO_TITLE_BUDGET ? full : title;
}

/** Whole sentences when they keep at least half the budget, else whole words and an ellipsis. */
export function shortenSeoText(text: string, budget: number): string {
  if (text.length <= budget) return text;
  const cut = text.slice(0, budget);
  const sentenceEnd = cut.lastIndexOf(". ");
  if (sentenceEnd >= budget / 2) return cut.slice(0, sentenceEnd + 1);
  return `${text.slice(0, budget - 1).replace(/\s+\S*$/, "")}…`;
}

/** Appends each sentence that still fits the description budget. */
export function appendWhileFits(text: string, sentences: string[], budget = SEO_DESCRIPTION_BUDGET): string {
  let result = text;
  for (const sentence of sentences) {
    if (sentence && result.length + 1 + sentence.length <= budget) result += ` ${sentence}`;
  }
  return result;
}
