// What the extension tells the include graph on a page (webview/graph.ts).
import type { GraphTextKey, GraphViewState } from "@clerin/shader-include-graph/graph-state";
import type { ReferenceGraphManifest } from "@clerin/shader-include-graph/types";

export type GraphTexts = Record<GraphTextKey | "open", string>;

/** `path`: the file to show the includes to, from the one in the center. */
export type GraphMessage = { path?: string } & (
  /** Draw anew, as it was left. */
  | { manifest: ReferenceGraphManifest; view: GraphViewState; texts: GraphTexts; focus?: undefined }
  | { manifest: ReferenceGraphManifest; focus: string; view?: undefined }
  | { focus?: string; manifest?: undefined; view?: undefined }
);
