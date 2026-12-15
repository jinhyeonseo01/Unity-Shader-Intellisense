// Side views (2026-12-01): one panel slot left of the editor and the icon rail
// beside it, like an activity bar. Every view (file tree, outline, analyzer,
// display settings, ...) registers itself here with an icon and an element;
// the rail gets one button per view, panels first and tools after them in
// registration order. One view shows at a time: pressing a button shows its
// view, pressing the active one again collapses the slot. A new tool only
// needs a `register` call.
//
// On narrow screens the slot is a drawer over the editor and the rail sits in
// the editor toolbar (CSS); a tap outside the drawer closes it.

import { parseCollapsedDataset } from "../state/ui-state";
import { createLucideIcon, type IconNode } from "../../shared/ui/lucide-icon";
import { isNarrowLayout, NARROW_LAYOUT_QUERY } from "./narrow-layout";


export type SideViewGroup = "panels" | "tools";

export type SideViewDef = {
  id: string;
  group: SideViewGroup;
  icon: IconNode;
  /** The view's name, for the button's label and tooltip. */
  label: () => string;
  /** Shown in the slot while the view is active. Views may share one element. */
  element: HTMLElement;
  /** A view that does not apply to the current page keeps no button. */
  isAvailable?: () => boolean;
  /** Called after the view became visible (also on start). */
  onShow?: () => void;
};

export type SideViewController = {
  register: (def: SideViewDef) => void;
  /** Show the view, or collapse the slot when it is the visible one. */
  toggle: (id: string) => void;
  show: (id: string) => void;
  hide: () => void;
  /** The visible view, or null while the slot is collapsed. */
  activeId: () => string | null;
  isShown: (id: string) => boolean;
  /** Re-check availability and labels (page changed, locale text). */
  sync: () => void;
  onChange: (listener: () => void) => void;
  /** Close the slot after a pick (file, symbol) on narrow screens, where it covers the editor. */
  closeAfterPickOnNarrow: (id: string) => void;
};

type Labels = {
  open: (name: string) => string;
  close: (name: string) => string;
};

type Options = {
  shellEl: HTMLElement;
  railEl: HTMLElement;
  slotEl: HTMLElement;
  labels: Labels;
  storageKey: string;
  /** The view shown when nothing is stored (null: start collapsed). */
  defaultId: string | null;
};

type Entry = SideViewDef & { buttonEl: HTMLButtonElement };

const GROUP_ORDER: readonly SideViewGroup[] = ["panels", "tools"];

export const SIDE_VIEW_STORAGE_KEY = "shader-ide.layout.sideView.v1";

/** Files shows by default unless the page asks for a collapsed slot. */
export function defaultSideViewId(root: HTMLElement): string | null {
  return parseCollapsedDataset(root.dataset.initialFilesCollapsed, false) ? null : "files";
}

/**
 * Open or collapse the slot as soon as the shell is drawn, before the views
 * register (after Monaco loads): the controller later shows the same choice,
 * so the editor does not move sideways (CLS).
 */
export function applyInitialSideCollapse(shellEl: HTMLElement, defaultId: string | null): void {
  const selectedId = isNarrowLayout() ? null : readStoredId(SIDE_VIEW_STORAGE_KEY, defaultId);
  shellEl.classList.toggle("is-side-collapsed", !selectedId);
}

export function createSideViewController(options: Options): SideViewController {
  const { shellEl, railEl, slotEl, labels, storageKey } = options;
  const entries: Entry[] = [];
  const listeners: Array<() => void> = [];
  // The chosen view. It can be unavailable on the current page; then the slot
  // shows nothing until the user picks another view or the page changes back.
  let selectedId: string | null = readStoredId(storageKey, options.defaultId);
  if (isNarrowLayout()) selectedId = null;
  let lastShownId: string | null = null;

  const visibleEntry = (): Entry | undefined => {
    if (!selectedId) return undefined;
    const entry = entries.find((candidate) => candidate.id === selectedId);
    return entry && (entry.isAvailable?.() ?? true) ? entry : undefined;
  };

  const renderRail = () => {
    const nodes: HTMLElement[] = [];
    for (const group of GROUP_ORDER) {
      const groupEntries = entries.filter((entry) => entry.group === group);
      if (groupEntries.length === 0) continue;
      if (nodes.length > 0) {
        const separator = document.createElement("span");
        separator.className = "shader-ide-side-rail-separator";
        separator.setAttribute("role", "separator");
        nodes.push(separator);
      }
      nodes.push(...groupEntries.map((entry) => entry.buttonEl));
    }
    railEl.replaceChildren(...nodes);
  };

  const apply = (notify: boolean) => {
    const visible = visibleEntry();
    let buttonCount = 0;
    for (const entry of entries) {
      const available = entry.isAvailable?.() ?? true;
      const isActive = visible?.id === entry.id;
      entry.buttonEl.hidden = !available;
      if (available) buttonCount += 1;
      const name = entry.label();
      const label = isActive ? labels.close(name) : labels.open(name);
      entry.buttonEl.classList.toggle("is-active", isActive);
      entry.buttonEl.setAttribute("aria-expanded", isActive ? "true" : "false");
      entry.buttonEl.setAttribute("aria-label", label);
      entry.buttonEl.title = label;
    }
    // Separators only between groups that still have a visible button.
    for (const separator of railEl.querySelectorAll<HTMLElement>(".shader-ide-side-rail-separator")) {
      const before = previousButton(separator);
      const after = nextButton(separator);
      separator.hidden = !before || !after;
    }
    const shownElements = new Set(entries.map((entry) => entry.element));
    for (const element of shownElements) element.hidden = element !== visible?.element;
    slotEl.dataset.sideView = visible?.id ?? "";
    shellEl.classList.toggle("is-side-collapsed", !visible);
    shellEl.style.setProperty("--ide-side-rail-count", String(buttonCount));
    const shownId = visible?.id ?? null;
    if (visible && shownId !== lastShownId) visible.onShow?.();
    lastShownId = shownId;
    if (notify) for (const listener of listeners) listener();
  };

  const store = () => {
    // Narrow screens open views as drawers for a moment: keep the desktop choice.
    if (isNarrowLayout()) return;
    try {
      window.localStorage.setItem(storageKey, selectedId ?? "");
    } catch {
      // Storage blocked: the choice lasts for this page.
    }
  };

  const show = (id: string) => {
    selectedId = id;
    store();
    apply(true);
  };

  const hide = () => {
    selectedId = null;
    store();
    apply(true);
  };

  const controller: SideViewController = {
    register: (def) => {
      const buttonEl = document.createElement("button");
      buttonEl.type = "button";
      buttonEl.className = "shader-ide-tool-rail-btn shader-ide-side-rail-btn";
      buttonEl.dataset.ideSideViewButton = def.id;
      if (def.element.id) buttonEl.setAttribute("aria-controls", def.element.id);
      const iconSlot = document.createElement("span");
      iconSlot.className = "shader-ide-icon-slot";
      iconSlot.setAttribute("aria-hidden", "true");
      iconSlot.appendChild(createLucideIcon(def.icon, "shader-ide-action-icon shader-ide-tool-rail-icon"));
      buttonEl.appendChild(iconSlot);
      buttonEl.addEventListener("click", () => controller.toggle(def.id));
      entries.push({ ...def, buttonEl });
      renderRail();
      apply(false);
    },
    toggle: (id) => {
      if (visibleEntry()?.id === id) hide();
      else show(id);
    },
    show,
    hide,
    activeId: () => visibleEntry()?.id ?? null,
    isShown: (id) => visibleEntry()?.id === id,
    sync: () => apply(false),
    onChange: (listener) => {
      listeners.push(listener);
    },
    closeAfterPickOnNarrow: (id) => {
      if (isNarrowLayout() && visibleEntry()?.id === id) hide();
    },
  };

  // Entering the narrow width closes the slot: the editor comes first there.
  window.matchMedia(NARROW_LAYOUT_QUERY).addEventListener("change", (event) => {
    if (event.matches) {
      selectedId = null;
      apply(true);
    } else {
      selectedId = readStoredId(storageKey, options.defaultId);
      apply(true);
    }
  });

  // A tap outside the open drawer closes it (narrow screens only). Menus and
  // dialogs opened from a view stay usable.
  document.addEventListener("pointerdown", (event) => {
    if (!isNarrowLayout() || !visibleEntry()) return;
    const target = event.target;
    if (!(target instanceof Node)) return;
    if (slotEl.contains(target) || railEl.contains(target)) return;
    if (target instanceof Element && target.closest("[data-ide-workspace-context], [data-ide-workspace-dialog], [role='dialog']")) return;
    hide();
  });

  return controller;
}

function readStoredId(storageKey: string, fallback: string | null): string | null {
  try {
    const stored = window.localStorage.getItem(storageKey);
    if (stored === null) return fallback;
    return stored || null;
  } catch {
    return fallback;
  }
}

function previousButton(node: Element): HTMLElement | null {
  let current = node.previousElementSibling;
  while (current) {
    if (current instanceof HTMLButtonElement && !current.hidden) return current;
    current = current.previousElementSibling;
  }
  return null;
}

function nextButton(node: Element): HTMLElement | null {
  let current = node.nextElementSibling;
  while (current) {
    if (current instanceof HTMLButtonElement && !current.hidden) return current;
    current = current.nextElementSibling;
  }
  return null;
}
