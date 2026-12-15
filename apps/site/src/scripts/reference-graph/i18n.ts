import { normalizeLocaleCode, type LocaleCode } from "../../lib/locale-core";
import { EN_GRAPH_TEXT, getLoadedUiText } from "../../i18n/ui";
import type { GraphTextKey } from "../../i18n/types";
import { fillTextParams, type TextParams } from "../../i18n/text";

export type ReferenceGraphLocale = LocaleCode;

export type RefGraphTextParams = TextParams;

export type ReferenceGraphTextKey = GraphTextKey;

export function parseReferenceGraphLocale(value: unknown): ReferenceGraphLocale {
  return normalizeLocaleCode(value);
}

export function resolveReferenceGraphLocale(root: HTMLElement): ReferenceGraphLocale {
  const explicit = parseReferenceGraphLocale(root.dataset.locale);
  if (root.dataset.locale) return explicit;
  const ideRoot = root.closest<HTMLElement>("[data-ide-locale]");
  if (ideRoot?.dataset.ideLocale) {
    return parseReferenceGraphLocale(ideRoot.dataset.ideLocale);
  }
  return parseReferenceGraphLocale(document.documentElement.lang || "");
}

export function formatReferenceGraphText(
  locale: ReferenceGraphLocale,
  key: ReferenceGraphTextKey,
  params?: RefGraphTextParams,
): string {
  return fillTextParams(getLoadedUiText(locale)?.GRAPH_TEXT[key] || EN_GRAPH_TEXT[key], params);
}
