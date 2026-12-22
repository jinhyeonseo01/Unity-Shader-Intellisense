import type { IndexProgress, IndexUsage, MemoryUse, ProjectIndexSummary } from "../protocol";
import type { IndexJob } from "./index-job";
import type { IndexQuery, IndexQueryResult } from "./index-search";

export type IndexBuild = {
  type: "build";
  id: string;
  job: IndexJob;
  cancelled: Int32Array<SharedArrayBuffer>;
  cache?: { file: string; temporary: string };
};

export type IndexSearch = {
  type: "search";
  id: string;
  root: string;
  snapshot: string;
  query: IndexQuery;
  cancelled: Int32Array<SharedArrayBuffer>;
};

/**
 * Whether an answer stays good when a newer snapshot replaces its own. Include
 * suggestions and variant checks do: the snapshot only proposes what to try,
 * and each was tried on the current text.
 */
export const outlivesSnapshot = (query: IndexQuery) => query.kind === "autoInclude" || query.kind === "variants";

export type ToIndexWorker = IndexBuild | IndexSearch | { type: "fileChanged"; root: string; fileId: string } | { type: "settled"; id: string; accepted: boolean; stored: boolean };

/** What a finished build tells of itself; the server adds what it published. */
export type BuildUsage = Omit<IndexUsage, "completedAt" | "file">;
/** The size of a cache file, and when it was written. */
export type CacheFile = { bytes: number; savedAt: number };

export type FromIndexWorker =
  /** The worker's own heap. It comes with the messages of a build, so asking for it never waits for one. */
  | { type: "heap"; heap: MemoryUse }
  | { type: "progress"; id: string; progress: IndexProgress }
  /** `snapshot`: the id searches name it by, that of an earlier build when no input changed since. */
  | { type: "prepared"; id: string; snapshot: string; built: { summary: ProjectIndexSummary; usage: BuildUsage } | null; staged: CacheFile | null; restored: CacheFile | null }
  | { type: "found"; id: string; result: IndexQueryResult | null }
  | { type: "error"; id: string; message: string };
