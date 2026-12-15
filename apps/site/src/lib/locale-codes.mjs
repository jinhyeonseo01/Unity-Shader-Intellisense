// The one table of supported locales. Adding a language is one entry here plus
// its translation folder (src/i18n/<code>/) and help docs folder; routes,
// hreflang, the language menu and text fallback all follow this table.
// Plain JS so build tools and the fixture runner can
// load it without TypeScript.
//
//   code        id used in code, storage and the help docs folder
//   prefix      URL path prefix ("" = served at the root)
//   htmlLang    <html lang> (BCP 47)
//   hreflang    tags this locale's pages are listed under (htmlLang first; extra
//               script/region tags point search engines at the same page)
//   ogLocale    og:locale
//   nativeName  the language's name in itself, for the language menu
//
// A code is lower case; <html lang> lower-cased gives the code back.
export const LOCALES = /** @type {const} */ ([
  { code: "en", prefix: "", htmlLang: "en", hreflang: ["en"], ogLocale: "en_US", nativeName: "English" },
  { code: "ko", prefix: "ko", htmlLang: "ko", hreflang: ["ko"], ogLocale: "ko_KR", nativeName: "한국어" },
  { code: "zh-cn", prefix: "zh-cn", htmlLang: "zh-CN", hreflang: ["zh-CN", "zh-Hans", "zh-SG"], ogLocale: "zh_CN", nativeName: "简体中文" },
  { code: "zh-tw", prefix: "zh-tw", htmlLang: "zh-TW", hreflang: ["zh-TW", "zh-Hant", "zh-HK"], ogLocale: "zh_TW", nativeName: "繁體中文" },
  { code: "ja", prefix: "ja", htmlLang: "ja", hreflang: ["ja"], ogLocale: "ja_JP", nativeName: "日本語" },
  { code: "ru", prefix: "ru", htmlLang: "ru", hreflang: ["ru"], ogLocale: "ru_RU", nativeName: "Русский" },
  { code: "fr", prefix: "fr", htmlLang: "fr", hreflang: ["fr"], ogLocale: "fr_FR", nativeName: "Français" },
  { code: "es", prefix: "es", htmlLang: "es", hreflang: ["es"], ogLocale: "es_ES", nativeName: "Español" },
  { code: "pt-br", prefix: "pt-br", htmlLang: "pt-BR", hreflang: ["pt-BR"], ogLocale: "pt_BR", nativeName: "Português (Brasil)" },
  { code: "de", prefix: "de", htmlLang: "de", hreflang: ["de"], ogLocale: "de_DE", nativeName: "Deutsch" },
]);

export const SUPPORTED_LOCALE_CODES = /** @type {readonly (typeof LOCALES)[number]["code"][]} */ (LOCALES.map((locale) => locale.code));

/** The locale served without a path prefix. */
export const DEFAULT_LOCALE_CODE = "en";

/** Locale whose text and docs every other locale falls back to. */
export const FALLBACK_LOCALE_CODE = "en";

const LOCALE_BY_CODE = new Map(LOCALES.map((locale) => [locale.code, locale]));

/**
 * Registry entry for a code; an unknown code gets the default locale's entry.
 * @param {string} code
 * @returns {(typeof LOCALES)[number]}
 */
export function getLocaleInfo(code) {
  return LOCALE_BY_CODE.get(/** @type {any} */ (code)) ?? LOCALES[0];
}
