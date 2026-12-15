// Menu items every file tree offers, with one label, icon and shortcut each:
// the package Files panel and the workspace explorer add their own items
// (export, copy to the workspace; new, rename, delete, ...) around these.

import { ChevronsDownUp, ChevronsUpDown, FileCode, Link, Waypoints } from "lucide";
import { getViewerText, type ViewerLocale } from "../../i18n";
import type { ContextMenuAction } from "../../../shared/ui/context-menu";
import type { IconNode } from "../../../shared/ui/lucide-icon";

export type TreeActionId = "open-file" | "show-in-graph" | "copy-relative-path" | "collapse-all" | "expand-all";

const TREE_ACTION_ICONS: Record<TreeActionId, IconNode> = {
  "open-file": FileCode as IconNode,
  "show-in-graph": Waypoints as IconNode,
  "copy-relative-path": Link as IconNode,
  "collapse-all": ChevronsDownUp as IconNode,
  "expand-all": ChevronsUpDown as IconNode,
};

// Bound by tree-keyboard.ts (the Files panel) and the workspace explorer's own keydown handler.
const TREE_ACTION_SHORTCUTS: Partial<Record<TreeActionId, string>> = {
  "copy-relative-path": "Mod+Shift+C",
};

/** "Mod" as the platform writes it: ⌘ on a Mac, Ctrl elsewhere. */
export function formatShortcut(shortcut: string): string {
  const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || "");
  return shortcut.replace("Mod", isMac ? "⌘" : "Ctrl");
}

export function treeAction<TId extends string>(
  id: TreeActionId & TId,
  locale: ViewerLocale,
  group: string,
  enabled = true,
): ContextMenuAction<TId> {
  const shortcut = TREE_ACTION_SHORTCUTS[id];
  return {
    id,
    label: getViewerText(locale, `context.tree.${id}`),
    group,
    icon: TREE_ACTION_ICONS[id],
    enabled,
    ...(shortcut ? { shortcut: formatShortcut(shortcut) } : {}),
  };
}
