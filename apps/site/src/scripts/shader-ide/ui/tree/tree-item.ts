// One row of an IDE tree: the package Files panel, the workspace explorer and
// the Graph page's lists draw the same row (indent, arrow, icon, name, count),
// so they look and read alike. Every row button carries `data-tree-path`;
// folder rows also `data-tree-folder` and `aria-expanded`, which the shared
// keyboard handler (tree-keyboard.ts) reads.

import { ChevronDown, ChevronRight, FileBox, FileCode, FileCog, FileText, FolderClosed, FolderOpen } from "lucide";
import { createLucideIcon, type IconNode } from "../../../shared/ui/lucide-icon";

export type TreeGlyphKind =
  | "folder-closed" | "folder-open" | "folder-root" | "file"
  | "file-shader" | "file-hlsl" | "file-compute" | "file-cginc";

const TREE_GLYPH_ICONS: Record<TreeGlyphKind, IconNode> = {
  "folder-closed": FolderClosed as IconNode,
  "folder-open": FolderOpen as IconNode,
  "folder-root": FolderOpen as IconNode,
  file: FileCode as IconNode,
  // One shape and color per source type, like the /ide/files/ list (user request, 2026-11-27).
  "file-shader": FileBox as IconNode,
  "file-hlsl": FileCode as IconNode,
  "file-compute": FileCog as IconNode,
  "file-cginc": FileText as IconNode,
};

/** Icon kind for a file name: .shader, .hlsl/.hlsli, .compute, .cginc/.cg; other files get the plain one. */
export function fileGlyphKind(fileName: string): TreeGlyphKind {
  const ext = /\.([a-z]+)$/i.exec(fileName)?.[1]?.toLowerCase() ?? "";
  if (ext === "shader") return "file-shader";
  if (ext === "hlsl" || ext === "hlsli") return "file-hlsl";
  if (ext === "compute") return "file-compute";
  if (ext === "cginc" || ext === "cg") return "file-cginc";
  return "file";
}

/** The folder icon for a row: the root keeps its own, others open and close with the folder. */
export function folderGlyphKind(isRoot: boolean, isOpen: boolean): TreeGlyphKind {
  if (isRoot) return "folder-root";
  return isOpen ? "folder-open" : "folder-closed";
}

export function createTreeGlyph(kind: TreeGlyphKind): HTMLElement {
  const wrap = document.createElement("span");
  wrap.className = `shader-ide-tree-icon shader-ide-tree-icon--${kind}`;
  wrap.appendChild(createLucideIcon(TREE_GLYPH_ICONS[kind], "shader-ide-tree-glyph-svg"));
  return wrap;
}

export function buildTreeItemContent(
  labelText: string,
  iconKind: TreeGlyphKind,
  /** A plain muted number at the right (a folder's file count, a line number); empty for none. */
  countText = "",
): HTMLElement {
  const content = document.createElement("span");
  content.className = "shader-ide-tree-item-content";
  const label = document.createElement("span");
  label.className = "shader-ide-tree-label";
  label.textContent = labelText;
  content.append(createTreeGlyph(iconKind), label);
  if (countText) {
    const count = document.createElement("span");
    count.className = "shader-ide-tree-count";
    count.textContent = countText;
    content.appendChild(count);
  }
  return content;
}

export function createTreeTwistyGlyph(direction: "right" | "down"): SVGSVGElement {
  return createLucideIcon(direction === "down" ? ChevronDown as IconNode : ChevronRight as IconNode, "shader-ide-tree-twisty-icon");
}

export type TreeRowParts = {
  /** The row: indent, arrow (or its space), then the button and anything added after it. */
  wrap: HTMLElement;
  /** The treeitem. Its content is the caller's. */
  button: HTMLButtonElement;
};

/**
 * A row of the tree. A folder with children gets an arrow that opens and closes
 * it on click (`onToggle`); without `onToggle` the arrow shows the state only
 * (the workspace root). The arrow is a pointer shortcut: the treeitem carries
 * aria-expanded, so assistive technology sees treeitems alone.
 */
export function createTreeRow(args: {
  kind: "folder" | "file";
  depth: number;
  path: string;
  /** Folders only: null when the folder holds nothing (no arrow). */
  open?: boolean | null;
  onToggle?: () => void;
  /** false for a row drawn outside the tree (the workspace root above it). */
  treeitem?: boolean;
}): TreeRowParts {
  const wrap = document.createElement("div");
  wrap.className = `shader-ide-tree-row shader-ide-tree-row--${args.kind}`;
  wrap.style.setProperty("--ide-tree-depth", String(args.depth));

  const twisty = document.createElement("button");
  twisty.type = "button";
  twisty.tabIndex = -1;
  twisty.setAttribute("aria-hidden", "true");
  twisty.className = "shader-ide-tree-twisty";
  const hasArrow = args.kind === "folder" && args.open !== null && args.open !== undefined;
  if (hasArrow) {
    twisty.appendChild(createTreeTwistyGlyph(args.open ? "down" : "right"));
    if (args.onToggle) {
      const onToggle = args.onToggle;
      twisty.addEventListener("click", (event) => {
        event.stopPropagation();
        onToggle();
      });
    } else {
      twisty.disabled = true;
      twisty.classList.add("is-static");
    }
  } else {
    twisty.disabled = true;
    twisty.classList.add("shader-ide-tree-twisty--spacer");
  }
  wrap.appendChild(twisty);

  const button = document.createElement("button");
  button.type = "button";
  button.className = `shader-ide-item shader-ide-tree-item shader-ide-tree-${args.kind}`;
  button.dataset.treePath = args.path;
  button.title = args.path;
  if (args.treeitem !== false) button.setAttribute("role", "treeitem");
  if (args.kind === "folder") {
    button.dataset.treeFolder = args.path;
    if (args.treeitem !== false && hasArrow) button.setAttribute("aria-expanded", args.open ? "true" : "false");
  }
  wrap.appendChild(button);
  return { wrap, button };
}
