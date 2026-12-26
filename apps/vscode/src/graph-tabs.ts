// Include graphs in tabs of their own, to have beside the code or to compare
// two passes. Each starts pinned; one of them can follow the editor.
import type { Memento, Uri } from "vscode";
import { GRAPH_STYLE } from "./graph-html";
import { GraphPage, graphStart, type GraphStart } from "./graph-page";
import type { IncludeGraphs } from "./include-graphs";
import { PageTabs } from "./page-tabs";
import type { ContextModel } from "./shader-context";

export const GRAPH_SCRIPT = ["dist", "graph.js"] as const;
export type GraphTabs = PageTabs<GraphPage, GraphStart>;

export function graphTabs(graphs: IncludeGraphs, model: ContextModel, memory: Memento, script: Uri, icon: Uri): GraphTabs {
  const tabs: GraphTabs = new PageTabs({
    type: "unityShader.graph", icon, view: "graph", style: GRAPH_STYLE, script, start: graphStart,
    content: (owner, start) => new GraphPage(graphs, model, memory, { ...owner, mayFollow: () => !tabs.reveal(({ state }) => !state.pinned) }, start),
  });
  return tabs;
}
