import type { IdeLocale, IdeWorkbenchPage } from "./ide-page-config";
import { getSiteText } from "../i18n/site";

interface IdeSeoMeta {
  title: string;
  description: string;
}

// Title and description per locale (src/i18n/<code>/site.ts).
export function getIdeSeo(locale: IdeLocale, workbenchPage: IdeWorkbenchPage): IdeSeoMeta {
  const text = getSiteText(locale);
  return {
    title: text.seoTitles[workbenchPage],
    description: text.seoDescriptions[workbenchPage],
  };
}
