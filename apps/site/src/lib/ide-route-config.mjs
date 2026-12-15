// IDE top-level routes for every supported locale. The locale list and the
// default locale come from locale-codes.mjs (the one place that names them);
// each locale's path prefix is its registry `prefix` ("" for the default).
import { DEFAULT_LOCALE_CODE, SUPPORTED_LOCALE_CODES, getLocaleInfo } from "./locale-codes.mjs";

export const IDE_DEFAULT_LOCALE = DEFAULT_LOCALE_CODE;
export const IDE_LOCALE_ORDER = [...SUPPORTED_LOCALE_CODES];

const IDE_PAGE_PATHS = {
  code: "/",
  edit: "/ide/workspaces/",
  index: "/ide/index/",
  graph: "/ide/graph/",
  docs: "/ide/docs/",
};

export const IDE_PAGE_ROUTES = Object.fromEntries(
  IDE_LOCALE_ORDER.map((locale) => {
    const prefix = getLocaleInfo(locale).prefix ? `/${getLocaleInfo(locale).prefix}` : "";
    return [locale, Object.fromEntries(Object.entries(IDE_PAGE_PATHS).map(([page, path]) => [page, `${prefix}${path}`]))];
  }),
);
