import {
  ArrowLeft,
  ArrowRight,
  Blocks,
  CodeXml,
  Download,
  ExternalLink,
  FilePlus,
  FolderPlus,
  FolderTree,
  ListFilter,
  ListTree,
  Minus,
  Plus,
  Languages,
  Link,
  Ellipsis,
  ListCollapse,
  Network,
} from "lucide";
import { createLucideIcon, type IconNode } from "../../shared/ui/lucide-icon";

/** GitHub's mark in the line style of the other icons. lucide has no brand icons. */
const GITHUB_ICON: IconNode = [
  ["path", { d: "M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" }],
  ["path", { d: "M9 18c-4.51 2-5-2-7-2" }],
];

export function replaceLayoutIcon(host: HTMLElement | null, iconNode: IconNode, className = "shader-ide-action-icon"): void {
  if (!host) return;
  host.replaceChildren(createLucideIcon(iconNode, className));
}

/** Rail buttons of the side panels show what the panel holds (file tree,
 *  outline); the open state is the pressed look of the button (2026-11-27). */
export const SIDE_PANEL_ICONS = { files: FolderTree as IconNode, outline: ListTree as IconNode, includes: Network as IconNode } as const;


export function mountLayoutIcons(root: HTMLElement): void {
  const iconHosts: Array<[selector: string, icon: IconNode]> = [
    ["[data-ide-icon-language]", Languages as IconNode],
    ["[data-ide-icon-github]", GITHUB_ICON],
    ["[data-ide-icon-vscode]", Blocks as IconNode],
    ["[data-ide-icon-external]", ExternalLink as IconNode],
    ["[data-ide-icon-create-folder]", FolderPlus as IconNode],
    ["[data-ide-icon-create-file]", FilePlus as IconNode],
    ["[data-ide-icon-collapse-all]", ListCollapse as IconNode],
    ["[data-ide-icon-workspace-more]", Ellipsis as IconNode],
    ["[data-ide-icon-files-filter]", ListFilter as IconNode],
    ["[data-ide-icon-nav-back]", ArrowLeft as IconNode],
    ["[data-ide-icon-nav-forward]", ArrowRight as IconNode],
    ["[data-ide-icon-export]", Download as IconNode],
    ["[data-ide-icon-share]", Link as IconNode],
    ["[data-ide-icon-embed]", CodeXml as IconNode],
    ["[data-ide-icon-zoom-out]", Minus as IconNode],
    ["[data-ide-icon-zoom-in]", Plus as IconNode],
  ];
  for (const [selector, icon] of iconHosts) {
    for (const host of root.querySelectorAll<HTMLElement>(selector)) {
      host.replaceChildren(createLucideIcon(icon, "shader-ide-action-icon"));
    }
  }
}
