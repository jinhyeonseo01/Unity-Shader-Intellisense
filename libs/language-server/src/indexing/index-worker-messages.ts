import type { IndexProgress, ProjectIndexSummary } from "../protocol";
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

export type ToIndexWorker = IndexBuild | IndexSearch | { type: "settled"; id: string; accepted: boolean; stored: boolean };

export type FromIndexWorker =
  | { type: "progress"; id: string; progress: IndexProgress }
  /** `snapshot`: the id searches name it by, that of an earlier build when no input changed since. */
  | { type: "prepared"; id: string; snapshot: string; summary: ProjectIndexSummary | null; staged: boolean }
  | { type: "found"; id: string; result: IndexQueryResult | null }
  | { type: "error"; id: string; message: string };
