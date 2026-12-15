// Graph page entry: builds the include graph from the IDE's manifest and mounts the view.
// The first file: `?file=`, then the root's `data-file-id` (session), then URP Lit.shader.
// The URL's `view`, `down`, `up`, `side`, `dir` and `pass` win over the session's settings.

import { loadUiText } from "../../i18n/ui";
import { buildIncludeGraph, compareFiles, type IncludeGraph } from "./include-graph-model";
import { mountGraphView, type ReferenceGraphHost } from "./graph-view";
import {
  clampNeighborDepth,
  defaultReferenceGraphSettings,
  readReferenceGraphSettingsDataset,
  type ReferenceGraphSettings,
} from "./graph-settings";
import { formatReferenceGraphText, resolveReferenceGraphLocale } from "./i18n";
import type { ReferenceGraphManifest } from "./types";

export type { ReferenceGraphHost } from "./graph-view";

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
  mountGraphView(root, graph, manifest, locale, host, { focus, settings: initialSettings(root), pass: pass || null });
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
