// Include hierarchy of the graph's file in the IDE side panel.
// "Includes": the files in the order the preprocessor reads them, include guards assumed; a
// `.shader` with several Passes gets one branch per Pass (each Pass is preprocessed on its
// own). A file met again is greyed, its tooltip says where it came in first.
// "Included by": the files that include it, outward; a file met again is greyed too.
// Click selects the file in the graph, double-click or Enter centers the graph on it, the
// line number opens the include line in the editor.

import { ChevronDown, ChevronRight } from "lucide";
import { createLucideIcon, type IconNode } from "../shared/ui/lucide-icon";
import { buildTreeItemContent, fileGlyphKind } from "../shader-ide/ui/tree/tree-item";
import { compareFiles, includeTree, includersOf, type IncludeGraph, type ShaderPass } from "@clerin/shader-include-graph/include-graph-model";

/** Levels open when a tree is drawn for a new file. */
const OPEN_LEVELS = 2;

export type IncludeTreePick =
  | { action: "select" | "focus"; fileId: string }
  /** Open `fileId` at `line` (the include line) in the editor. */
  | { action: "open"; fileId: string; line: number };

export type IncludeTreePanel = {
  /** Draw the tree of `root`; `passIndex` ≥ 0 keeps one of `passes`. */
  show: (root: string, passes: readonly ShaderPass[], passIndex: number) => void;
  /** Mark the file selected in the graph. */
  mark: (fileId: string | null) => void;
};

type Labels = {
  aria: (file: string) => string;
  again: (file: string, line: number) => string;
  empty: string;
  sides: { down: string; up: string };
  openLine: (file: string, line: number) => string;
};

type Row = {
  key: string;
  level: number;
  parentKey: string | null;
  hasChildren: boolean;
  /** A file row, or a Pass heading (`fileId` null). */
  fileId: string | null;
  label: string;
  /** The include line and the file it is in (the editor link). */
  line: number;
  lineFile: string | null;
  again: { file: string; line: number } | null;
};

export function mountIncludeTreePanel(
  listEl: HTMLElement,
  graph: IncludeGraph,
  labels: Labels,
  onPick: (pick: IncludeTreePick) => void,
): IncludeTreePanel {
  let rows: Row[] = [];
  const open = new Set<string>();
  let activeKey: string | null = null;
  let marked: string | null = null;
  let treeKey = "";
  let side: "down" | "up" = "down";
  let last: { root: string; passes: readonly ShaderPass[]; passIndex: number } | null = null;

  const sideBar = document.createElement("div");
  sideBar.className = "shader-ide-include-tree-sides";
  sideBar.setAttribute("role", "group");
  const sideButtons = (["down", "up"] as const).map((value) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "shader-ide-include-tree-side";
    b.textContent = labels.sides[value];
    b.addEventListener("click", () => {
      if (side === value) return;
      side = value;
      syncSides();
      if (last) {
        treeKey = "";
        build(last.root, last.passes, last.passIndex);
      }
    });
    sideBar.appendChild(b);
    return { value, b };
  });
  const syncSides = (): void => {
    for (const { value, b } of sideButtons) b.setAttribute("aria-pressed", String(value === side));
  };
  syncSides();

  const treeEl = document.createElement("div");
  treeEl.className = "shader-ide-include-tree";
  treeEl.setAttribute("role", "tree");
  listEl.replaceChildren(sideBar, treeEl);

  function visibleRows(): Row[] {
    const shown: Row[] = [];
    const hidden = new Set<string>();
    for (const row of rows) {
      if (row.parentKey && (hidden.has(row.parentKey) || !open.has(row.parentKey))) {
        hidden.add(row.key);
        continue;
      }
      shown.push(row);
    }
    return shown;
  }

  function draw(): void {
    const shown = visibleRows();
    if (!activeKey || !shown.some((row) => row.key === activeKey)) activeKey = shown[0]?.key ?? null;
    treeEl.replaceChildren();
    if (shown.length <= 1 && !shown[0]?.hasChildren) {
      const empty = document.createElement("p");
      empty.className = "shader-ide-empty";
      empty.textContent = labels.empty;
      treeEl.append(...shown.map(drawRow), empty);
      return;
    }
    treeEl.append(...shown.map(drawRow));
  }

  function drawRow(row: Row): HTMLElement {
    const item = document.createElement("div");
    item.className = "shader-ide-item shader-ide-include-tree-row";
    item.setAttribute("role", "treeitem");
    item.setAttribute("aria-level", String(row.level + 1));
    const isMarked = row.fileId !== null && row.fileId === marked;
    item.setAttribute("aria-selected", String(isMarked && !row.again));
    item.tabIndex = row.key === activeKey ? 0 : -1;
    item.dataset.key = row.key;
    item.style.paddingLeft = `${0.3 + row.level * 0.75}rem`;
    item.classList.toggle("is-again", !!row.again);
    item.classList.toggle("is-pass", row.fileId === null);
    item.classList.toggle("is-marked", isMarked);
    const twisty = document.createElement("span");
    twisty.className = "shader-ide-include-tree-twisty";
    if (row.hasChildren) {
      const expanded = open.has(row.key);
      item.setAttribute("aria-expanded", String(expanded));
      twisty.appendChild(createLucideIcon((expanded ? ChevronDown : ChevronRight) as IconNode, "shader-ide-tree-twisty-icon"));
    }
    const content = row.fileId === null
      ? buildTreeItemContent(row.label, "folder-open")
      : buildTreeItemContent(row.label, fileGlyphKind(row.label));
    item.append(twisty, content);
    if (row.line > 0 && row.lineFile) {
      const lineLink = document.createElement("a");
      lineLink.className = "shader-ide-include-tree-line";
      lineLink.textContent = String(row.line);
      lineLink.title = labels.openLine(graph.files.get(row.lineFile)?.name ?? row.lineFile, row.line);
      lineLink.dataset.line = String(row.line);
      lineLink.tabIndex = -1;
      content.appendChild(lineLink);
    }
    item.title = row.fileId === null
      ? row.label
      : row.again
        ? labels.again(graph.files.get(row.again.file)?.name ?? row.again.file, row.again.line)
        : (graph.files.get(row.fileId)?.displayPath ?? row.fileId);
    return item;
  }

  function rowOf(target: EventTarget | null): Row | null {
    const key = target instanceof Element ? target.closest<HTMLElement>("[data-key]")?.dataset.key : undefined;
    return key ? (rows.find((row) => row.key === key) ?? null) : null;
  }

  function toggle(row: Row): void {
    if (!row.hasChildren) return;
    if (open.has(row.key)) open.delete(row.key);
    else open.add(row.key);
    draw();
    treeEl.querySelector<HTMLElement>(`[data-key="${CSS.escape(row.key)}"]`)?.focus();
  }

  function activate(key: string, focusEl: boolean): void {
    activeKey = key;
    for (const el of treeEl.querySelectorAll<HTMLElement>("[data-key]")) el.tabIndex = el.dataset.key === key ? 0 : -1;
    const el = treeEl.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`);
    if (focusEl) el?.focus();
    el?.scrollIntoView({ block: "nearest" });
  }

  function pick(row: Row, action: "select" | "focus"): void {
    if (row.fileId === null) return;
    if (action === "focus" && row.level === 0) return;
    onPick({ action, fileId: row.fileId });
  }

  treeEl.addEventListener("click", (event) => {
    const row = rowOf(event.target);
    if (!row) return;
    activate(row.key, false);
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest(".shader-ide-include-tree-line") && row.lineFile) {
      onPick({ action: "open", fileId: row.lineFile, line: row.line });
      return;
    }
    if (target?.closest(".shader-ide-include-tree-twisty") || row.fileId === null) {
      toggle(row);
      return;
    }
    pick(row, "select");
  });
  treeEl.addEventListener("dblclick", (event) => {
    const row = rowOf(event.target);
    if (row) pick(row, "focus");
  });
  treeEl.addEventListener("keydown", (event) => {
    const shown = visibleRows();
    const index = shown.findIndex((row) => row.key === activeKey);
    const row = shown[index];
    if (!row) return;
    const go = (next: Row | undefined): void => {
      if (!next) return;
      event.preventDefault();
      activate(next.key, true);
      pick(next, "select");
    };
    switch (event.key) {
      case "ArrowDown": go(shown[index + 1]); break;
      case "ArrowUp": go(shown[index - 1]); break;
      case "Home": go(shown[0]); break;
      case "End": go(shown[shown.length - 1]); break;
      case "ArrowRight":
        event.preventDefault();
        if (row.hasChildren && !open.has(row.key)) toggle(row);
        else if (row.hasChildren) go(shown[index + 1]);
        break;
      case "ArrowLeft":
        event.preventDefault();
        if (row.hasChildren && open.has(row.key)) toggle(row);
        else go(shown.find((other) => other.key === row.parentKey));
        break;
      case "Enter":
        event.preventDefault();
        if (row.fileId === null) toggle(row);
        else pick(row, "focus");
        break;
    }
  });

  function add(row: Omit<Row, "hasChildren">, childCount: number): string {
    rows.push({ ...row, hasChildren: childCount > 0 });
    if (childCount > 0 && row.level < OPEN_LEVELS) open.add(row.key);
    return row.key;
  }

  /** The preprocessing tree under `parentKey` (one Pass when `lines` is given). */
  function addIncludes(root: string, lines: ReadonlySet<number> | undefined, level: number, parentKey: string): void {
    const tree = includeTree(graph, root, lines);
    const walk = (fileId: string, depth: number, key: string): void => {
      for (const entry of tree.children.get(fileId) ?? []) {
        const children = entry.first ? (tree.children.get(entry.fileId) ?? []) : [];
        const childKey = add({
          key: `${key}/${entry.fileId}:${entry.line}`,
          level: depth,
          parentKey: key,
          fileId: entry.fileId,
          label: graph.files.get(entry.fileId)?.name ?? entry.fileId,
          line: entry.line,
          lineFile: fileId,
          again: entry.first ? null : { file: entry.firstAt.parent, line: entry.firstAt.line },
        }, children.length);
        if (entry.first) walk(entry.fileId, depth + 1, childKey);
      }
    };
    walk(root, level, parentKey);
  }

  /** Files that include `root`, outward; each file is opened once. */
  function addIncluders(root: string, parentKey: string): void {
    const seen = new Map<string, { file: string; line: number }>([[root, { file: root, line: 0 }]]);
    const walk = (fileId: string, depth: number, key: string): void => {
      const links = includersOf(graph, fileId)
        .slice()
        .sort((a, b) => compareFiles(graph.files.get(a.source)!, graph.files.get(b.source)!));
      for (const link of links) {
        const earlier = seen.get(link.source);
        const line = link.lines[0] ?? 0;
        if (!earlier) seen.set(link.source, { file: fileId, line });
        const childKey = add({
          key: `${key}/${link.source}:${line}`,
          level: depth,
          parentKey: key,
          fileId: link.source,
          label: graph.files.get(link.source)?.name ?? link.source,
          line,
          lineFile: link.source,
          again: earlier ?? null,
        }, earlier ? 0 : includersOf(graph, link.source).length);
        if (!earlier) walk(link.source, depth + 1, childKey);
      }
    };
    walk(root, 1, parentKey);
  }

  function build(root: string, passes: readonly ShaderPass[], passIndex: number): void {
    last = { root, passes, passIndex };
    const key = `${side}\u0000${root}\u0000${passes.length}\u0000${passIndex}`;
    if (key === treeKey) return;
    treeKey = key;
    rows = [];
    open.clear();
    const name = graph.files.get(root)?.name ?? root;
    const rootKey = add({ key: "root", level: 0, parentKey: null, fileId: root, label: name, line: 0, lineFile: null, again: null }, 1);
    if (side === "up") {
      addIncluders(root, rootKey);
    } else if (passes.length > 1 && passIndex < 0) {
      // Each Pass on its own: its includes, then what they bring in.
      passes.forEach((pass, i) => {
        const passKey = add({ key: `pass:${i}`, level: 1, parentKey: rootKey, fileId: null, label: pass.label, line: 0, lineFile: null, again: null }, pass.lines.length);
        addIncludes(root, new Set(pass.lines), 2, passKey);
      });
    } else {
      addIncludes(root, passIndex >= 0 ? new Set(passes[passIndex]!.lines) : undefined, 1, rootKey);
    }
    // The root row has children only when something was added under it.
    rows[0]!.hasChildren = rows.length > 1;
    if (!rows[0]!.hasChildren) open.delete(rootKey);
    treeEl.setAttribute("aria-label", labels.aria(name));
    activeKey = null;
    draw();
  }

  return {
    show: build,
    mark(fileId) {
      if (fileId === marked) return;
      marked = fileId;
      for (const el of treeEl.querySelectorAll<HTMLElement>("[data-key]")) {
        const row = rows.find((candidate) => candidate.key === el.dataset.key);
        const on = !!row && row.fileId !== null && row.fileId === fileId;
        el.classList.toggle("is-marked", on);
        el.setAttribute("aria-selected", String(on && !row!.again));
      }
      treeEl.querySelector<HTMLElement>(".is-marked:not(.is-again)")?.scrollIntoView({ block: "nearest" });
    },
  };
}
