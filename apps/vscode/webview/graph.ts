// The include graph on a page of the extension. It is drawn beside the page's
// content, which is replaced as a whole, so that it keeps its focus and its
// animations. The extension sends what to draw and is told where the user is
// in it, so that the graph is the same when the page comes back.
import { mountGraphView, type GraphHost, type GraphMenuAction, type GraphMenuItem, type GraphView } from "@clerin/shader-include-graph/graph-view";
import graphStyle from "@clerin/shader-include-graph/graph.css";
import { createElement, FileBox, FileCode, FileCog, FileText, Folder, FolderOpen, type IconNode } from "lucide";
import type { GraphMessage, GraphTexts } from "../src/graph-message";
import pageStyle from "./graph.css";

const VIEW_DELAY_MS = 150;

const style = document.createElement("style");
// The page's own rules for buttons are in no layer, and would win over those of one.
style.textContent = graphStyle.replace("@layer components", "#graph") + pageStyle;
document.head.append(style);
const place = document.createElement("div");
place.id = "graph";
const root = document.createElement("div");
root.className = "shader-refgraph-root";
place.append(root);
document.body.append(place);

let view: GraphView | null = null;
let texts: GraphTexts;

// ---- where the user is ----
let timer: ReturnType<typeof setTimeout> | undefined;
let sent = "";
function tell(): void {
  clearTimeout(timer);
  if (!view) return;
  const state = view.state();
  const value = JSON.stringify(state);
  if (value === sent) return;
  sent = value;
  kept.view = state;
  keep();
  vscode.postMessage({ type: "set", key: "graph:view", value });
}
function soon(): void {
  clearTimeout(timer);
  timer = setTimeout(tell, VIEW_DELAY_MS);
}
document.addEventListener("visibilitychange", tell);

// ---- rows and menu ----
const FILE_ICONS: [RegExp, IconNode, string][] = [
  [/\.shader$/i, FileBox, "shader"], [/\.hlsl(?:i|inc)?$/i, FileCode, "hlsl"], [/\.compute$/i, FileCog, "compute"], [/\.(?:cginc|cg)$/i, FileText, "cginc"],
];

const rowContent: GraphHost["rowContent"] = (name, kind, count) => {
  const [, icon, color] = kind === "folder-open" ? [null, FolderOpen, "folder"] as const : kind === "folder-closed" ? [null, Folder, "folder"] as const
    : FILE_ICONS.find(([pattern]) => pattern.test(name)) ?? [null, FileCode, "file"] as const;
  const row = document.createElement("span");
  row.className = "graph-row";
  const label = document.createElement("span");
  label.textContent = name;
  row.append(createElement(icon, { class: `graph-icon ${color}`, "aria-hidden": "true" }), label);
  if (count) row.append(Object.assign(document.createElement("small"), { textContent: count }));
  return row;
};

let closeMenu = () => {};
function showMenu(point: { x: number; y: number }, items: GraphMenuItem[], run: (action: GraphMenuAction) => void): void {
  closeMenu();
  const before = document.activeElement;
  const menu = document.createElement("div");
  menu.className = "graph-menu";
  menu.setAttribute("role", "menu");
  let group: string | undefined;
  for (const item of items) {
    if (item.group !== group) menu.append(document.createElement("hr"));
    group = item.group;
    const button = document.createElement("button");
    button.setAttribute("role", "menuitem");
    button.disabled = !item.enabled;
    button.append(item.label, Object.assign(document.createElement("small"), { textContent: item.shortcut ?? "" }));
    button.addEventListener("click", () => {
      closeMenu();
      run(item.id);
    });
    menu.append(button);
  }
  const outside = ({ target }: Event) => {
    if (!menu.contains(target as Node)) closeMenu();
  };
  closeMenu = () => {
    closeMenu = () => {};
    removeEventListener("pointerdown", outside, true);
    removeEventListener("blur", closeMenu);
    if (menu.contains(document.activeElement)) (before as HTMLElement | null)?.focus();
    menu.remove();
  };
  menu.addEventListener("keydown", (event) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (event.key === "Escape") closeMenu();
    else if (step) {
      const buttons = [...menu.querySelectorAll<HTMLButtonElement>("button:enabled")];
      buttons.at((buttons.indexOf(document.activeElement as HTMLButtonElement) + step) % buttons.length)?.focus();
    } else return;
    event.preventDefault();
    event.stopPropagation();
  });
  addEventListener("pointerdown", outside, true);
  addEventListener("blur", closeMenu);
  document.body.append(menu);
  menu.style.left = `${Math.max(0, Math.min(point.x, innerWidth - menu.offsetWidth - 4))}px`;
  menu.style.top = `${Math.max(0, Math.min(point.y, innerHeight - menu.offsetHeight - 4))}px`;
  menu.querySelector<HTMLButtonElement>("button:enabled")?.focus();
}

const host: GraphHost = {
  text: (key, params = {}) => texts[key].replace(/\{(\w+)\}/g, (whole, name: string) => String(params[name] ?? whole)),
  rowContent,
  showMenu,
  openLabel: () => texts["open"],
  open: ({ fileId }) => vscode.postMessage({ type: "action", action: "graph:open", key: fileId }),
  // The page has its own list of passes: a graph is that of one, or of none.
  loadShaderStructure: async () => null,
  findFile: () => vscode.postMessage({ type: "action", action: "graph:find", key: "" }),
  // A page of VS Code can start a worker only from what it holds itself.
  createWorker: () => {
    const url = URL.createObjectURL(new Blob([STRUCTURE_WORKER], { type: "text/javascript" }));
    try {
      return new Worker(url);
    } finally {
      URL.revokeObjectURL(url);
    }
  },
  changed: soon,
  moved: soon,
  // What is told of the selected file is not to come later than the selection.
  selected: () => queueMicrotask(tell),
};

addEventListener("message", ({ data }: MessageEvent<{ graph?: GraphMessage }>) => {
  const { graph } = data;
  if (graph === undefined) return;
  if (graph.view) {
    view?.dispose();
    sent = "";
    texts = graph.texts;
    view = mountGraphView(root, graph.manifest, host, graph.view);
  } else if (graph.manifest) view?.setGraph(graph.manifest, graph.focus);
  else if (graph.focus !== undefined) view?.setFocus(graph.focus);
  if (graph.path) view?.showPaths(graph.path);
});
