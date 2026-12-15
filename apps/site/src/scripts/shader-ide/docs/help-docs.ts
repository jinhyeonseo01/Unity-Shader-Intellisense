import { getCollection, type CollectionEntry } from "astro:content";
import { sanitizeRenderedMarkdownHtml } from "../../../lib/rendered-html-sanitizer";
import { SUPPORTED_LOCALE_CODES } from "../../../lib/locale-core";
import { getSiteText } from "../../../i18n/site";
import {
  VIEWER_HELP_SECTION_IDS,
  type ViewerHelpCatalog,
  type ViewerHelpDoc,
  type ViewerHelpLocale,
  type ViewerHelpSection,
} from "./help-doc-types";

/**
 * IDE help docs (R8, 2026-11-27).
 *
 * - `content/en/*.md` is the source set. A locale folder holds translations of
 *   the same file names; a doc without a translation is served in English and
 *   flagged with `fallbackLocale`, so a new doc never has to land in every
 *   language at once.
 * - Pages other than Documents embed only the index (titles, summaries); the
 *   bodies come from `/ide-help-docs/<locale>.json` the first time a doc opens.
 *   The Documents page embeds the full catalog so it renders without a fetch.
 */

type IdeHelpDocEntry = CollectionEntry<"ideHelpDocs">;
type HelpMarkdownModule = {
  rawContent: () => string;
  compiledContent: () => Promise<string>;
};

export const VIEWER_HELP_SOURCE_LOCALE: ViewerHelpLocale = "en";
/** Every supported locale gets a catalog; a doc without a translation falls back to `VIEWER_HELP_SOURCE_LOCALE`. */
export const VIEWER_HELP_LOCALES: readonly ViewerHelpLocale[] = SUPPORTED_LOCALE_CODES;

const helpMarkdownModules = import.meta.glob<HelpMarkdownModule>("./content/*/*.md");

export async function getViewerHelpCatalog(
  locale: ViewerHelpLocale,
  options: { content?: boolean } = {},
): Promise<ViewerHelpCatalog> {
  const withContent = options.content !== false;
  const records = (await getCollection("ideHelpDocs"))
    .map((entry) => toLocalizedHelpDoc(entry))
    .filter((entry): entry is LocalizedHelpDocRecord => !!entry);
  assertUniqueLocalizedHelpDocIds(records);

  const byLocale = new Map<string, LocalizedHelpDocRecord>();
  for (const record of records) byLocale.set(`${record.locale}/${record.docId}`, record);

  // Every source doc, plus any doc that only exists in this locale.
  const docIds = new Set<string>();
  for (const record of records) {
    if (record.locale === VIEWER_HELP_SOURCE_LOCALE || record.locale === locale) docIds.add(record.docId);
  }

  const chosen = [...docIds]
    .map((docId) => byLocale.get(`${locale}/${docId}`) || byLocale.get(`${VIEWER_HELP_SOURCE_LOCALE}/${docId}`))
    .filter((record): record is LocalizedHelpDocRecord => !!record)
    .sort((a, b) => {
      const sectionDelta =
        VIEWER_HELP_SECTION_IDS.indexOf(a.entry.data.section) - VIEWER_HELP_SECTION_IDS.indexOf(b.entry.data.section);
      if (sectionDelta !== 0) return sectionDelta;
      if (a.entry.data.order !== b.entry.data.order) return a.entry.data.order - b.entry.data.order;
      return a.docId.localeCompare(b.docId, "en");
    });

  const docs = await Promise.all(
    chosen.map(async (record) => ({
      sectionId: record.entry.data.section,
      doc: await buildViewerHelpDoc(record, locale, withContent),
    })),
  );

  const sections: ViewerHelpSection[] = VIEWER_HELP_SECTION_IDS.map((sectionId) => {
    const sectionDocs = docs.filter((entry) => entry.sectionId === sectionId).map((entry) => entry.doc);
    if (sectionDocs.length === 0) return null;
    return {
      sectionId,
      label: getSiteText(locale).helpSections[sectionId],
      docs: sectionDocs,
    } satisfies ViewerHelpSection;
  }).filter((section): section is ViewerHelpSection => !!section);

  return { locale, sections };
}

type LocalizedHelpDocRecord = {
  locale: ViewerHelpLocale;
  docId: string;
  entry: IdeHelpDocEntry;
};

function assertUniqueLocalizedHelpDocIds(entries: LocalizedHelpDocRecord[]): void {
  const seen = new Set<string>();
  for (const entry of entries) {
    const localizedId = `${entry.locale}/${entry.docId}`;
    if (seen.has(localizedId)) {
      throw new Error(`Duplicate localized help doc id: ${localizedId}`);
    }
    seen.add(localizedId);
  }
}

function toLocalizedHelpDoc(entry: IdeHelpDocEntry): LocalizedHelpDocRecord | null {
  const normalizedId = normalizeContentEntryId(entry.id);
  const [locale, ...rest] = normalizedId.split("/");
  if (!isViewerHelpLocale(locale) || rest.length === 0) return null;
  const stem = rest.join("/").replace(/\.md$/i, "");
  if (!stem) return null;
  return { locale, docId: stem, entry };
}

async function buildViewerHelpDoc(
  record: LocalizedHelpDocRecord,
  locale: ViewerHelpLocale,
  withContent: boolean,
): Promise<ViewerHelpDoc> {
  const { entry, docId } = record;
  let markdown = "";
  let html = "";
  if (withContent) {
    const module = await loadHelpMarkdownModule(record.locale, docId);
    markdown = normalizeMarkdownSource(module ? String(module.rawContent() || "") : String(entry.body || ""));
    html = module ? sanitizeRenderedMarkdownHtml(String(await module.compiledContent())) : "";
  }

  return {
    docId,
    title: entry.data.title,
    summary: entry.data.summary,
    updated: entry.data.updated ? toIsoDate(entry.data.updated) : "",
    aliases: entry.data.aliases ?? [],
    fallbackLocale: record.locale === locale ? null : record.locale,
    contentLoaded: withContent,
    markdown,
    html,
  };
}

async function loadHelpMarkdownModule(locale: ViewerHelpLocale, docId: string): Promise<HelpMarkdownModule | null> {
  const loader = helpMarkdownModules[`./content/${locale}/${docId}.md`];
  return loader ? loader() : null;
}

function toIsoDate(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

function normalizeContentEntryId(entryId: string): string {
  const normalized = String(entryId || "").replace(/\\/g, "/");
  return normalized.toLowerCase().endsWith(".md") ? normalized : `${normalized}.md`;
}

function isViewerHelpLocale(value: string): value is ViewerHelpLocale {
  return (VIEWER_HELP_LOCALES as readonly string[]).includes(value);
}

function normalizeMarkdownSource(value: string): string {
  return String(value || "").replace(/^﻿?(?:\r?\n)+/, "");
}
