import {
  DEFAULT_LOCALE_CODE as DEFAULT_LOCALE,
  FALLBACK_LOCALE_CODE as FALLBACK_LOCALE,
  LOCALES,
  SUPPORTED_LOCALE_CODES,
  getLocaleInfo,
} from "./locale-codes.mjs";

export { LOCALES, SUPPORTED_LOCALE_CODES, getLocaleInfo };
export type LocaleCode = (typeof SUPPORTED_LOCALE_CODES)[number];
export type LocaleInfo = (typeof LOCALES)[number];

export const DEFAULT_LOCALE_CODE: LocaleCode = DEFAULT_LOCALE;
export const FALLBACK_LOCALE_CODE: LocaleCode = FALLBACK_LOCALE;

const LOCALE_CODE_SET: ReadonlySet<string> = new Set(SUPPORTED_LOCALE_CODES);

/** Code or <html lang> (any case) -> supported code; anything else -> the default locale. */
export function normalizeLocaleCode(value: unknown): LocaleCode {
  const normalized = String(value || "").trim().toLowerCase();
  return LOCALE_CODE_SET.has(normalized) ? (normalized as LocaleCode) : DEFAULT_LOCALE_CODE;
}
