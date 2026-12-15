// Shapes of the per-locale translation files (src/i18n/<code>/). English is the
// complete table and defines the keys; every other locale may leave keys out
// and falls back to English.
import type { IdeWorkbenchPage } from "../lib/ide-page-config";
import type { ViewerHelpSectionId } from "../scripts/shader-ide/docs/help-doc-types";
import type { GRAPH_TEXT, VIEWER_TEXT } from "./en/ui";

export type ViewerTextKey = keyof typeof VIEWER_TEXT;
export type ViewerTextTable = Partial<Record<ViewerTextKey, string>>;

export type GraphTextKey = keyof typeof GRAPH_TEXT;
export type GraphTextTable = Partial<Record<GraphTextKey, string>>;

/** Build-time text; one group per page part. English (en/site.ts) is complete. */
export type SiteText = {
  /** <title> per workbench page; the product name stays English. */
  seoTitles: Record<IdeWorkbenchPage, string>;
  /** <meta name="description"> per workbench page. */
  seoDescriptions: Record<IdeWorkbenchPage, string>;
  /** Intro of each workbench page in the strip under the IDE (heading is the page's h1); Documents lists its guides instead of points. */
  pageIntros: Record<IdeWorkbenchPage, { heading: string; body: string; points?: string[] }>;
  /** Summary shown inside <noscript>. */
  noscript: {
    heading: string;
    description: string;
    filesHeading: string;
    routesHeading: string;
    routeLabels: Record<IdeWorkbenchPage, string>;
  };
  /** The intro strip under the IDE on workbench pages, and the structured data that shares its words. */
  introPanel: {
    showLabel: string;
    hideLabel: string;
    homeLabel: string;
    browserRequirements: string;
    sourceIndexHeading: string;
    sourceIndexLabel: string;
    symbolIndexLabel: string;
    featureList: string[];
  };
  /** Help docs sidebar section names (baked into the help catalog). */
  helpSections: Record<ViewerHelpSectionId, string>;
};
/** A locale's build-time text: any entry may be left out and falls back to English. */
export type SiteTextTable = { [Group in keyof SiteText]?: Partial<SiteText[Group]> };
