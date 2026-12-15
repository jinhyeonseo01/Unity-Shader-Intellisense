// Outline panel: one row per symbol with a kind badge,
// the name and its line, on the same row metrics as the file tree. A filter
// box narrows long outlines; it keeps its text while files change.

import type { ViewerOutlineItem } from "../types";

export type RenderOutlineOptions = {
  outline: ViewerOutlineItem[];
  listEl: HTMLElement;
  emptyText?: string;
  /** Placeholder of the filter box. */
  filterPlaceholder?: string;
  onSelect: (line: number, col: number) => void;
};

// Short badge and colour class per kind (VS Code-like letters).
const KIND_BADGE: Record<string, string> = {
  function: "f", macro: "M", struct: "S", variable: "v", field: "·", cbuffer: "C", parameter: "p",
  pass: "P", subshader: "▣", shader: "◆", property: "≡", keyword: "K",
};

let filterText = "";
let lastOptions: RenderOutlineOptions | null = null;

function drawRows(options: RenderOutlineOptions, rowsEl: HTMLElement): void {
  const query = filterText.trim().toLowerCase();
  const items = query ? options.outline.filter((item) => item.name.toLowerCase().includes(query)) : options.outline;
  rowsEl.replaceChildren();
  for (const item of items) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "shader-ide-item shader-ide-outline-row";
    button.title = `${item.kind} ${item.name} (${item.range.start.line})`;
    const badge = document.createElement("span");
    badge.className = `shader-ide-outline-badge is-${item.kind}`;
    badge.textContent = KIND_BADGE[item.kind] ?? item.kind.slice(0, 1);
    badge.setAttribute("aria-hidden", "true");
    const name = document.createElement("span");
    name.className = "shader-ide-outline-name";
    name.textContent = item.name;
    const line = document.createElement("span");
    line.className = "shader-ide-outline-line";
    line.textContent = String(item.range.start.line);
    button.append(badge, name, line);
    button.addEventListener("click", () => options.onSelect(item.range.start.line, item.range.start.col));
    rowsEl.appendChild(button);
  }
  if (items.length === 0) {
    const empty = document.createElement("p");
    empty.className = "shader-ide-empty";
    empty.textContent = options.emptyText || "No symbols in this file.";
    rowsEl.appendChild(empty);
  }
}

export function renderOutlinePanel(options: RenderOutlineOptions): void {
  lastOptions = options;
  let filter = options.listEl.querySelector<HTMLInputElement>(":scope > .shader-ide-outline-filter");
  let rowsEl = options.listEl.querySelector<HTMLElement>(":scope > .shader-ide-outline-rows");
  if (!filter || !rowsEl) {
    options.listEl.replaceChildren();
    filter = document.createElement("input");
    filter.type = "search";
    filter.className = "shader-ide-search-input shader-ide-outline-filter";
    filter.spellcheck = false;
    filter.autocomplete = "off";
    filter.value = filterText;
    rowsEl = document.createElement("div");
    rowsEl.className = "shader-ide-outline-rows";
    const rows = rowsEl;
    filter.addEventListener("input", () => {
      filterText = filter?.value ?? "";
      if (lastOptions) drawRows(lastOptions, rows);
    });
    options.listEl.append(filter, rowsEl);
  }
  filter.placeholder = options.filterPlaceholder ?? "";
  filter.setAttribute("aria-label", options.filterPlaceholder ?? "");
  drawRows(options, rowsEl);
}
