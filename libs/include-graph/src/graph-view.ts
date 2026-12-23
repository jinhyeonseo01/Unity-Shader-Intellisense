// The include graph: a toolbar, the graph of the focus file, and a status line.
// Two views: the neighbourhood (columns around the focus, `neighbor-layout.ts`) and the whole
// structure on one side (dagre layers, `structure-layout.ts`, loaded on first use). Rows look
// like the IDE's file tree, curves are includes.
// Pointer: drag to pan, wheel or two-finger pinch to zoom, click to select, double-click to center a file,
// right-click for its menu. Keyboard on the canvas: arrows move the selection, Enter
// centers it, Space opens or closes its next column (or folder), Alt+←/→ go through the
// history, Escape clears the paths, then the selection.
// The page around it (`GraphHost`) gives the texts, the look of a row, the menu and what
// opening a file means, and keeps the state it is told.

import { ArrowDown, ArrowRight, ChevronLeft, ChevronRight, LocateFixed, Maximize, Minus, Plus, createElement, type IconNode } from "lucide";
import {
  FOLDER_GROUP_LIMIT,
  MAX_NEIGHBOR_DEPTH,
  buildIncludeGraph,
  expandingLinks,
  includeTree,
  includersOf,
  includesOf,
  linkKey,
  neighborhood,
  pathsBetween,
  shaderPasses,
  type IncludeFile,
  type IncludeGraph,
  type IncludeLink,
  type ShaderPass,
  type ShaderStructureRow,
  type Subgraph,
} from "./include-graph-model";
import { ROW_HEIGHT, layoutNeighborhood, type GraphLayout, type LayoutRow } from "./neighbor-layout";
import { clampNeighborDepth, type ReferenceGraphSettings } from "./graph-settings";
import { createStructureClient, type StructureClient } from "./structure-client";
import type { GraphTextKey, GraphViewState, Viewport } from "./graph-state";
import type { ReferenceGraphManifest } from "./types";

export type GraphMenuAction = "focus" | "path" | "open" | "copy";
export type GraphMenuItem = { id: GraphMenuAction; label: string; enabled: boolean; group?: string; shortcut?: string };

export type GraphHost = {
  text: (key: GraphTextKey, params?: Record<string, string | number>) => string;
  /** The content of a row: an icon, the name and, when there is one, a number as its last child. */
  rowContent: (name: string, kind: "file" | "folder-open" | "folder-closed", count: string) => HTMLElement;
  showMenu: (point: { x: number; y: number }, items: GraphMenuItem[], run: (action: GraphMenuAction) => void) => void;
  /** How the menu calls opening the file. */
  openLabel: (file: IncludeFile) => string;
  open: (file: IncludeFile) => void;
  /** SubShader/Pass rows of a `.shader`; null when its passes are not told apart here. */
  loadShaderStructure: (fileId: string) => Promise<ShaderStructureRow[] | null>;
  /** The toolbar path was pressed: pick another file. */
  findFile?: () => void;
  /** Loads the layout worker; without one the page lays the structure out itself. */
  createWorker?: () => Worker;
  /** The focus, the settings or the pass changed. */
  changed: (state: GraphViewState) => void;
  /** The place in the graph or the selected file changed, also after `changed`. */
  moved?: (state: GraphViewState) => void;
  /** The files around the focus were drawn. */
  drawn?: (graph: IncludeGraph, focus: string, passes: readonly ShaderPass[], passIndex: number) => void;
  /** Another file is selected, or none. */
  selected?: (fileId: string | null) => void;
};

export type GraphView = {
  readonly graph: IncludeGraph;
  state: () => GraphViewState;
  /** Draw another graph around `focus`, which it has. */
  setGraph: (manifest: ReferenceGraphManifest, focus: string) => void;
  /** Center the graph on a file. `keep`: without moving what is in view. */
  setFocus: (fileId: string, keep?: boolean) => void;
  /** Select a file that is drawn. */
  select: (fileId: string) => void;
  showPaths: (fileId: string) => void;
  dispose: () => void;
};

type Recenter = "auto" | "keep" | "focus";

const SVG_NS = "http://www.w3.org/2000/svg";
const MIN_SCALE = 0.1;
const MAX_SCALE = 2;
const FIT_MIN_SCALE = 0.7;
const FIT_PADDING = 48;
const LABEL_FONT_PX = 13;

function icon(node: IconNode): SVGElement {
  return createElement(node, { class: "shader-refgraph-icon", "aria-hidden": "true", focusable: "false" });
}

function button(className: string, label: string, content: Node | string): HTMLButtonElement {
  const el = document.createElement("button");
  el.type = "button";
  el.className = className;
  el.title = label;
  el.setAttribute("aria-label", label);
  el.append(content);
  return el;
}

/** Buttons of which one is pressed (view, side, direction). */
function segmented<T extends string>(label: string, items: Array<{ value: T; label: string; content?: Node }>): {
  el: HTMLElement;
  buttons: Map<T, HTMLButtonElement>;
  set: (value: T) => void;
} {
  const el = document.createElement("div");
  el.className = "shader-refgraph-segmented";
  el.setAttribute("role", "group");
  el.setAttribute("aria-label", label);
  const buttons = new Map<T, HTMLButtonElement>();
  for (const item of items) {
    const b = button("shader-refgraph-segment", item.label, item.content ?? item.label);
    b.dataset.value = item.value;
    buttons.set(item.value, b);
    el.appendChild(b);
  }
  return {
    el,
    buttons,
    set: (value) => {
      for (const [key, b] of buttons) b.setAttribute("aria-pressed", String(key === value));
    },
  };
}

export function mountGraphView(
  root: HTMLElement,
  /** The structure worker builds its own copy of the graph from it. */
  manifest: ReferenceGraphManifest,
  host: GraphHost,
  initial: GraphViewState,
): GraphView {
  const t = host.text;
  let graph = buildIncludeGraph(manifest);
  const fileName = (fileId: string): string => graph.files.get(fileId)?.name ?? fileId;

  // ---- state ----
  let focus = initial.focus;
  const settings: ReferenceGraphSettings = { ...initial.settings };
  const expandedDown = new Set<string>();
  const expandedUp = new Set<string>();
  const openGroups = new Set<string>();
  const fullGroups = new Set<string>();
  let passes: ShaderPass[] = [];
  let passIndex = -1;
  let pendingPass = initial.pass;
  let selected: string | null = initial.selected;
  let layout: GraphLayout | null = null;
  /** Structure view: the paths between the focus and this file are lit. */
  let pathTarget: string | null = null;
  let pathGraph: Subgraph | null = null;
  let structureClient: StructureClient | null = null;
  let structureInfo: { files: number; links: number; collapsed: boolean } | null = null;
  const viewport: Viewport = { x: 0, y: 0, scale: 1, ...initial.viewport };
  // Where the page had it, unless there is no such place: then the graph is placed when the canvas has a size.
  let placed = initial.viewport !== null;
  const back = [...initial.back];
  const forward = [...initial.forward];

  // ---- DOM ----
  root.replaceChildren();
  const shell = document.createElement("div");
  shell.className = "shader-refgraph-shell";

  const toolbar = document.createElement("div");
  toolbar.className = "shader-refgraph-toolbar";
  toolbar.setAttribute("role", "toolbar");
  toolbar.setAttribute("aria-label", t("toolbar.aria"));
  const backButton = button("shader-refgraph-tool", t("history.back"), icon(ChevronLeft));
  const forwardButton = button("shader-refgraph-tool", t("history.forward"), icon(ChevronRight));
  const crumbs = document.createElement("button");
  crumbs.type = "button";
  crumbs.className = "shader-refgraph-crumbs";
  crumbs.disabled = !host.findFile;
  const spacer = document.createElement("div");
  spacer.className = "shader-refgraph-toolbar-spacer";
  const viewSwitch = segmented(t("view.label"), [
    { value: "neighbors", label: t("view.neighbors") },
    { value: "structure", label: t("view.structure") },
  ]);
  const passSelect = document.createElement("select");
  passSelect.className = "shader-refgraph-select";
  passSelect.setAttribute("aria-label", t("pass.label"));
  passSelect.hidden = true;

  const stepper = (side: "up" | "down"): { el: HTMLElement; value: HTMLElement; less: HTMLButtonElement; more: HTMLButtonElement } => {
    const label = t(side === "up" ? "depth.up" : "depth.down");
    const el = document.createElement("div");
    el.className = `shader-refgraph-stepper shader-refgraph-stepper--${side}`;
    el.setAttribute("role", "group");
    el.setAttribute("aria-label", label);
    const caption = document.createElement("span");
    caption.className = "shader-refgraph-stepper-label";
    caption.textContent = side === "up" ? `← ${label}` : `${label} →`;
    const less = button("shader-refgraph-tool shader-refgraph-tool--small", t("depth.less", { side: label }), icon(Minus));
    const value = document.createElement("span");
    value.className = "shader-refgraph-stepper-value";
    const more = button("shader-refgraph-tool shader-refgraph-tool--small", t("depth.more", { side: label }), icon(Plus));
    el.append(caption, less, value, more);
    return { el, value, less, more };
  };
  const upStepper = stepper("up");
  const downStepper = stepper("down");
  const sideSwitch = segmented(t("view.structure"), [
    { value: "up", label: t("depth.up") },
    { value: "down", label: t("depth.down") },
  ]);
  const directionSwitch = segmented(t("direction.label"), [
    { value: "LR", label: t("direction.lr"), content: icon(ArrowRight) },
    { value: "TB", label: t("direction.tb"), content: icon(ArrowDown) },
  ]);

  const toggle = (label: string, title: string): HTMLButtonElement => {
    const el = button("shader-refgraph-chip", title, label);
    el.setAttribute("aria-label", label);
    return el;
  };
  const redundantToggle = toggle(t("toggle.redundant"), t("toggle.redundant.title"));
  const groupsToggle = toggle(t("toggle.groups"), t("toggle.groups.title", { limit: FOLDER_GROUP_LIMIT }));

  const zoomOut = button("shader-refgraph-tool", t("zoom.out"), icon(Minus));
  const zoomValue = button("shader-refgraph-tool shader-refgraph-zoom-value", t("zoom.reset"), "100%");
  const zoomIn = button("shader-refgraph-tool", t("zoom.in"), icon(Plus));
  const zoomFit = button("shader-refgraph-tool", t("zoom.fit"), icon(Maximize));
  const zoomFocus = button("shader-refgraph-tool", t("zoom.focus"), icon(LocateFixed));
  const zoomGroup = document.createElement("div");
  zoomGroup.className = "shader-refgraph-tool-group";
  zoomGroup.append(zoomOut, zoomValue, zoomIn, zoomFit, zoomFocus);

  toolbar.append(
    backButton, forwardButton, crumbs, spacer, viewSwitch.el, passSelect,
    upStepper.el, downStepper.el, sideSwitch.el, directionSwitch.el, redundantToggle, groupsToggle, zoomGroup,
  );

  const canvas = document.createElement("div");
  canvas.className = "shader-refgraph-canvas";
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "application");
  const world = document.createElement("div");
  world.className = "shader-refgraph-world";
  const boxesLayer = document.createElement("div");
  boxesLayer.className = "shader-refgraph-boxes";
  const edgesSvg = document.createElementNS(SVG_NS, "svg");
  edgesSvg.setAttribute("class", "shader-refgraph-edges");
  edgesSvg.setAttribute("aria-hidden", "true");
  const markerId = `shader-refgraph-arrow-${Math.random().toString(36).slice(2, 8)}`;
  edgesSvg.innerHTML = `<defs>
    <marker id="${markerId}" viewBox="0 0 8 8" refX="7.5" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M0,0.6 L8,4 L0,7.4 z" fill="context-stroke"/>
    </marker></defs><g data-edges></g>`;
  const edgesGroup = edgesSvg.querySelector<SVGGElement>("[data-edges]")!;
  const nodesLayer = document.createElement("div");
  nodesLayer.className = "shader-refgraph-nodes";
  world.append(boxesLayer, edgesSvg, nodesLayer);
  canvas.append(world);

  const status = document.createElement("div");
  status.className = "shader-refgraph-status";
  status.setAttribute("aria-live", "polite");
  const statusText = document.createElement("span");
  statusText.className = "shader-refgraph-status-text";
  const clearPathButton = button("shader-refgraph-chip shader-refgraph-status-action", t("path.clear"), t("path.clear"));
  clearPathButton.hidden = true;
  status.append(statusText, clearPathButton);

  shell.append(toolbar, canvas, status);
  root.append(shell);

  const measureContext = document.createElement("canvas").getContext("2d");
  const fontFamily = getComputedStyle(root).fontFamily || "sans-serif";
  const measure = (text: string): number => {
    if (!measureContext) return text.length * 7.4;
    measureContext.font = `${LABEL_FONT_PX}px ${fontFamily}`;
    return measureContext.measureText(text).width;
  };

  // ---- state outside ----
  function state(): GraphViewState {
    return {
      focus,
      settings: { ...settings },
      // While the Pass list loads, the wanted one stays.
      pass: passIndex >= 0 ? passes[passIndex]!.name : pendingPass,
      back: [...back],
      forward: [...forward],
      selected,
      viewport: placed ? { ...viewport } : null,
    };
  }

  function syncOutward(): void {
    host.changed(state());
  }

  // ---- viewport ----
  function applyViewport(): void {
    world.style.transform = `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.scale})`;
    zoomValue.textContent = `${Math.round(viewport.scale * 100)}%`;
    canvas.classList.toggle("is-far", viewport.scale < 0.45);
    host.moved?.(state());
  }

  function zoomAt(scale: number, cx: number, cy: number): void {
    const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
    const wx = (cx - viewport.x) / viewport.scale;
    const wy = (cy - viewport.y) / viewport.scale;
    viewport.scale = next;
    viewport.x = cx - wx * next;
    viewport.y = cy - wy * next;
    applyViewport();
  }

  function zoomCenter(scale: number): void {
    const rect = canvas.getBoundingClientRect();
    zoomAt(scale, rect.width / 2, rect.height / 2);
  }

  function centerOn(worldX: number, worldY: number, scale = viewport.scale): void {
    const rect = canvas.getBoundingClientRect();
    viewport.scale = scale;
    viewport.x = rect.width / 2 - worldX * scale;
    viewport.y = rect.height / 2 - worldY * scale;
    applyViewport();
  }

  function fitScale(): number {
    if (!layout) return 1;
    const rect = canvas.getBoundingClientRect();
    const { minX, minY, maxX, maxY } = layout.bounds;
    const width = maxX - minX + FIT_PADDING * 2;
    const height = maxY - minY + FIT_PADDING * 2 + 24;
    return Math.min(MAX_SCALE, 1, rect.width / width, rect.height / height);
  }

  function fit(): void {
    if (!layout) return;
    const { minX, minY, maxX, maxY } = layout.bounds;
    centerOn((minX + maxX) / 2, (minY + maxY) / 2 - 12, Math.max(MIN_SCALE, fitScale()));
  }

  function centerFocus(scale = viewport.scale): void {
    const key = layout?.rowOfFile.get(focus);
    const row = key ? layout?.rowByKey.get(key) : null;
    if (row) centerOn(row.x + row.width / 2, row.y + ROW_HEIGHT / 2, scale);
  }

  /** The focus at the edge the structure grows from (left or top, or the far side when it grows back), the rest following. */
  function anchorFocus(scale: number): void {
    const key = layout?.rowOfFile.get(focus);
    const row = key ? layout?.rowByKey.get(key) : null;
    if (!layout || !row) return;
    const rect = canvas.getBoundingClientRect();
    const { minX, minY, maxX, maxY } = layout.bounds;
    centerOn(row.x + row.width / 2, row.y + ROW_HEIGHT / 2, scale);
    if (settings.direction === "LR") {
      viewport.x = row.x + row.width / 2 <= (minX + maxX) / 2
        ? FIT_PADDING - row.x * scale
        : rect.width - FIT_PADDING - (row.x + row.width) * scale;
    } else {
      viewport.y = row.y + ROW_HEIGHT / 2 <= (minY + maxY) / 2
        ? FIT_PADDING + 24 - row.y * scale
        : rect.height - FIT_PADDING - (row.y + ROW_HEIGHT) * scale;
    }
    applyViewport();
  }

  // ---- rendering ----
  const rowElements = new Map<string, HTMLElement>();

  function focusLines(): ReadonlySet<number> | undefined {
    return passIndex >= 0 ? new Set(passes[passIndex]!.lines) : undefined;
  }

  // The structure view's layout comes from a worker: a newer request drops older answers.
  let structureRequest = 0;

  function render(recenter: Recenter): void {
    if (settings.view === "structure") {
      const request = ++structureRequest;
      structureClient ??= createStructureClient(manifest, graph, measure, host.createWorker);
      canvas.classList.add("is-busy");
      statusText.textContent = t("loading");
      void structureClient.layout(focus, {
        side: settings.structureSide,
        direction: settings.direction,
        groupFolders: settings.structureGroupFolders,
        focusLines: settings.structureSide === "down" ? focusLines() : undefined,
        openFolders: new Set([...openGroups].filter((key) => key.startsWith("s|")).map((key) => key.slice(2))),
      }).then((result) => {
        if (request !== structureRequest || settings.view !== "structure") return;
        canvas.classList.remove("is-busy");
        layout = result;
        structureInfo = { files: result.subgraph.nodes.size, links: result.subgraph.links.length, collapsed: result.collapsed };
        pathGraph = pathTarget ? pathsFor(pathTarget) : null;
        draw(recenter, null, new Map(), new Map());
      });
      return;
    }
    structureRequest += 1;
    canvas.classList.remove("is-busy");
    const view = neighborhood(graph, focus, {
      down: settings.down,
      up: settings.up,
      expandedDown,
      expandedUp,
      focusLines: focusLines(),
    });
    layout = layoutNeighborhood(graph, view, {
      groupFolders: settings.groupFolders,
      showRedundant: settings.showRedundant,
      openGroups,
      fullGroups,
      measure,
    });
    structureInfo = null;
    pathGraph = null;
    draw(recenter, view.columns, view.hiddenDown, view.hiddenUp);
  }

  // How the preprocessor expands the focus (include guards assumed): the links whose
  // include line brings their file in, and where each file comes in first.
  function expansionOf(): { expanding: Set<string>; firstAt: Map<string, { parent: string; line: number }> } {
    const tree = includeTree(graph, focus, focusLines());
    const firstAt = new Map<string, { parent: string; line: number }>();
    for (const entries of tree.children.values()) {
      for (const entry of entries) if (!firstAt.has(entry.fileId)) firstAt.set(entry.fileId, entry.firstAt);
    }
    return { expanding: expandingLinks(tree), firstAt };
  }
  let expansion: ReturnType<typeof expansionOf> = { expanding: new Set(), firstAt: new Map() };

  function draw(recenter: Recenter, columns: Map<string, number> | null, hiddenDown: Map<string, number>, hiddenUp: Map<string, number>): void {
    if (!layout) return;
    if (selected && !layout.rowByKey.has(selected)) selected = null;
    host.drawn?.(graph, focus, passes, passIndex);
    expansion = expansionOf();
    // The include order only reads from the focus outwards: the includes side.
    const includesSide = (fromKey: string): boolean => settings.view === "structure"
      ? settings.structureSide === "down"
      : (layout!.rowByKey.get(fromKey)?.column ?? -1) >= 0;

    // Folder boxes (structure view).
    boxesLayer.replaceChildren(...layout.boxes.map((box) => {
      const el = document.createElement("div");
      el.className = "shader-refgraph-box";
      el.style.width = `${box.width}px`;
      el.style.height = `${box.height}px`;
      el.style.transform = `translate(${box.x}px, ${box.y}px)`;
      const label = document.createElement("span");
      label.className = "shader-refgraph-box-label";
      label.textContent = box.label;
      el.appendChild(label);
      return el;
    }));

    // Edges: redundant ones first, under the rest. An include line that only meets a file
    // already brought in (empty under its guard) is faint, with where the file came in.
    edgesGroup.replaceChildren();
    for (const edge of [...layout.edges].sort((a, b) => Number(b.redundant) - Number(a.redundant))) {
      const path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", edge.path);
      path.setAttribute("marker-end", `url(#${markerId})`);
      path.setAttribute("class", "shader-refgraph-edge");
      path.classList.toggle("is-redundant", edge.redundant);
      path.dataset.from = edge.from;
      path.dataset.to = edge.to;
      path.dataset.links = edge.links.join("\u0001");
      if (edge.redundant) path.dataset.redundant = "1";
      const links = edge.links.map(linkOf);
      const inactive = links.every((link) => link?.inactive) ? links[0]!.inactive : null;
      if (inactive) {
        path.classList.add("is-inactive");
        path.appendChild(edgeTitle(inactive));
      } else if (includesSide(edge.from) && !edge.links.some((key) => expansion.expanding.has(key))) {
        path.classList.add("is-empty");
        const target = edge.links[0]!.split("\u0000")[1]!;
        const at = expansion.firstAt.get(target);
        if (at) path.appendChild(edgeTitle(t("tree.again", { file: fileName(at.parent), line: at.line })));
      }
      edgesGroup.appendChild(path);
      // The include line at the end of a structure-view redundant link from the focus,
      // as the neighbourhood view numbers its first column.
      if (settings.view === "structure" && edge.redundant && edge.from === focus && edge.line) {
        const to = layout.rowByKey.get(edge.to)!;
        const label = document.createElementNS(SVG_NS, "text");
        label.setAttribute("class", "shader-refgraph-edge-line");
        if (settings.direction === "LR") {
          label.setAttribute("x", String(to.x - 10));
          label.setAttribute("y", String(to.y + ROW_HEIGHT / 2 - 5));
          label.setAttribute("text-anchor", "end");
        } else {
          label.setAttribute("x", String(to.x + to.width / 2 + 6));
          label.setAttribute("y", String(to.y - 6));
        }
        label.textContent = `:${edge.line}`;
        label.dataset.from = edge.from;
        label.dataset.redundant = "1";
        edgesGroup.appendChild(label);
      }
    }

    // Rows, kept by key so a file that stays slides to its new place.
    const seen = new Set<string>();
    for (const row of layout.rows) {
      seen.add(row.key);
      let el = rowElements.get(row.key);
      const entering = !el;
      if (!el) {
        el = document.createElement("div");
        el.dataset.key = row.key;
        rowElements.set(row.key, el);
        nodesLayer.appendChild(el);
      }
      const fileId = row.kind === "file" ? row.fileId : "";
      fillRow(el, row, hiddenDown.get(fileId) ?? 0, hiddenUp.get(fileId) ?? 0);
      el.style.width = `${row.width}px`;
      el.style.transform = `translate(${row.x}px, ${row.y}px)`;
      if (entering) {
        el.classList.add("is-entering");
        requestAnimationFrame(() => el!.classList.remove("is-entering"));
      }
    }
    for (const [key, el] of rowElements) {
      if (seen.has(key)) continue;
      el.remove();
      rowElements.delete(key);
    }
    renderCaptions(columns);
    applyPaths();
    applySelection();
    syncToolbar();
    applyRedundant();

    if (recenter === "focus") centerFocus();
    else if (recenter === "auto") {
      // The whole graph when it stays readable; otherwise the focus at 100%: centred in the
      // neighbourhood, at the start of the structure with its first layers in view.
      if (fitScale() >= FIT_MIN_SCALE) fit();
      else if (settings.view === "structure") anchorFocus(1);
      else centerFocus(1);
    }
  }

  function linkOf(key: string): IncludeLink | undefined {
    const [source, target] = key.split("\u0000") as [string, string];
    return includesOf(graph, source).find((link) => link.target === target);
  }

  function edgeTitle(text: string): SVGElement {
    const title = document.createElementNS(SVG_NS, "title");
    title.textContent = text;
    return title;
  }

  function fillRow(el: HTMLElement, row: LayoutRow, hiddenDown: number, hiddenUp: number): void {
    el.className = "shader-refgraph-node";
    el.replaceChildren();
    if (row.kind === "file") {
      const file = graph.files.get(row.fileId)!;
      el.classList.add(`is-${file.kind}`, `is-package-${packageOf(row.fileId)}`);
      el.classList.toggle("is-focus", row.fileId === focus);
      el.classList.toggle("is-workspace", file.workspace);
      el.classList.toggle("is-in-group", row.inGroup);
      el.classList.toggle("is-missing", file.missing !== null);
      el.classList.toggle("is-inactive", row.fileId !== focus && isInactive(row));
      el.title = [file.displayPath, file.missing].filter(Boolean).join("\n");
      el.append(host.rowContent(file.name, "file", row.line ? `:${row.line}` : ""));
      // Column +1 numbers the focus's include lines; one that meets a file already in is empty.
      el.classList.toggle("is-empty-include", settings.view === "neighbors" && row.column === 1 && !!row.line
        && !expansion.expanding.has(linkKey(focus, row.fileId)));
      if (settings.view !== "neighbors") return;
      const opened = row.column > 0 && expandedDown.has(row.fileId);
      const openedUp = row.column < 0 && expandedUp.has(row.fileId);
      if (row.column >= 0 && (hiddenDown > 0 || opened)) {
        el.append(badge("down", row.fileId, opened ? null : hiddenDown));
      }
      if (row.column <= 0 && (hiddenUp > 0 || openedUp)) {
        el.append(badge("up", row.fileId, openedUp ? null : hiddenUp));
      }
      return;
    }
    if (row.kind === "folder") {
      el.classList.add("is-folder");
      el.classList.toggle("is-open", row.open);
      el.title = t("folder.aria", { folder: row.folder, count: row.fileIds.length });
      el.append(host.rowContent(row.folder, row.open ? "folder-open" : "folder-closed", String(row.fileIds.length)));
      return;
    }
    el.classList.add("is-more");
    el.textContent = t("more", { count: row.count });
  }

  /** Whether nothing the pass compiles includes the file. */
  function isInactive({ fileId }: { fileId: string }): boolean {
    const links = includersOf(graph, fileId);
    return links.length > 0 && links.every((link) => link.inactive !== null);
  }

  function packageOf(fileId: string): string {
    if (graph.files.get(fileId)?.workspace) return "workspace";
    return (/^<([A-Z_]+)>/.exec(fileId)?.[1] ?? "other").toLowerCase().replace(/_/g, "-");
  }

  function badge(side: "down" | "up", fileId: string, count: number | null): HTMLButtonElement {
    const label = count === null
      ? t("badge.collapse", { file: fileName(fileId) })
      : t(side === "down" ? "badge.down" : "badge.up", { file: fileName(fileId), count });
    const el = button(`shader-refgraph-badge shader-refgraph-badge--${side}`, label, count === null ? "−" : `+${count}`);
    el.tabIndex = -1;
    el.dataset.badge = side;
    el.dataset.fileId = fileId;
    return el;
  }

  const captionEls: HTMLElement[] = [];
  function renderCaptions(columns: Map<string, number> | null): void {
    for (const el of captionEls) el.remove();
    captionEls.length = 0;
    if (!layout || !columns) return;
    for (const column of [1, -1]) {
      const top = layout.rows.find((row) => row.column === column);
      if (!top) continue;
      const count = column > 0
        ? (passIndex >= 0 ? [...columns.values()].filter((c) => c === 1).length : includesOf(graph, focus).length)
        : includersOf(graph, focus).length;
      const el = document.createElement("div");
      el.className = "shader-refgraph-caption";
      el.textContent = t(column > 0 ? "column.includes" : "column.includers", { count });
      el.style.width = `${top.width}px`;
      el.style.transform = `translate(${top.x}px, ${top.y - 22}px)`;
      nodesLayer.appendChild(el);
      captionEls.push(el);
    }
  }

  // ---- paths (structure view) ----
  function pathsFor(target: string): Subgraph | null {
    const found = settings.structureSide === "down"
      ? pathsBetween(graph, focus, target, false)
      : pathsBetween(graph, target, focus, false);
    return found.nodes.size > 0 ? found : null;
  }

  // The path the preprocessor actually takes to the target: from the target up the
  // files that first brought each one in, to the focus (includes side only).
  function firstPathLinks(target: string): Set<string> {
    const links = new Set<string>();
    if (settings.structureSide !== "down") return links;
    for (let fileId = target, guard = 0; fileId !== focus && guard < graph.files.size; guard += 1) {
      const at = expansion.firstAt.get(fileId);
      if (!at) break;
      links.add(linkKey(at.parent, fileId));
      fileId = at.parent;
    }
    return links;
  }

  // Structure view: redundant links are drawn when the toggle is on, and always for the
  // focus and the selected file (their own include lines).
  function applyRedundant(): void {
    const structure = settings.view === "structure";
    for (const el of edgesGroup.querySelectorAll<SVGElement>("[data-redundant]")) {
      const from = el.dataset.from;
      const on = !structure || settings.structureRedundant || from === focus || (!!selected && from === selected);
      el.classList.toggle("is-off", !on);
    }
  }

  function applyPaths(): void {
    const on = !!pathGraph && !!layout;
    canvas.classList.toggle("has-paths", on);
    const rows = new Set<string>();
    if (on) for (const fileId of pathGraph!.nodes) rows.add(layout!.rowOfFile.get(fileId) ?? "");
    for (const [key, el] of rowElements) el.classList.toggle("is-path", rows.has(key));
    const pairs = new Set(on ? pathGraph!.links.map((link) => `${layout!.rowOfFile.get(link.source)}\u0000${layout!.rowOfFile.get(link.target)}`) : []);
    const first = on && pathTarget ? firstPathLinks(pathTarget) : new Set<string>();
    for (const path of edgesGroup.querySelectorAll<SVGPathElement>("path")) {
      path.classList.toggle("is-path", pairs.has(`${path.dataset.from}\u0000${path.dataset.to}`));
      path.classList.toggle("is-first-path", on && (path.dataset.links ?? "").split("\u0001").some((key) => first.has(key)));
    }
    clearPathButton.hidden = !on;
  }

  function showPaths(fileId: string): void {
    if (fileId === focus || !graph.files.has(fileId)) return;
    pathTarget = fileId;
    settings.view = "structure";
    settings.structureSide = pathsBetween(graph, focus, fileId, false).nodes.size > 0 ? "down" : "up";
    render("keep");
    syncOutward();
  }

  function clearPaths(): void {
    if (!pathTarget) return;
    pathTarget = null;
    pathGraph = null;
    applyPaths();
    syncStatus();
  }

  // Selection: the row, its edges and the rows they reach stay bright, the rest dims.
  function applySelection(): void {
    const linked = new Set<string>();
    if (selected) {
      linked.add(selected);
      for (const path of edgesGroup.querySelectorAll<SVGPathElement>("path")) {
        const on = path.dataset.from === selected || path.dataset.to === selected;
        path.classList.toggle("is-active", on);
        if (on) {
          linked.add(path.dataset.from!);
          linked.add(path.dataset.to!);
        }
      }
    } else {
      for (const path of edgesGroup.querySelectorAll("path")) path.classList.remove("is-active");
    }
    canvas.classList.toggle("has-selection", !!selected);
    applyRedundant();
    for (const [key, el] of rowElements) {
      el.classList.toggle("is-selected", key === selected);
      el.classList.toggle("is-linked", linked.has(key));
    }
    const row = selected ? layout?.rowByKey.get(selected) : null;
    if (selected) {
      const id = `shader-refgraph-row-${Math.abs(hashKey(selected))}`;
      rowElements.get(selected)!.id = id;
      canvas.setAttribute("aria-activedescendant", id);
    } else {
      canvas.removeAttribute("aria-activedescendant");
    }
    host.selected?.(row?.kind === "file" ? row.fileId : null);
    host.moved?.(state());
    syncStatus();
  }

  function select(key: string | null): void {
    selected = key;
    applySelection();
  }

  function syncToolbar(): void {
    backButton.disabled = back.length === 0;
    forwardButton.disabled = forward.length === 0;
    const file = graph.files.get(focus)!;
    const parts = (file.workspace ? file.displayPath : file.fileId).split("/");
    crumbs.replaceChildren(...parts.map((part, i) => {
      const span = document.createElement("span");
      span.className = i === parts.length - 1 ? "shader-refgraph-crumb is-current" : "shader-refgraph-crumb";
      span.textContent = part;
      return span;
    }));
    crumbs.title = `${file.displayPath}
${t("crumbs.find")}`;
    crumbs.setAttribute("aria-label", `${file.displayPath}. ${t("crumbs.find")}`);
    const structure = settings.view === "structure";
    viewSwitch.set(settings.view);
    upStepper.el.hidden = structure;
    downStepper.el.hidden = structure;
    sideSwitch.el.hidden = !structure;
    directionSwitch.el.hidden = !structure;
    sideSwitch.set(settings.structureSide);
    directionSwitch.set(settings.direction);
    upStepper.value.textContent = String(settings.up);
    downStepper.value.textContent = String(settings.down);
    upStepper.less.disabled = settings.up <= 0;
    upStepper.more.disabled = settings.up >= MAX_NEIGHBOR_DEPTH;
    downStepper.less.disabled = settings.down <= 0;
    downStepper.more.disabled = settings.down >= MAX_NEIGHBOR_DEPTH;
    // A Pass narrows the includes side only.
    passSelect.disabled = structure && settings.structureSide === "up";
    redundantToggle.setAttribute("aria-pressed", String(structure ? settings.structureRedundant : settings.showRedundant));
    groupsToggle.setAttribute("aria-pressed", String(structure ? settings.structureGroupFolders : settings.groupFolders));
    canvas.dataset.view = settings.view;
    canvas.setAttribute("aria-label", t("canvas.aria", { file: file.name }));
  }

  function syncStatus(): void {
    let summary: string;
    if (pathGraph && pathTarget) {
      const [from, to] = settings.structureSide === "down" ? [focus, pathTarget] : [pathTarget, focus];
      summary = t("status.path", { from: fileName(from), to: fileName(to), files: pathGraph.nodes.size });
    } else if (structureInfo) {
      summary = t("status.structure", {
        file: fileName(focus),
        side: t(settings.structureSide === "down" ? "depth.down" : "depth.up"),
        files: structureInfo.files,
        links: structureInfo.links,
      });
      if (structureInfo.collapsed) summary = `${summary} · ${t("status.collapsed")}`;
    } else {
      const includes = includesOf(graph, focus);
      summary = t("status.summary", {
        file: fileName(focus),
        includes: includes.length,
        needed: includes.filter((link) => !link.redundant).length,
        includers: includersOf(graph, focus).length,
        visible: layout ? layout.rowOfFile.size : 0,
      });
    }
    const row = selected ? layout?.rowByKey.get(selected) : null;
    statusText.textContent = row?.kind === "file"
      ? `${summary} · ${t("status.selected", { path: graph.files.get(row.fileId)!.displayPath })}`
      : summary;
  }

  // ---- passes of a `.shader` focus ----
  let passRequest = 0;
  function loadPasses(): void {
    passes = [];
    passIndex = -1;
    passSelect.hidden = true;
    const file = graph.files.get(focus);
    if (!file || file.kind !== "shader") return;
    const request = ++passRequest;
    void host.loadShaderStructure(focus).then((rows) => {
      if (request !== passRequest || !rows) return;
      const lines = includesOf(graph, focus).flatMap((link) => link.lines);
      passes = shaderPasses(rows, lines).filter((pass) => pass.lines.length > 0);
      if (passes.length < 2) {
        passes = [];
        return;
      }
      passSelect.replaceChildren(
        new Option(t("pass.all"), "-1"),
        ...passes.map((pass, i) => new Option(pass.label, String(i))),
      );
      const wanted = pendingPass ? passes.findIndex((pass) => pass.name === pendingPass) : -1;
      pendingPass = null;
      passIndex = wanted;
      passSelect.value = String(wanted);
      passSelect.hidden = false;
      if (wanted >= 0) render("keep");
      else host.drawn?.(graph, focus, passes, passIndex);
    });
  }

  // ---- actions ----
  function setFocus(fileId: string, history: "push" | "none", recenter: Recenter): void {
    if (!graph.files.has(fileId)) return;
    if (fileId === focus) {
      render(recenter);
      return;
    }
    // Another graph can lack the file that was centered.
    if (history === "push" && graph.files.has(focus)) {
      back.push(focus);
      forward.length = 0;
    }
    focus = fileId;
    expandedDown.clear();
    expandedUp.clear();
    openGroups.clear();
    fullGroups.clear();
    pathTarget = null;
    selected = fileId;
    loadPasses();
    render(settings.view === "structure" ? "auto" : recenter);
    syncOutward();
  }

  function goHistory(direction: "back" | "forward"): void {
    const from = direction === "back" ? back : forward;
    const to = direction === "back" ? forward : back;
    const fileId = from.pop();
    if (!fileId) return;
    to.push(focus);
    setFocus(fileId, "none", "keep");
  }

  function toggleExpand(side: "down" | "up", fileId: string): void {
    const set = side === "down" ? expandedDown : expandedUp;
    if (set.has(fileId)) set.delete(fileId);
    else set.add(fileId);
    render("keep");
  }

  function activateRow(key: string): void {
    const row = layout?.rowByKey.get(key);
    if (!row) return;
    if (row.kind === "file") setFocus(row.fileId, "push", "keep");
    else if (row.kind === "folder") {
      if (openGroups.has(row.groupKey)) openGroups.delete(row.groupKey);
      else openGroups.add(row.groupKey);
      render("keep");
    } else {
      fullGroups.add(row.groupKey);
      render("keep");
    }
  }

  function changeSettings(change: Partial<ReferenceGraphSettings>, recenter: Recenter = "keep"): void {
    Object.assign(settings, change);
    settings.down = clampNeighborDepth(settings.down);
    settings.up = clampNeighborDepth(settings.up);
    render(recenter);
    syncOutward();
  }

  function showRowMenu(fileId: string, point: { x: number; y: number }): void {
    const file = graph.files.get(fileId)!;
    host.showMenu(point, [
      { id: "focus", label: t("menu.focus"), enabled: fileId !== focus, shortcut: "Enter" },
      { id: "path", label: t("menu.path"), enabled: fileId !== focus },
      { id: "open", label: host.openLabel(file), enabled: file.missing === null, group: "open" },
      { id: "copy", label: t("menu.copyPath"), enabled: true, group: "copy" },
    ], (action) => {
      if (action === "focus") setFocus(fileId, "push", "keep");
      else if (action === "path") showPaths(fileId);
      else if (action === "open") host.open(file);
      else void navigator.clipboard?.writeText(file.workspace ? file.displayPath : fileId);
    });
  }

  // ---- keyboard: move to the nearest row in a direction, rows linked to this one first ----
  function moveSelection(direction: "left" | "right" | "up" | "down"): void {
    if (!layout) return;
    const current = layout.rowByKey.get(selected ?? "") ?? layout.rowByKey.get(layout.rowOfFile.get(focus) ?? "");
    if (!current) return;
    if (!selected) {
      select(current.key);
      return;
    }
    const cx = current.x + current.width / 2;
    const cy = current.y + ROW_HEIGHT / 2;
    const ahead = layout.rows.filter((row) => {
      if (row === current) return false;
      const dx = row.x + row.width / 2 - cx;
      const dy = row.y + ROW_HEIGHT / 2 - cy;
      if (direction === "right") return dx > 1 && Math.abs(dy) <= Math.abs(dx) * 4;
      if (direction === "left") return dx < -1 && Math.abs(dy) <= Math.abs(dx) * 4;
      if (direction === "down") return dy > 1 && Math.abs(dx) <= Math.max(Math.abs(dy), row.width / 2 + current.width / 2);
      return dy < -1 && Math.abs(dx) <= Math.max(Math.abs(dy), row.width / 2 + current.width / 2);
    });
    if (ahead.length === 0) return;
    const horizontal = direction === "left" || direction === "right";
    const linked = new Set(layout.edges.filter((edge) => edge.from === current.key || edge.to === current.key).flatMap((edge) => [edge.from, edge.to]));
    const pool = horizontal && ahead.some((row) => linked.has(row.key)) ? ahead.filter((row) => linked.has(row.key)) : ahead;
    const cost = (row: LayoutRow): number => {
      const dx = Math.abs(row.x + row.width / 2 - cx);
      const dy = Math.abs(row.y + ROW_HEIGHT / 2 - cy);
      return horizontal ? dx + dy * 2 : dy + dx * 2;
    };
    select(pool.reduce((best, row) => (cost(row) < cost(best) ? row : best)).key);
  }

  function hashKey(key: string): number {
    let hash = 0;
    for (let i = 0; i < key.length; i += 1) hash = (hash * 31 + key.charCodeAt(i)) | 0;
    return hash;
  }

  function keepInView(row: LayoutRow): void {
    const rect = canvas.getBoundingClientRect();
    const left = viewport.x + row.x * viewport.scale;
    const top = viewport.y + row.y * viewport.scale;
    const right = left + row.width * viewport.scale;
    const bottom = top + ROW_HEIGHT * viewport.scale;
    const margin = 24;
    if (left < margin) viewport.x += margin - left;
    else if (right > rect.width - margin) viewport.x -= right - (rect.width - margin);
    if (top < margin) viewport.y += margin - top;
    else if (bottom > rect.height - margin) viewport.y -= bottom - (rect.height - margin);
    applyViewport();
  }

  // ---- events ----
  crumbs.addEventListener("click", () => host.findFile?.());
  backButton.addEventListener("click", () => goHistory("back"));
  forwardButton.addEventListener("click", () => goHistory("forward"));
  for (const [value, b] of viewSwitch.buttons) {
    b.addEventListener("click", () => {
      if (settings.view === value) return;
      if (value === "neighbors") pathTarget = null;
      changeSettings({ view: value }, "auto");
    });
  }
  for (const [value, b] of sideSwitch.buttons) {
    b.addEventListener("click", () => {
      pathTarget = null;
      changeSettings({ structureSide: value }, "auto");
    });
  }
  for (const [value, b] of directionSwitch.buttons) b.addEventListener("click", () => changeSettings({ direction: value }, "auto"));
  upStepper.less.addEventListener("click", () => changeSettings({ up: settings.up - 1 }));
  upStepper.more.addEventListener("click", () => changeSettings({ up: settings.up + 1 }));
  downStepper.less.addEventListener("click", () => changeSettings({ down: settings.down - 1 }));
  downStepper.more.addEventListener("click", () => changeSettings({ down: settings.down + 1 }));
  // The structure layout leaves redundant links out, so its toggle only shows them.
  redundantToggle.addEventListener("click", () => {
    if (settings.view !== "structure") {
      changeSettings({ showRedundant: !settings.showRedundant });
      return;
    }
    settings.structureRedundant = !settings.structureRedundant;
    applyRedundant();
    syncToolbar();
    syncOutward();
  });
  groupsToggle.addEventListener("click", () => changeSettings(settings.view === "structure"
    ? { structureGroupFolders: !settings.structureGroupFolders }
    : { groupFolders: !settings.groupFolders }));
  passSelect.addEventListener("change", () => {
    passIndex = Number(passSelect.value);
    render(settings.view === "structure" ? "auto" : "keep");
    syncOutward();
  });
  clearPathButton.addEventListener("click", clearPaths);
  zoomOut.addEventListener("click", () => zoomCenter(viewport.scale / 1.2));
  zoomIn.addEventListener("click", () => zoomCenter(viewport.scale * 1.2));
  zoomValue.addEventListener("click", () => zoomCenter(1));
  zoomFit.addEventListener("click", fit);
  zoomFocus.addEventListener("click", () => centerFocus());

  const rowKeyOf = (target: EventTarget | null): string | null =>
    target instanceof Element ? (target.closest<HTMLElement>(".shader-refgraph-node")?.dataset.key ?? null) : null;

  let drag: { id: number; x: number; y: number; vx: number; vy: number; moved: boolean } | null = null;
  // Two fingers pinch: the graph point under their starting midpoint stays under
  // their midpoint, as the wheel keeps the point under the mouse. A pinch replaces
  // the pan of the first finger; the finger left after it does nothing until it lifts.
  const touchPoints = new Map<number, { x: number; y: number }>();
  let pinch: { distance: number; scale: number; worldX: number; worldY: number } | null = null;
  const pinchGeometry = (): { distance: number; x: number; y: number } => {
    const [a, b] = [...touchPoints.values()] as [{ x: number; y: number }, { x: number; y: number }];
    const rect = canvas.getBoundingClientRect();
    return { distance: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2 - rect.left, y: (a.y + b.y) / 2 - rect.top };
  };
  canvas.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "touch") {
      touchPoints.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (touchPoints.size === 2) {
        if (drag && canvas.hasPointerCapture(drag.id)) canvas.releasePointerCapture(drag.id);
        drag = null;
        canvas.classList.remove("is-panning");
        const start = pinchGeometry();
        pinch = {
          distance: Math.max(1, start.distance),
          scale: viewport.scale,
          worldX: (start.x - viewport.x) / viewport.scale,
          worldY: (start.y - viewport.y) / viewport.scale,
        };
        return;
      }
      if (touchPoints.size > 2 || pinch) return;
    }
    if (event.button !== 0) return;
    if (event.target instanceof Element && event.target.closest(".shader-refgraph-badge")) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, vx: viewport.x, vy: viewport.y, moved: false };
  });
  canvas.addEventListener("pointermove", (event) => {
    if (touchPoints.has(event.pointerId)) touchPoints.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinch) {
      if (touchPoints.size !== 2) return;
      const now = pinchGeometry();
      viewport.scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, pinch.scale * now.distance / pinch.distance));
      viewport.x = now.x - pinch.worldX * viewport.scale;
      viewport.y = now.y - pinch.worldY * viewport.scale;
      applyViewport();
      return;
    }
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    if (!drag.moved) {
      drag.moved = true;
      canvas.setPointerCapture(event.pointerId);
      canvas.classList.add("is-panning");
    }
    viewport.x = drag.vx + dx;
    viewport.y = drag.vy + dy;
    applyViewport();
  });
  const endDrag = (event: PointerEvent): void => {
    touchPoints.delete(event.pointerId);
    if (pinch && touchPoints.size === 0) pinch = null;
    if (!drag || drag.id !== event.pointerId) return;
    const moved = drag.moved;
    drag = null;
    canvas.classList.remove("is-panning");
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    if (moved) canvas.dataset.justPanned = "1";
  };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);

  canvas.addEventListener("click", (event) => {
    if (canvas.dataset.justPanned) {
      delete canvas.dataset.justPanned;
      return;
    }
    const badgeEl = event.target instanceof Element ? event.target.closest<HTMLElement>(".shader-refgraph-badge") : null;
    if (badgeEl) {
      toggleExpand(badgeEl.dataset.badge as "down" | "up", badgeEl.dataset.fileId!);
      return;
    }
    const key = rowKeyOf(event.target);
    const row = key ? layout?.rowByKey.get(key) : null;
    if (row && row.kind !== "file") {
      select(row.key);
      activateRow(row.key);
      return;
    }
    select(key);
  });
  canvas.addEventListener("dblclick", (event) => {
    if (event.target instanceof Element && event.target.closest(".shader-refgraph-badge")) return;
    const key = rowKeyOf(event.target);
    const row = key ? layout?.rowByKey.get(key) : null;
    if (row?.kind === "file") activateRow(row.key);
    else if (!key) fit();
  });
  canvas.addEventListener("contextmenu", (event) => {
    const key = rowKeyOf(event.target);
    const row = key ? layout?.rowByKey.get(key) : null;
    if (row?.kind !== "file") return;
    event.preventDefault();
    select(row.key);
    showRowMenu(row.fileId, { x: event.clientX, y: event.clientY });
  });
  canvas.addEventListener("wheel", (event) => {
    event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    zoomAt(viewport.scale * Math.exp(-event.deltaY * 0.0015), event.clientX - rect.left, event.clientY - rect.top);
  }, { passive: false });

  canvas.addEventListener("keydown", (event) => {
    if (event.altKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      event.preventDefault();
      goHistory(event.key === "ArrowLeft" ? "back" : "forward");
      return;
    }
    const arrows: Record<string, "left" | "right" | "up" | "down"> = {
      ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down",
    };
    if (arrows[event.key]) {
      event.preventDefault();
      moveSelection(arrows[event.key]!);
      const row = layout?.rowByKey.get(selected ?? "");
      if (row) keepInView(row);
      return;
    }
    const row = layout?.rowByKey.get(selected ?? "");
    if (event.key === "Enter" && row) {
      event.preventDefault();
      activateRow(row.key);
    } else if (event.key === " " && row) {
      event.preventDefault();
      if (row.kind !== "file") activateRow(row.key);
      else if (settings.view === "neighbors" && row.column !== 0) toggleExpand(row.column < 0 ? "up" : "down", row.fileId);
    } else if (event.key === "Escape") {
      if (pathTarget) clearPaths();
      else select(null);
    } else if (event.key === "ContextMenu" && row?.kind === "file") {
      event.preventDefault();
      const rect = rowElements.get(row.key)!.getBoundingClientRect();
      showRowMenu(row.fileId, { x: rect.left + 12, y: rect.bottom });
    } else if (event.key === "+" || event.key === "=") {
      zoomCenter(viewport.scale * 1.2);
    } else if (event.key === "-") {
      zoomCenter(viewport.scale / 1.2);
    }
  });

  // The page can mount while hidden: place the graph once the canvas has a size.
  const sized = new ResizeObserver(() => {
    const rect = canvas.getBoundingClientRect();
    if (placed || rect.width === 0 || rect.height === 0) return;
    placed = true;
    render("auto");
  });
  sized.observe(canvas);

  loadPasses();
  applyViewport();
  render("keep");
  syncOutward();

  return {
    get graph() {
      return graph;
    },
    state,
    setGraph(next, nextFocus) {
      manifest = next;
      graph = buildIncludeGraph(next);
      structureClient?.dispose();
      structureClient = null;
      pathTarget = null;
      for (const list of [back, forward]) list.splice(0, list.length, ...list.filter((fileId) => graph.files.has(fileId)));
      if (nextFocus !== focus) {
        setFocus(nextFocus, "push", "auto");
        return;
      }
      loadPasses();
      render("keep");
      syncOutward();
    },
    setFocus: (fileId, keep) => setFocus(fileId, "push", keep ? "keep" : "auto"),
    select(fileId) {
      const key = layout?.rowOfFile.get(fileId);
      const row = key ? layout?.rowByKey.get(key) : null;
      if (!row) return;
      select(row.key);
      keepInView(row);
    },
    showPaths,
    dispose() {
      structureRequest += 1;
      sized.disconnect();
      structureClient?.dispose();
      root.replaceChildren();
    },
  };
}
