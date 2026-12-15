// The whole-structure layout off the main thread (`structure-layout.worker.ts`). Label widths
// are measured here, where the page's font is, and sent with the manifest once. Without a
// worker (or when it fails) the layout runs on the page instead.

import type { IncludeGraph } from "./include-graph-model";
import type { StructureLayout, StructureOptions } from "./structure-layout";
import type { ReferenceGraphManifest } from "./types";

export type StructureRequestOptions = Omit<StructureOptions, "measure">;

export type StructureWorkerRequest =
  | { type: "init"; manifest: ReferenceGraphManifest; widths: Array<[string, number]> }
  | { type: "layout"; id: number; focus: string; options: StructureRequestOptions };

export type StructureWorkerResponse =
  | { id: number; layout: StructureLayout }
  | { id: number; error: string };

export type StructureClient = {
  layout: (focus: string, options: StructureRequestOptions) => Promise<StructureLayout>;
};

export function createStructureClient(
  manifest: ReferenceGraphManifest,
  graph: IncludeGraph,
  measure: (text: string) => number,
): StructureClient {
  const widths = new Map<string, number>();
  for (const file of graph.files.values()) {
    widths.set(file.name, measure(file.name));
    widths.set(file.folder, measure(file.folder));
  }
  let worker: Worker | null = null;
  let nextId = 0;
  const pending = new Map<number, { resolve: (layout: StructureLayout) => void; reject: (error: Error) => void }>();

  const onPage = async (focus: string, options: StructureRequestOptions): Promise<StructureLayout> => {
    const { layoutStructure } = await import("./structure-layout");
    return layoutStructure(graph, focus, { ...options, measure: (text) => widths.get(text) ?? measure(text) });
  };

  const failAll = (): void => {
    worker?.terminate();
    worker = null;
    for (const [, request] of pending) request.reject(new Error("structure worker failed"));
    pending.clear();
  };

  try {
    worker = new Worker(new URL("./structure-layout.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: MessageEvent<StructureWorkerResponse>) => {
      const response = event.data;
      const request = pending.get(response.id);
      if (!request) return;
      pending.delete(response.id);
      if ("layout" in response) request.resolve(response.layout);
      else request.reject(new Error(response.error));
    };
    worker.onerror = failAll;
    worker.postMessage({ type: "init", manifest, widths: [...widths] } satisfies StructureWorkerRequest);
  } catch {
    worker = null;
  }

  return {
    layout(focus, options) {
      if (!worker) return onPage(focus, options);
      const id = ++nextId;
      return new Promise<StructureLayout>((resolve, reject) => {
        pending.set(id, { resolve, reject });
        worker!.postMessage({ type: "layout", id, focus, options } satisfies StructureWorkerRequest);
      }).catch(() => onPage(focus, options));
    },
  };
}
