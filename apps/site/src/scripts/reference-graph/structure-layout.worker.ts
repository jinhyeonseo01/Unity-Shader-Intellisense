// Worker for the whole-structure layout (a Lit.shader layout takes about 30 ms, over
// the 16 ms the page allows itself on the main thread). It builds its own include graph from
// the manifest it is given once, then answers layout requests.

import { buildIncludeGraph, type IncludeGraph } from "./include-graph-model";
import { layoutStructure } from "./structure-layout";
import type { StructureWorkerRequest, StructureWorkerResponse } from "./structure-client";

let graph: IncludeGraph | null = null;
let widths = new Map<string, number>();

self.onmessage = (event: MessageEvent<StructureWorkerRequest>) => {
  const message = event.data;
  if (message.type === "init") {
    graph = buildIncludeGraph(message.manifest);
    widths = new Map(message.widths);
    return;
  }
  let response: StructureWorkerResponse;
  try {
    if (!graph) throw new Error("structure worker: no graph");
    const layout = layoutStructure(graph, message.focus, {
      ...message.options,
      measure: (text) => widths.get(text) ?? text.length * 7.4,
    });
    response = { id: message.id, layout };
  } catch (error) {
    response = { id: message.id, error: error instanceof Error ? error.message : String(error) };
  }
  (self as unknown as Worker).postMessage(response);
};
