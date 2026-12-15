// Build-time text lookup. Only Astro pages and build tools import this, so every
// locale's site.ts is bundled into the build, never into the client.
import type { LocaleCode } from "../lib/locale-core";
import { SITE_TEXT as EN_TEXT } from "./en/site";
import { SITE_TEXT as JA_TEXT } from "./ja/site";
import { SITE_TEXT as KO_TEXT } from "./ko/site";
import { SITE_TEXT as ZH_CN_TEXT } from "./zh-cn/site";
import { SITE_TEXT as ZH_TW_TEXT } from "./zh-tw/site";
import { SITE_TEXT as RU_TEXT } from "./ru/site";
import { SITE_TEXT as FR_TEXT } from "./fr/site";
import { SITE_TEXT as ES_TEXT } from "./es/site";
import { SITE_TEXT as PT_BR_TEXT } from "./pt-br/site";
import { SITE_TEXT as DE_TEXT } from "./de/site";
import type { SiteText, SiteTextTable } from "./types";

const SITE_TEXT_BY_LOCALE: Record<LocaleCode, SiteTextTable> = {
  ko: KO_TEXT,
  en: EN_TEXT,
  "zh-cn": ZH_CN_TEXT,
  "zh-tw": ZH_TW_TEXT,
  ja: JA_TEXT,
  ru: RU_TEXT,
  fr: FR_TEXT,
  es: ES_TEXT,
  "pt-br": PT_BR_TEXT,
  de: DE_TEXT,
};

/** A locale's build-time text with every missing entry taken from English. */
export function getSiteText(locale: LocaleCode): SiteText {
  const own = SITE_TEXT_BY_LOCALE[locale] ?? {};
  const merged = {} as Record<keyof SiteText, unknown>;
  for (const group of Object.keys(EN_TEXT) as (keyof SiteText)[]) {
    merged[group] = { ...EN_TEXT[group], ...own[group] };
  }
  return merged as SiteText;
}
