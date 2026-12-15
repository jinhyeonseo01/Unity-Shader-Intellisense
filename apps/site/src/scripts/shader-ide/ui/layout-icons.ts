import {
  ArrowLeft,
  ArrowRight,
  CodeXml,
  Download,
  ExternalLink,
  FilePlus,
  FolderGit2,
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
    ["[data-ide-icon-github]", FolderGit2 as IconNode],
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
