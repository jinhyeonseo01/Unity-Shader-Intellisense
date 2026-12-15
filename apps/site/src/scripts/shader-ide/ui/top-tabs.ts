import type { ViewerFileEntry } from "../types";
import { createLucideIcon } from "../../shared/ui/lucide-icon";
import { ChevronDown } from "lucide";

export type RenderTopTabsOptions = {
  tabFileIds: string[];
  activeFileId: string | null;
  filesById: Map<string, ViewerFileEntry>;
  containerEl: HTMLElement;
  tabLabelById?: Record<string, string>;
  isTabClosable?: (fileId: string, tabCount: number) => boolean;
  labels?: {
    emptyText: string;
    closeTabTitle: string;
    closeTabAria: (tabLabel: string) => string;
    /** Title of the open-tabs list (narrow screens), given the tab count. */
    listTitle?: (count: number) => string;
  };
  onSelect: (fileId: string) => void;
  onClose: (fileId: string) => void;
  onReorder: (draggedFileId: string, targetFileId: string, placement: "before" | "after") => void;
  onReorderToEnd: (draggedFileId: string) => void;
  onContextMenu?: (fileId: string, point: { x: number; y: number }) => void;
};

function toFolderPath(displayPath: string): string {
  const normalized = displayPath.replace(/\\/g, "/");
  const slash = normalized.lastIndexOf("/");
  return slash > 0 ? normalized.slice(0, slash) : "";
}

function toTabLabel(fileId: string): string {
  const normalized = fileId.replace(/\\/g, "/");
  const segments = normalized.split("/");
  return segments[segments.length - 1] || fileId;
}

export function renderTopTabs(options: RenderTopTabsOptions): void {
  const { tabFileIds, activeFileId, filesById, containerEl } = options;
  const labels = options.labels || {
    emptyText: "No file opened.",
    closeTabTitle: "Close tab",
    closeTabAria: (tabLabel: string) => `Close ${tabLabel}`,
  };
  // Keep the strip's scroll position across the re-render.
  const previousScrollLeft = containerEl.scrollLeft;
  containerEl.innerHTML = "";
  let draggedFileId: string | null = null;
  // Properties, not listeners: every render replaces the last one's.
  containerEl.ondragover = null;
  containerEl.ondrop = null;

  function clearDropClasses(): void {
    const nodes = containerEl.querySelectorAll<HTMLElement>(".shader-ide-tab");
    for (const node of nodes) {
      node.classList.remove("is-drop-before", "is-drop-after", "is-dragging");
    }
  }

  function resolvePlacement(event: DragEvent, targetEl: HTMLElement): "before" | "after" {
    const rect = targetEl.getBoundingClientRect();
    const midX = rect.left + rect.width * 0.5;
    return event.clientX < midX ? "before" : "after";
  }

  if (tabFileIds.length === 0) {
    const empty = document.createElement("p");
    empty.className = "shader-ide-tabs-empty";
    empty.textContent = labels.emptyText;
    containerEl.appendChild(empty);
    closeTabListMenu();
    return;
  }

  // Allow dropping on the blank tail area to move a tab to the very end.
  containerEl.ondragover = (event) => {
    if (!draggedFileId) return;
    const target = event.target as HTMLElement | null;
    const tabTarget = target?.closest?.(".shader-ide-tab");
    if (tabTarget) return;
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = "move";
    }
    clearDropClasses();
    const allTabs = containerEl.querySelectorAll<HTMLElement>(".shader-ide-tab");
    allTabs[allTabs.length - 1]?.classList.add("is-drop-after");
  };

  containerEl.ondrop = (event) => {
    if (!draggedFileId) return;
    const target = event.target as HTMLElement | null;
    const tabTarget = target?.closest?.(".shader-ide-tab");
    if (tabTarget) return;
    event.preventDefault();
    options.onReorderToEnd(draggedFileId);
    clearDropClasses();
    draggedFileId = null;
  };

  for (const fileId of tabFileIds) {
    const fileEntry = filesById.get(fileId);
    const tabLabel = options.tabLabelById?.[fileId] || toTabLabel(fileId);
    const canClose = options.isTabClosable ? options.isTabClosable(fileId, tabFileIds.length) : true;
    const item = document.createElement("div");
    item.className = `shader-ide-tab${fileId === activeFileId ? " is-active" : ""}`;
    item.draggable = true;
    item.dataset.fileId = fileId;

    const selectButton = document.createElement("button");
    selectButton.type = "button";
    selectButton.className = "shader-ide-tab-select";
    selectButton.textContent = tabLabel;
    selectButton.draggable = false;
    selectButton.title = fileEntry?.fileId || tabLabel;
    selectButton.addEventListener("click", () => {
      options.onSelect(fileId);
    });
    item.appendChild(selectButton);

    const closeButton = document.createElement("button");
    closeButton.type = "button";
    closeButton.className = "shader-ide-tab-close";
    closeButton.textContent = "×";
    closeButton.ariaLabel = labels.closeTabAria(selectButton.textContent || "");
    closeButton.title = labels.closeTabTitle;
    closeButton.disabled = !canClose;
    closeButton.draggable = false;
    closeButton.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      options.onClose(fileId);
    });
    item.appendChild(closeButton);

    // Middle-click close behavior to align with common desktop IDE tabs.
    item.addEventListener("auxclick", (event) => {
      if (event.button !== 1) return;
      if (!canClose) return;
      event.preventDefault();
      event.stopPropagation();
      options.onClose(fileId);
    });

    if (options.onContextMenu) {
      item.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        options.onContextMenu?.(fileId, { x: event.clientX, y: event.clientY });
      });
    }

    // HTML5 drag-and-drop reorder: source tab id is tracked in-memory.
    item.addEventListener("dragstart", (event) => {
      draggedFileId = fileId;
      item.classList.add("is-dragging");
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", fileId);
      }
    });

    item.addEventListener("dragover", (event) => {
      if (!draggedFileId || draggedFileId === fileId) return;
      event.preventDefault();
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = "move";
      }
      const placement = resolvePlacement(event, item);
      clearDropClasses();
      item.classList.add(placement === "before" ? "is-drop-before" : "is-drop-after");
    });

    item.addEventListener("drop", (event) => {
      if (!draggedFileId || draggedFileId === fileId) return;
      event.preventDefault();
      const placement = resolvePlacement(event, item);
      options.onReorder(draggedFileId, fileId, placement);
      clearDropClasses();
      draggedFileId = null;
    });

    item.addEventListener("dragend", () => {
      clearDropClasses();
      draggedFileId = null;
    });

    containerEl.appendChild(item);
  }

  // Open-tabs list: on narrow screens the strip
  // shows a few tabs, so a button pinned at its right end lists them all
  // (CSS shows it only there). The list stays open while tabs close from it.
  const listTitle = labels.listTitle?.(tabFileIds.length) || String(tabFileIds.length);
  const listButton = document.createElement("button");
  listButton.type = "button";
  listButton.className = "shader-ide-tabs-list-btn";
  listButton.title = listTitle;
  listButton.setAttribute("aria-label", listTitle);
  listButton.setAttribute("aria-haspopup", "true");
  const countEl = document.createElement("span");
  countEl.className = "shader-ide-tabs-list-count";
  countEl.textContent = String(tabFileIds.length);
  listButton.appendChild(countEl);
  listButton.appendChild(createLucideIcon(ChevronDown, "shader-ide-tabs-list-chevron"));
  const menuOptions: TabListMenuOptions = {
    anchorEl: listButton,
    title: listTitle,
    entries: tabFileIds.map((fileId) => ({
      fileId,
      label: options.tabLabelById?.[fileId] || toTabLabel(fileId),
      detail: toFolderPath(filesById.get(fileId)?.displayPath || ""),
      isActive: fileId === activeFileId,
      canClose: options.isTabClosable ? options.isTabClosable(fileId, tabFileIds.length) : true,
    })),
    closeTabTitle: labels.closeTabTitle,
    closeTabAria: labels.closeTabAria,
    onSelect: options.onSelect,
    onClose: options.onClose,
  };
  listButton.addEventListener("click", (event) => {
    event.stopPropagation();
    if (openTabListMenu?.containerEl === containerEl) closeTabListMenu();
    else showTabListMenu(containerEl, menuOptions);
  });
  containerEl.appendChild(listButton);
  if (openTabListMenu?.containerEl === containerEl) showTabListMenu(containerEl, menuOptions);
  else listButton.setAttribute("aria-expanded", "false");

  containerEl.scrollLeft = previousScrollLeft;
  revealActiveTab(containerEl, listButton);
}

// Scroll the strip just enough that the active tab is fully visible, left of
// the pinned list button.
function revealActiveTab(containerEl: HTMLElement, listButton: HTMLElement): void {
  const activeEl = containerEl.querySelector<HTMLElement>(".shader-ide-tab.is-active");
  if (!activeEl || containerEl.scrollWidth <= containerEl.clientWidth) return;
  const stripRect = containerEl.getBoundingClientRect();
  const tabRect = activeEl.getBoundingClientRect();
  const buttonWidth = listButton.offsetParent ? listButton.getBoundingClientRect().width : 0;
  const left = tabRect.left - stripRect.left + containerEl.scrollLeft;
  const right = left + tabRect.width;
  const viewLeft = containerEl.scrollLeft;
  const viewWidth = containerEl.clientWidth - buttonWidth;
  if (left < viewLeft) containerEl.scrollLeft = left;
  else if (right > viewLeft + viewWidth) containerEl.scrollLeft = right - viewWidth;
}

type TabListEntry = {
  fileId: string;
  label: string;
  detail: string;
  isActive: boolean;
  canClose: boolean;
};

type TabListMenuOptions = {
  anchorEl: HTMLElement;
  title: string;
  entries: TabListEntry[];
  closeTabTitle: string;
  closeTabAria: (tabLabel: string) => string;
  onSelect: (fileId: string) => void;
  onClose: (fileId: string) => void;
};

let openTabListMenu: { containerEl: HTMLElement; menuEl: HTMLElement; anchorEl: HTMLElement } | null = null;
let tabListDismissBound = false;

function closeTabListMenu(): void {
  if (!openTabListMenu) return;
  openTabListMenu.menuEl.remove();
  openTabListMenu.anchorEl.setAttribute("aria-expanded", "false");
  openTabListMenu = null;
}

function showTabListMenu(containerEl: HTMLElement, options: TabListMenuOptions): void {
  // Fixed to the viewport so the strip's horizontal scrolling does not clip
  // it; it lives in the viewer root to keep the viewer's styles.
  const hostEl = containerEl.closest<HTMLElement>(".shader-code-viewer-root--ide") || document.body;
  const menuEl = openTabListMenu?.menuEl || document.createElement("div");
  menuEl.className = "shader-ide-tabs-list-menu";
  menuEl.setAttribute("role", "menu");
  menuEl.setAttribute("aria-label", options.title);
  menuEl.replaceChildren();
  const headEl = document.createElement("p");
  headEl.className = "shader-ide-tabs-list-head";
  headEl.textContent = options.title;
  menuEl.appendChild(headEl);
  for (const entry of options.entries) {
    const rowEl = document.createElement("div");
    rowEl.className = `shader-ide-tabs-list-row${entry.isActive ? " is-active" : ""}`;
    const selectEl = document.createElement("button");
    selectEl.type = "button";
    selectEl.className = "shader-ide-tabs-list-select";
    selectEl.setAttribute("role", "menuitem");
    if (entry.isActive) selectEl.setAttribute("aria-current", "true");
    const nameEl = document.createElement("span");
    nameEl.className = "shader-ide-tabs-list-name";
    nameEl.textContent = entry.label;
    selectEl.appendChild(nameEl);
    if (entry.detail && entry.detail !== entry.label) {
      const detailEl = document.createElement("span");
      detailEl.className = "shader-ide-tabs-list-detail";
      detailEl.textContent = entry.detail;
      selectEl.appendChild(detailEl);
    }
    selectEl.addEventListener("click", () => {
      closeTabListMenu();
      options.onSelect(entry.fileId);
    });
    rowEl.appendChild(selectEl);
    const closeEl = document.createElement("button");
    closeEl.type = "button";
    closeEl.className = "shader-ide-tabs-list-close";
    closeEl.textContent = "×";
    closeEl.title = options.closeTabTitle;
    closeEl.setAttribute("aria-label", options.closeTabAria(entry.label));
    closeEl.disabled = !entry.canClose;
    closeEl.addEventListener("click", (event) => {
      event.stopPropagation();
      options.onClose(entry.fileId);
    });
    rowEl.appendChild(closeEl);
    menuEl.appendChild(rowEl);
  }
  if (menuEl.parentElement !== hostEl) hostEl.appendChild(menuEl);
  const anchorRect = options.anchorEl.getBoundingClientRect();
  menuEl.style.top = `${Math.round(anchorRect.bottom + 2)}px`;
  menuEl.style.right = `${Math.max(4, Math.round(document.documentElement.clientWidth - anchorRect.right))}px`;
  openTabListMenu = { containerEl, menuEl, anchorEl: options.anchorEl };
  options.anchorEl.setAttribute("aria-expanded", "true");
  if (tabListDismissBound) return;
  tabListDismissBound = true;
  document.addEventListener("pointerdown", (event) => {
    if (!openTabListMenu) return;
    const target = event.target;
    if (target instanceof Node && (openTabListMenu.menuEl.contains(target) || openTabListMenu.anchorEl.contains(target))) return;
    closeTabListMenu();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeTabListMenu();
  });
  window.addEventListener("resize", () => closeTabListMenu());
}
