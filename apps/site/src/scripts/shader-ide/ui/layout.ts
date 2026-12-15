import { getViewerText, type ViewerLocale } from "../i18n";
import type { ViewerTextKey, ViewerTextParams } from "../i18n-types";
import { mountLayoutIcons } from "./layout-icons";
import { renderViewerLayoutMarkup } from "./layout-markup";
import { queryViewerLayout } from "./layout-query";
import type { ViewerLayout } from "./layout-types";

export type { ViewerLayout } from "./layout-types";


export function mountViewerLayout(root: HTMLElement, locale: ViewerLocale): ViewerLayout {
  const text = (key: ViewerTextKey, params?: ViewerTextParams) => getViewerText(locale, key, params);
  root.innerHTML = renderViewerLayoutMarkup(text);
  mountLayoutIcons(root);
  return queryViewerLayout(root);
}
