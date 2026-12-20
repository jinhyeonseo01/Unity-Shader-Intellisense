import type { ProjectIndexSummary } from "../protocol";
import type { IndexJob, IndexProgress } from "./index-job";

export type IndexBuild = {
  type: "build";
  id: string;
  job: IndexJob;
  cancelled: Int32Array<SharedArrayBuffer>;
  cache?: { file: string; temporary: string };
};

export type ToIndexWorker = IndexBuild | { type: "settled"; id: string; accepted: boolean };

export type FromIndexWorker =
  | { type: "progress"; id: string; progress: IndexProgress }
  | { type: "prepared"; id: string; summary: ProjectIndexSummary | null; staged: boolean }
  | { type: "error"; id: string; message: string };
