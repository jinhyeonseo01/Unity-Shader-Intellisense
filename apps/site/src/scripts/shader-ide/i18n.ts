import type { ViewerWorkbenchPage } from "./state/workbench-state";
import { EN_VIEWER_TEXT, getLoadedUiText } from "../../i18n/ui";
import { fillTextParams } from "../../i18n/text";
import type { ViewerLocale, ViewerTextKey, ViewerTextParams } from "./i18n-types";

export type { ViewerLocale } from "./i18n-types";

/** Needs `loadUiText(locale)` first (mountShaderIde does it); until then English. */
export function getViewerText(
  locale: ViewerLocale,
  key: ViewerTextKey,
  params?: ViewerTextParams,
): string {
  return fillTextParams(getLoadedUiText(locale)?.VIEWER_TEXT[key] || EN_VIEWER_TEXT[key], params);
}

export function getViewerWorkbenchPages(locale: ViewerLocale): ViewerWorkbenchPage[] {
  return [
    {
      pageId: "code",
      label: getViewerText(locale, "workbench.code.label"),
      description: getViewerText(locale, "workbench.code.description"),
    },
    {
      pageId: "edit",
      label: getViewerText(locale, "workbench.edit.label"),
      description: getViewerText(locale, "workbench.edit.description"),
    },
    {
      pageId: "index",
      label: getViewerText(locale, "workbench.index.label"),
      description: getViewerText(locale, "workbench.index.description"),
    },
    {
      pageId: "graph",
      label: getViewerText(locale, "workbench.graph.label"),
      description: getViewerText(locale, "workbench.graph.description"),
    },
    {
      pageId: "docs",
      label: getViewerText(locale, "workbench.docs.label"),
      description: getViewerText(locale, "workbench.docs.description"),
    },
  ];
}
