import { getViewerText, type ViewerLocale } from "../i18n";
import { Download, FolderInput, SquareX, X } from "lucide";
import type { ContextMenuAction } from "../../shared/ui/context-menu";
import type { IconNode } from "../../shared/ui/lucide-icon";
import { treeAction } from "../ui/tree/tree-actions";

// A package file's menu, in the Files panel and on its tab. The items every
// file tree has (open, graph, path) come from ui/tree/tree-actions.ts.
export type ViewerContextActionId =
  | "close-current-tab"
  | "close-all-tabs"
  | "open-file"
  | "copy-relative-path"
  | "export-file"
  | "localize-to-workspace"
  | "show-in-graph";

// A package folder's menu in the Files panel.
export type ViewerFolderContextActionId = "copy-relative-path" | "collapse-all" | "expand-all";

export type ViewerContextAction = ContextMenuAction<ViewerContextActionId>;

export function getViewerContextActions(
  locale: ViewerLocale,
  canLocalize: boolean,
  options?: {
    fileActionsEnabled?: boolean;
    /** The Files panel's menu has "Open" (a tab is open already). */
    canOpen?: boolean;
    tabActions?: {
      canCloseCurrentTab: boolean;
      canCloseAllTabs: boolean;
    };
  },
): ViewerContextAction[] {
  const fileActionsEnabled = options?.fileActionsEnabled ?? true;
  const actions: ViewerContextAction[] = [];
  if (options?.tabActions) {
    actions.push(
      {
        id: "close-current-tab",
        label: getViewerText(locale, "context.viewer.close-current-tab"),
        group: "tabs",
        icon: X as IconNode,
        enabled: options.tabActions.canCloseCurrentTab,
      },
      {
        id: "close-all-tabs",
        label: getViewerText(locale, "context.viewer.close-all-tabs"),
        group: "tabs",
        icon: SquareX as IconNode,
        enabled: options.tabActions.canCloseAllTabs,
      },
    );
  }
  if (fileActionsEnabled) {
    if (options?.canOpen) actions.push(treeAction("open-file", locale, "open"));
    actions.push(
      treeAction("show-in-graph", locale, "open"),
      treeAction("copy-relative-path", locale, "path"),
      {
        id: "export-file",
        label: getViewerText(locale, "context.viewer.export-file"),
        group: "file",
        icon: Download as IconNode,
        enabled: true,
      },
      {
        id: "localize-to-workspace",
        label: getViewerText(locale, "context.viewer.localize-to-workspace"),
        group: "file",
        icon: FolderInput as IconNode,
        enabled: canLocalize,
      },
    );
  }
  return actions;
}

export function getViewerFolderContextActions(locale: ViewerLocale): ContextMenuAction<ViewerFolderContextActionId>[] {
  return [
    treeAction("copy-relative-path", locale, "path"),
    treeAction("collapse-all", locale, "tree"),
    treeAction("expand-all", locale, "tree"),
  ];
}
