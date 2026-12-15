import type { LocaleCode } from "../../../lib/locale-core";

export type ViewerHelpLocale = LocaleCode;

/** Documents sidebar groups, in display order (R8, 2026-11-27). */
export const VIEWER_HELP_SECTION_IDS = ["start", "reading", "analysis", "workspace", "reference"] as const;
export type ViewerHelpSectionId = (typeof VIEWER_HELP_SECTION_IDS)[number];

export type ViewerHelpDoc = {
  docId: string;
  title: string;
  summary: string;
  /** ISO date (YYYY-MM-DD) of the last content review, or "". */
  updated: string;
  /** Old doc ids that should open this doc (old `?doc=` links, saved sessions). */
  aliases: string[];
  /** Set when this locale has no translation and the English text is shown. */
  fallbackLocale: ViewerHelpLocale | null;
  /** false in the index-only catalog that non-docs pages embed; the body is
   *  fetched from the catalog JSON the first time a doc is shown. */
  contentLoaded: boolean;
  markdown: string;
  html: string;
};

export type ViewerHelpSection = {
  sectionId: ViewerHelpSectionId;
  label: string;
  docs: ViewerHelpDoc[];
};

export type ViewerHelpCatalog = {
  locale: ViewerHelpLocale;
  sections: ViewerHelpSection[];
};
