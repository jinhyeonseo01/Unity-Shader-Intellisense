// Runtime text loader for the browser. English is in the main bundle; every other
// locale's ui.ts is its own chunk, fetched once before the IDE mounts. Lookups
// fall back to English for keys a locale leaves out (and for a locale whose
// chunk failed to load).
import type { LocaleCode } from "../lib/locale-core";
import * as EN_UI from "./en/ui";
import type { GraphTextTable, ViewerTextTable } from "./types";

type UiText = { VIEWER_TEXT: ViewerTextTable; GRAPH_TEXT: GraphTextTable };

const UI_LOADERS: Record<LocaleCode, () => Promise<UiText>> = {
  ko: () => import("./ko/ui"),
  en: async () => EN_UI,
  "zh-cn": () => import("./zh-cn/ui"),
  "zh-tw": () => import("./zh-tw/ui"),
  ja: () => import("./ja/ui"),
  ru: () => import("./ru/ui"),
  fr: () => import("./fr/ui"),
  es: () => import("./es/ui"),
  "pt-br": () => import("./pt-br/ui"),
  de: () => import("./de/ui"),
};

const loadedUiText = new Map<LocaleCode, UiText>([["en", EN_UI]]);

export const EN_VIEWER_TEXT = EN_UI.VIEWER_TEXT;
export const EN_GRAPH_TEXT = EN_UI.GRAPH_TEXT;

/** Loads a locale's runtime text; on failure the locale shows English. */
export async function loadUiText(locale: LocaleCode): Promise<void> {
  if (loadedUiText.has(locale)) return;
  try {
    loadedUiText.set(locale, await UI_LOADERS[locale]());
  } catch (error) {
    console.error(`[i18n] could not load ${locale} text, showing English`, error);
  }
}

export function getLoadedUiText(locale: LocaleCode): UiText | undefined {
  return loadedUiText.get(locale);
}
