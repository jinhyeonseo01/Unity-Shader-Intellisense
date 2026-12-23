// Graph page entry: builds the include graph from the IDE's manifest and mounts the view.
// The first file: `?file=`, then the root's `data-file-id` (session), then URP Lit.shader.
// The URL's `view`, `down`, `up`, `side`, `dir` and `pass` win over the session's settings.

import { clampNeighborDepth, defaultReferenceGraphSettings, type ReferenceGraphSettings } from "@clerin/shader-include-graph/graph-settings";
import type { GraphViewState } from "@clerin/shader-include-graph/graph-state";
import { mountGraphView, type GraphView } from "@clerin/shader-include-graph/graph-view";
import { buildIncludeGraph, compareFiles, type IncludeGraph, type ShaderStructureRow } from "@clerin/shader-include-graph/include-graph-model";
import { createStructureWorker } from "@clerin/shader-include-graph/structure-worker";
import type { ReferenceGraphManifest } from "@clerin/shader-include-graph/types";
import { loadUiText } from "../../i18n/ui";
import { detectLocaleFromPathname, withLocalePrefixByCode } from "../../lib/locale-routing";
import {
  SHADER_REFGRAPH_SET_ROOT_EVENT,
  dispatchShaderRefGraphStateChanged,
  type ShaderRefGraphSetRootDetail,
} from "../shader-ide/graph/events";
import { buildTreeItemContent, fileGlyphKind } from "../shader-ide/ui/tree/tree-item";
import { showContextMenu } from "../shared/ui/context-menu";
import { formatReferenceGraphText, resolveReferenceGraphLocale, type RefGraphTextParams, type ReferenceGraphTextKey } from "./i18n";
import { mountIncludeTreePanel, type IncludeTreePanel } from "./include-tree-panel";
import { readReferenceGraphSettingsDataset, writeReferenceGraphSettingsDataset } from "./settings-dataset";

export type ReferenceGraphHost = {
  /** The IDE's context menu element. */
  menuEl: HTMLElement;
  /** SubShader/Pass rows of a `.shader` (Index v6 unit `structure`); null when unknown. */
  loadShaderStructure: (fileId: string) => Promise<ShaderStructureRow[] | null>;
  /** List element of the IDE's include hierarchy panel. */
  treeListEl?: HTMLElement;
  /** Show the IDE's file search (the toolbar path was pressed: pick another file). */
  findFile?: () => void;
};

const PREFERRED_FILE = "Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader";

function initialFocus(graph: IncludeGraph, root: HTMLElement): string | null {
  const query = new URL(window.location.href).searchParams.get("file");
  if (query && graph.files.has(query)) return query;
  const stored = String(root.dataset.fileId || "").trim();
  if (stored && graph.files.has(stored)) return stored;
  if (graph.files.has(PREFERRED_FILE)) return PREFERRED_FILE;
  const files = [...graph.files.values()].sort(compareFiles);
  return (files.find((file) => file.kind === "shader") ?? files[0])?.fileId ?? null;
}

function initialSettings(root: HTMLElement): ReferenceGraphSettings {
  const settings = readReferenceGraphSettingsDataset(root) ?? defaultReferenceGraphSettings();
  const params = new URL(window.location.href).searchParams;
  for (const side of ["down", "up"] as const) {
    const value = params.get(side);
    if (value !== null && /^\d+$/.test(value)) settings[side] = clampNeighborDepth(Number(value));
  }
  const view = params.get("view");
  if (view === "neighbors" || view === "structure") settings.view = view;
  const structureSide = params.get("side");
  if (structureSide === "down" || structureSide === "up") settings.structureSide = structureSide;
  const direction = params.get("dir");
  if (direction === "LR" || direction === "TB") settings.direction = direction;
  return settings;
}

function renderError(root: HTMLElement, message: string): void {
  const el = document.createElement("div");
  el.className = "shader-refgraph-error";
  el.setAttribute("role", "alert");
  el.textContent = message;
  root.replaceChildren(el);
}

async function bootstrap(root: HTMLElement, manifest: ReferenceGraphManifest, host: ReferenceGraphHost): Promise<void> {
  const locale = resolveReferenceGraphLocale(root);
  await loadUiText(locale);
  const graph = buildIncludeGraph(manifest);
  const focus = initialFocus(graph, root);
  if (!focus) throw new Error(formatReferenceGraphText(locale, "error.noFiles"));
  const pass = new URL(window.location.href).searchParams.get("pass");

  const text = (key: ReferenceGraphTextKey, params?: RefGraphTextParams): string => formatReferenceGraphText(locale, key, params);
  const open = (fileId: string, line?: number): void => {
    const page = graph.files.get(fileId)!.workspace ? "/ide/workspaces/" : "/ide/";
    const code = detectLocaleFromPathname(window.location.pathname || "/");
    const lineQuery = line && line > 0 ? `&line=${line}` : "";
    window.location.assign(withLocalePrefixByCode(`${page}?file=${encodeURIComponent(fileId)}${lineQuery}`, code));
  };
  let view: GraphView | null = null;
  const tree: IncludeTreePanel | null = host.treeListEl
    ? mountIncludeTreePanel(host.treeListEl, graph, {
      aria: (file) => text("tree.aria", { file }),
      again: (file, line) => text("tree.again", { file, line }),
      empty: text("tree.empty"),
      sides: { down: text("depth.down"), up: text("depth.up") },
      openLine: (file, line) => text("tree.openLine", { file, line }),
    }, (pick) => {
      if (pick.action === "open") open(pick.fileId, pick.line);
      else if (pick.action === "focus") view?.setFocus(pick.fileId, true);
      else view?.select(pick.fileId);
    })
    : null;
  view = mountGraphView(root, manifest, {
    text,
    rowContent: (name, kind, count) => buildTreeItemContent(name, kind === "file" ? fileGlyphKind(name) : kind, count),
    showMenu: (point, actions, onAction) => showContextMenu({ menuEl: host.menuEl, point, actions, onAction }),
    openLabel: (file) => text(file.workspace ? "menu.openWorkspace" : "menu.openViewer"),
    open: (file) => open(file.fileId),
    loadShaderStructure: host.loadShaderStructure,
    findFile: host.findFile,
    createWorker: createStructureWorker,
    changed: (state) => keep(root, state),
    drawn: (_, fileId, passes, passIndex) => tree?.show(fileId, passes, passIndex),
    selected: (fileId) => tree?.mark(fileId),
  }, { focus, settings: initialSettings(root), pass: pass || null, back: [], forward: [], selected: null, viewport: null });
  root.addEventListener(SHADER_REFGRAPH_SET_ROOT_EVENT, (event: Event) => {
    const detail = (event as CustomEvent<ShaderRefGraphSetRootDetail>).detail;
    if (detail?.fileId) view?.setFocus(detail.fileId);
  });
}

/** Keeps the graph in the page's address and in the IDE's session. */
function keep(root: HTMLElement, { focus, settings, pass }: GraphViewState): void {
  const defaults = defaultReferenceGraphSettings();
  root.dataset.fileId = focus;
  writeReferenceGraphSettingsDataset(root, settings);
  const url = new URL(window.location.href);
  url.searchParams.set("file", focus);
  const setParam = (name: string, value: string | number, fallback: string | number): void => {
    if (value === fallback) url.searchParams.delete(name);
    else url.searchParams.set(name, String(value));
  };
  setParam("view", settings.view, defaults.view);
  setParam("down", settings.down, defaults.down);
  setParam("up", settings.up, defaults.up);
  setParam("side", settings.structureSide, defaults.structureSide);
  setParam("dir", settings.direction, defaults.direction);
  setParam("pass", pass ?? "", "");
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  dispatchShaderRefGraphStateChanged(root, { fileId: focus });
}

export function mountShaderReferenceGraphs(roots: HTMLElement[], manifest: ReferenceGraphManifest, host: ReferenceGraphHost): void {
  for (const root of roots) {
    void bootstrap(root, manifest, host).catch((error: unknown) => {
      const locale = resolveReferenceGraphLocale(root);
      const reason = error instanceof Error ? error.message : String(error);
      renderError(root, formatReferenceGraphText(locale, "error.bootstrap", { reason }));
      console.error("[shader-refgraph]", error);
    });
  }
}
