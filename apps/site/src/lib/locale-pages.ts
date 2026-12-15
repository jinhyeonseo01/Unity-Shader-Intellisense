import { LOCALES, type LocaleCode } from "./locale-core";

// getStaticPaths for src/pages/[locale]/…: one page per locale that has a
// URL prefix (the default locale's pages live at the root). The route param
// is the prefix, the page receives the locale code.
export function prefixedLocalePaths(): Array<{ params: { locale: string }; props: { locale: LocaleCode } }> {
  return LOCALES.filter((locale) => locale.prefix).map((locale) => ({
    params: { locale: locale.prefix },
    props: { locale: locale.code },
  }));
}
