// Package file panel of the code view: a package → folder → file
// tree drawn with the shared tree rows, model and keys of `ui/tree` (the
// workspace explorer uses the same), filter chips (package, file type), a ranked flat result list
// while a query is typed, the active file revealed, and keyboard navigation.
// Expanded folders and filters are kept for the browser session.
// Each package root (`Packages/<name>`, `<BUILTIN>`) is a top folder.
// On the Graph page the panel also lists the workspace: its files
// (`Assets/...`) make an `Assets` root above the packages, as in
// Unity's Project window. The package filter leaves them out.

import type { ViewerFileEntry } from "../types";
import { BUILTIN_INCLUDE_ROOT, fileIdRoot } from "@clerin/shader-engine/preprocess/include-resolver";
import { PACKAGE_SCOPE_ORDER } from "@clerin/shader-engine/index/package-order";
import { buildTreeItemContent, createTreeRow, fileGlyphKind, folderGlyphKind } from "./tree/tree-item";
import { bindTreeKeyboard } from "./tree/tree-keyboard";
import { buildPathTree, flattenPathTree, listPathTreeFolders, pathBaseName, pathParent, type PathTreeFolder } from "./tree/path-tree";

export type RenderFilesPanelOptions = {
  files: ViewerFileEntry[];
  query: string;
  activeFileId: string | null;
  listEl: HTMLElement;
  emptyEl: HTMLElement;
  filtersEl?: HTMLElement | null;
  /** Button in the search box that folds the filter panel open and closed. */
  filterToggleEl?: HTMLButtonElement | null;
  /** "{count} files" in the UI language. */
  resultCountText: (count: number) => string;
  filterLabels: { packages: string; types: string; reset: string; active: (count: number) => string };
  onSelect: (fileId: string) => void;
  onContextMenu?: (fileId: string, point: { x: number; y: number }) => void;
  onFolderContextMenu?: (folderPath: string, point: { x: number; y: number }) => void;
  /** Ctrl+Shift+C on a row. */
  onCopyPath?: (path: string) => void;
  quickStart?: {
    label: string;
    active: boolean;
    onSelect: () => void;
  };
};

const FILE_TYPES = [".shader", ".hlsl", ".cginc", ".compute"];
const SCOPE_LABELS: Record<string, string> = {
  "Packages/com.unity.render-pipelines.universal": "URP",
  "Packages/com.unity.render-pipelines.universal-config": "URP Config",
  "Packages/com.unity.render-pipelines.core": "Core",
  [BUILTIN_INCLUDE_ROOT]: "Built-in",
};
const EXPANDED_KEY = "shader-ide.files.expanded.v1";
const FILTERS_KEY = "shader-ide.files.filters.v1";
const FILTERS_OPEN_KEY = "shader-ide.files.filters-open.v1";

const readSession = <T>(key: string, fallback: T): T => {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};
const writeSession = (key: string, value: unknown): void => {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage unavailable: keep the state in memory only
  }
};

const expanded = new Set<string>(readSession<string[]>(EXPANDED_KEY, []));
const filters = readSession<{ scopes: string[]; types: string[] }>(FILTERS_KEY, { scopes: [], types: [] });
let filtersOpen = readSession<boolean>(FILTERS_OPEN_KEY, false);
let revealedFileId: string | null = null;
let lastOptions: RenderFilesPanelOptions | null = null;

const scopeOf = fileIdRoot;
const typeOf = (fileId: string) => {
  const ext = /\.[a-z]+$/i.exec(fileId)?.[0].toLowerCase() ?? "";
  return ext === ".hlsli" ? ".hlsl" : ext;
};
const baseName = pathBaseName;
const parentOf = pathParent;

function passesFilters(fileId: string): boolean {
  return (filters.scopes.length === 0 || filters.scopes.includes(scopeOf(fileId)))
    && (filters.types.length === 0 || filters.types.includes(typeOf(fileId)));
}

const fileIdOf = (file: ViewerFileEntry) => file.fileId;

// The workspace root (no package scope, index -1) comes first, then the packages in order.
function buildTree(files: ViewerFileEntry[]): PathTreeFolder<ViewerFileEntry>[] {
  return buildPathTree({
    files,
    pathOf: fileIdOf,
    parentOf: (path) => (path === fileIdRoot(path) ? "" : pathParent(path)),
    compareRoots: (a, b) => PACKAGE_SCOPE_ORDER.indexOf(scopeOf(a.path)) - PACKAGE_SCOPE_ORDER.indexOf(scopeOf(b.path)),
  });
}

// Higher is better: name equals, name starts with, name contains, path contains.
function matchScore(file: ViewerFileEntry, query: string): number {
  const name = baseName(file.fileId).toLowerCase();
  if (name === query || name.replace(/\.[a-z]+$/, "") === query) return 4;
  if (name.startsWith(query)) return 3;
  if (name.includes(query)) return 2;
  return file.fileId.toLowerCase().includes(query) ? 1 : 0;
}

function highlighted(text: string, query: string): DocumentFragment {
  const fragment = document.createDocumentFragment();
  const at = query ? text.toLowerCase().indexOf(query) : -1;
  if (at < 0) {
    fragment.append(text);
    return fragment;
  }
  const mark = document.createElement("mark");
  mark.textContent = text.slice(at, at + query.length);
  fragment.append(text.slice(0, at), mark, text.slice(at + query.length));
  return fragment;
}

function fileRow(file: ViewerFileEntry, depth: number, options: RenderFilesPanelOptions, query: string, showPath: boolean): HTMLElement {
  const { wrap, button } = createTreeRow({ kind: "file", depth, path: file.fileId });
  const active = file.fileId === options.activeFileId;
  button.classList.toggle("is-active", active);
  if (active) button.setAttribute("aria-current", "true");
  const content = buildTreeItemContent(baseName(file.fileId), fileGlyphKind(file.fileId));
  content.querySelector(".shader-ide-tree-label")?.replaceChildren(highlighted(baseName(file.fileId), query));
  if (showPath) {
    const path = document.createElement("span");
    path.className = "shader-ide-files-result-path";
    path.textContent = parentOf(file.fileId);
    content.appendChild(path);
  }
  button.appendChild(content);
  button.addEventListener("click", () => options.onSelect(file.fileId));
  if (options.onContextMenu) {
    button.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      options.onContextMenu?.(file.fileId, { x: event.clientX, y: event.clientY });
    });
  }
  return wrap;
}

function folderLabel(folder: PathTreeFolder<ViewerFileEntry>, depth: number): string {
  if (depth !== 0) return folder.name;
  return SCOPE_LABELS[folder.path] ?? folder.name;
}

function folderRow(folder: PathTreeFolder<ViewerFileEntry>, depth: number, isOpen: boolean, options: RenderFilesPanelOptions): HTMLElement {
  const toggle = () => toggleFolder(folder.path);
  const { wrap, button } = createTreeRow({ kind: "folder", depth, path: folder.path, open: isOpen, onToggle: toggle });
  // Every folder shows how many files it holds, subfolders included.
  button.appendChild(buildTreeItemContent(folderLabel(folder, depth), folderGlyphKind(depth === 0, isOpen), String(folder.fileCount)));
  button.addEventListener("click", toggle);
  if (options.onFolderContextMenu) {
    button.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      options.onFolderContextMenu?.(folder.path, { x: event.clientX, y: event.clientY });
    });
  }
  return wrap;
}

function toggleFolder(path: string, open?: boolean): void {
  const next = open ?? !expanded.has(path);
  if (next) expanded.add(path);
  else expanded.delete(path);
  writeSession(EXPANDED_KEY, [...expanded]);
  rerender();
}

/** Closes every folder of the package tree ("Collapse All"). */
export function collapseAllFilesFolders(): void {
  expanded.clear();
  writeSession(EXPANDED_KEY, []);
  rerender();
}

/** Opens a folder and every folder below it ("Expand All" on a folder). */
export function expandFilesFolder(folderPath: string): void {
  if (!lastOptions) return;
  const roots = buildTree(lastOptions.files.filter((file) => passesFilters(file.fileId)));
  for (const folder of listPathTreeFolders(roots)) {
    if (folder.path === folderPath || folder.path.startsWith(`${folderPath}/`)) expanded.add(folder.path);
  }
  for (let path = parentOf(folderPath); path; path = parentOf(path)) expanded.add(path);
  writeSession(EXPANDED_KEY, [...expanded]);
  rerender();
}

const rerender = () => {
  if (lastOptions) renderFilesPanel(lastOptions);
};

// Filters fold into a panel under the search box. The toggle button shows how
// many filters are on, so a closed panel still tells that the tree is narrowed.
function renderFilters(options: RenderFilesPanelOptions): void {
  const el = options.filtersEl;
  const toggle = options.filterToggleEl;
  if (!el) return;
  const activeCount = filters.scopes.length + filters.types.length;
  if (toggle) {
    if (!toggle.dataset.ideBound) {
      toggle.dataset.ideBound = "1";
      toggle.addEventListener("click", () => {
        filtersOpen = !filtersOpen;
        writeSession(FILTERS_OPEN_KEY, filtersOpen);
        rerender();
      });
    }
    toggle.setAttribute("aria-expanded", filtersOpen ? "true" : "false");
    toggle.classList.toggle("is-open", filtersOpen);
    toggle.classList.toggle("is-active", activeCount > 0);
    const badge = toggle.querySelector<HTMLElement>("[data-ide-files-filter-badge]");
    if (badge) {
      badge.hidden = activeCount === 0;
      badge.textContent = String(activeCount);
    }
    if (activeCount > 0) toggle.title = options.filterLabels.active(activeCount);
  }
  el.hidden = !filtersOpen;
  if (!filtersOpen) return;

  const group = (label: string, values: string[], selected: string[], text: (v: string) => string, key: "scopes" | "types") => {
    const section = document.createElement("div");
    section.className = "shader-ide-files-filter-section";
    const heading = document.createElement("span");
    heading.className = "shader-ide-files-filter-heading";
    heading.textContent = label;
    const row = document.createElement("div");
    row.className = "shader-ide-files-filter-group";
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", label);
    section.append(heading, row);
    for (const value of values) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = `shader-ide-files-chip${selected.includes(value) ? " is-on" : ""}`;
      chip.setAttribute("aria-pressed", selected.includes(value) ? "true" : "false");
      chip.textContent = text(value);
      chip.addEventListener("click", () => {
        const list = filters[key];
        const at = list.indexOf(value);
        if (at >= 0) list.splice(at, 1);
        else list.push(value);
        writeSession(FILTERS_KEY, filters);
        rerender();
      });
      row.appendChild(chip);
    }
    return section;
  };
  const sections: HTMLElement[] = [
    group(options.filterLabels.packages, PACKAGE_SCOPE_ORDER, filters.scopes, (v) => SCOPE_LABELS[v] ?? v, "scopes"),
    group(options.filterLabels.types, FILE_TYPES, filters.types, (v) => v, "types"),
  ];
  if (activeCount > 0) {
    const reset = document.createElement("button");
    reset.type = "button";
    reset.className = "shader-ide-files-filter-reset";
    reset.textContent = options.filterLabels.reset;
    reset.addEventListener("click", () => {
      filters.scopes.length = 0;
      filters.types.length = 0;
      writeSession(FILTERS_KEY, filters);
      rerender();
    });
    sections.push(reset);
  }
  el.replaceChildren(...sections);
}

export function renderFilesPanel(options: RenderFilesPanelOptions): void {
  lastOptions = options;
  bindTreeKeyboard(options.listEl, { setOpen: (path, open) => toggleFolder(path, open), copyPath: options.onCopyPath });
  renderFilters(options);
  const query = options.query.trim().toLowerCase();
  const files = options.files.filter((file) => passesFilters(file.fileId));

  // Reveal a newly active file: open its folders, scroll to it after drawing.
  const reveal = options.activeFileId && options.activeFileId !== revealedFileId ? options.activeFileId : null;
  if (reveal) {
    revealedFileId = reveal;
    for (let path = parentOf(reveal); path; path = parentOf(path)) expanded.add(path);
    writeSession(EXPANDED_KEY, [...expanded]);
  }

  options.listEl.replaceChildren();
  options.listEl.setAttribute("role", "tree");
  if (options.quickStart && !query) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `shader-ide-item shader-ide-tree-item shader-ide-item--quickstart${options.quickStart.active ? " is-active" : ""}`;
    // A row of the tree like the files below it (a tree holds treeitems only).
    button.setAttribute("role", "treeitem");
    button.setAttribute("aria-selected", options.quickStart.active ? "true" : "false");
    button.textContent = options.quickStart.label;
    button.title = options.quickStart.label;
    button.addEventListener("click", () => options.quickStart?.onSelect());
    options.listEl.appendChild(button);
  }

  let shown = files.length;
  if (query) {
    const ranked = files
      .map((file, order) => ({ file, order, score: matchScore(file, query) }))
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score || a.order - b.order);
    shown = ranked.length;
    const count = document.createElement("p");
    count.className = "shader-ide-files-result-count";
    count.textContent = options.resultCountText(ranked.length);
    options.listEl.appendChild(count);
    for (const { file } of ranked) options.listEl.appendChild(fileRow(file, 0, options, query, true));
  } else {
    const rows = flattenPathTree(buildTree(files), { pathOf: fileIdOf, isOpen: (folder) => expanded.has(folder.path) });
    for (const row of rows) {
      options.listEl.appendChild(row.kind === "folder"
        ? folderRow(row.folder, row.depth, row.isOpen, options)
        : fileRow(row.file, row.depth, options, "", false));
    }
  }
  options.emptyEl.hidden = shown > 0;

  if (reveal) {
    const active = options.listEl.querySelector<HTMLElement>(".shader-ide-tree-file.is-active");
    active?.scrollIntoView({ block: "nearest" });
  }
}

// "/" anywhere outside a text field focuses the search box.
export function bindFilesSearchShortcut(resolveInput: () => HTMLInputElement): void {
  document.addEventListener("keydown", (event) => {
    const searchInput = resolveInput();
    if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
    if (!searchInput.offsetParent) return; // panel hidden
    event.preventDefault();
    searchInput.focus();
    searchInput.select();
  });
}
