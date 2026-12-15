// Arrow keys in an IDE tree (WAI-ARIA tree pattern): ↑↓ move between rows,
// Home/End go to the first and last, → opens a closed folder or moves into an
// open one, ← closes an open folder or goes to the row's folder, and
// Ctrl+Shift+C (⌘⇧C) copies the row's relative path. Enter and Space are the
// row button's own click. Rows are the `.shader-ide-tree-item` buttons;
// folders and paths come from `data-tree-folder` / `data-tree-path`
// (tree-item.ts), so every panel drawing tree rows gets the same keys. A row
// without a path (the Files panel's "Start here") is reached by ↑↓ only.
//
// The Files panel, the workspace explorer and the docs list take turns in one
// list element, so the element is bound once and each render sets how its
// folders open and close.

type TreeKeyboardHandler = {
  /** Opens or closes a folder; the panel redraws before this returns. */
  setOpen: (folderPath: string, open: boolean) => void;
  /** "Copy Relative Path" of a row; left out where the panel binds the key itself (the workspace explorer). */
  copyPath?: (path: string) => void;
};

const handlers = new WeakMap<HTMLElement, TreeKeyboardHandler>();

const parentOf = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf("/")));

export function bindTreeKeyboard(listEl: HTMLElement, handler: TreeKeyboardHandler): void {
  const bound = handlers.has(listEl);
  handlers.set(listEl, handler);
  if (bound) return;
  listEl.addEventListener("keydown", (event) => {
    const current = handlers.get(listEl);
    const active = document.activeElement;
    if (!current || !(active instanceof HTMLButtonElement) || !active.classList.contains("shader-ide-tree-item")) return;
    const path = active.dataset.treePath;
    const isCopyPath = (event.ctrlKey || event.metaKey) && event.shiftKey && !event.altKey && event.key.toLowerCase() === "c";
    if (isCopyPath && current.copyPath && path) {
      event.preventDefault();
      current.copyPath(path);
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const rows = [...listEl.querySelectorAll<HTMLButtonElement>("button.shader-ide-tree-item")]
      .filter((row) => !row.closest("[hidden]"));
    const at = rows.indexOf(active);
    if (at < 0) return;
    const folder = active.dataset.treeFolder;
    const expanded = active.getAttribute("aria-expanded");
    const focusRow = (index: number) => rows[Math.max(0, Math.min(rows.length - 1, index))]?.focus();
    const focusPath = (path: string) =>
      listEl.querySelector<HTMLButtonElement>(`button.shader-ide-tree-item[data-tree-path="${CSS.escape(path)}"]`)?.focus();
    const setOpen = (folderPath: string, open: boolean) => {
      current.setOpen(folderPath, open);
      focusPath(folderPath); // the redraw replaced the row
    };
    if (event.key === "ArrowDown") focusRow(at + 1);
    else if (event.key === "ArrowUp") focusRow(at - 1);
    else if (event.key === "Home") focusRow(0);
    else if (event.key === "End") focusRow(rows.length - 1);
    else if (event.key === "ArrowRight" && folder !== undefined && expanded === "false") setOpen(folder, true);
    else if (event.key === "ArrowRight" && folder !== undefined && expanded === "true") focusRow(at + 1);
    else if (event.key === "ArrowLeft" && folder !== undefined && expanded === "true") setOpen(folder, false);
    else if (event.key === "ArrowLeft" && path) focusPath(parentOf(path));
    else return;
    event.preventDefault();
  });
}
