import { randomUUID } from "node:crypto";
import { renameSync, rmSync, statSync } from "node:fs";
import { Worker } from "node:worker_threads";
import { currentLanguage } from "../messages";
import type { IndexUsage, ProjectIndexSummary, ResourceUsage } from "../protocol";
import { discardIndexCache, indexCacheFile } from "./index-cache";
import type { BuildUsage, IndexJob, IndexRunner, ReportProgress } from "./index-job";
import { outlivesSnapshot, type CacheFile, type FromIndexWorker, type IndexBuild, type IndexSearch, type ToIndexWorker } from "./index-worker-messages";
import type { IndexQuery, IndexQueryResult } from "./index-search";

type Request = {
  build: IndexBuild;
  current: () => boolean;
  progress: ReportProgress;
  resolve: (summary: ProjectIndexSummary | null) => void;
  reject: (error: Error) => void;
  detach: () => void;
};
type SearchRequest = {
  message: IndexSearch;
  resolve: (result: IndexQueryResult | null) => void;
  reject: (error: Error) => void;
  detach: () => void;
};

/** A single worker serializes project builds and retains their rows off the LSP thread. */
export class IndexWorker implements IndexRunner<ProjectIndexSummary> {
  onSnapshotsLost?: (error: Error) => void;
  private readonly filename: string;
  private readonly cacheDirectory?: string;
  private worker?: Worker;
  private readonly pending = new Map<string, Request>();
  private readonly searches = new Map<string, SearchRequest>();
  private readonly snapshots = new Map<string, { id: string; summary: ProjectIndexSummary; usage: BuildUsage; completedAt: number }>();
  // The cache files as last read or written here.
  private readonly cacheFiles = new Map<string, CacheFile>();
  private lastHeap: ResourceUsage["indexHeap"] = null;
  private disposed = false;

  constructor(filename: string, cacheDirectory?: string) {
    this.filename = filename;
    this.cacheDirectory = cacheDirectory;
  }

  search(root: string, query: IndexQuery, signal: AbortSignal): Promise<IndexQueryResult | null> {
    const worker = this.worker;
    const snapshot = this.snapshots.get(root)?.id;
    if (!worker || !snapshot || signal.aborted || this.disposed) return Promise.resolve(null);
    const id = randomUUID();
    const message: IndexSearch = {
      type: "search", id, root, snapshot, query,
      cancelled: new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT)),
    };
    return new Promise((resolve, reject) => {
      const cancel = () => {
        Atomics.store(message.cancelled, 0, 1);
        this.finishSearch(id);
        resolve(null);
      };
      signal.addEventListener("abort", cancel, { once: true });
      this.searches.set(id, { message, resolve, reject, detach: () => signal.removeEventListener("abort", cancel) });
      worker.ref();
      try {
        worker.postMessage(message);
      } catch (error) {
        this.finishSearch(id);
        reject(error);
      }
    });
  }

  run(job: IndexJob, signal: AbortSignal, current: () => boolean, progress: ReportProgress): Promise<ProjectIndexSummary | null> {
    if (signal.aborted || !current() || this.disposed) return Promise.resolve(null);
    const worker = this.worker ?? this.start();
    const id = randomUUID();
    const file = this.cacheDirectory ? indexCacheFile(this.cacheDirectory, job.project.root, job.platform) : undefined;
    const build: IndexBuild = {
      type: "build", id, job,
      cancelled: new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT)),
      ...(file ? { cache: { file, temporary: file + "." + id + ".tmp" } } : {}),
    };
    return new Promise((resolve, reject) => {
      const cancel = () => Atomics.store(build.cancelled, 0, 1);
      signal.addEventListener("abort", cancel, { once: true });
      this.pending.set(id, { build, current, progress, resolve, reject,
        detach: () => signal.removeEventListener("abort", cancel) });
      worker.ref();
      try {
        worker.postMessage(build satisfies ToIndexWorker);
      } catch (error) {
        this.finish(id);
        reject(error);
      }
    });
  }

  fileChanged(root: string, fileId: string): void {
    this.worker?.postMessage({ type: "fileChanged", root, fileId } satisfies ToIndexWorker);
  }

  usage(root: string): IndexUsage | null {
    const snapshot = this.snapshots.get(root);
    return snapshot ? { ...snapshot.usage, completedAt: snapshot.completedAt, file: this.cacheFiles.get(root) ?? null } : null;
  }

  heap(): ResourceUsage["indexHeap"] {
    return this.lastHeap;
  }

  deleteCache(root: string, platform: NodeJS.Platform): number {
    this.cacheFiles.delete(root);
    if (!this.cacheDirectory) return 0;
    const file = indexCacheFile(this.cacheDirectory, root, platform);
    const bytes = statSync(file, { throwIfNoEntry: false })?.size ?? 0;
    rmSync(file, { force: true });
    return bytes;
  }

  dispose(): void {
    this.disposed = true;
    const worker = this.worker;
    if (!worker) return;
    const pending = [...this.pending.values()];
    this.fail(worker);
    const cleanup = () => {
      for (const { build } of pending) if (build.cache) void discardIndexCache(build.cache.temporary);
    };
    void worker.terminate().then(cleanup, cleanup);
  }

  private start(): Worker {
    const worker = new Worker(this.filename, { workerData: { filename: this.filename, language: currentLanguage() } });
    this.worker = worker;
    worker.on("message", (reply: FromIndexWorker) => this.receive(worker, reply));
    worker.on("error", (error) => this.fail(worker, error));
    worker.on("exit", (code) => this.fail(worker, new Error(`Index worker exited with code ${code}.`)));
    return worker;
  }

  private receive(worker: Worker, reply: FromIndexWorker): void {
    if (worker !== this.worker) return;
    if (reply.type === "heap") {
      this.lastHeap = { ...reply.heap, sampledAt: Date.now() };
      return;
    }
    const search = this.searches.get(reply.id);
    if (search && (reply.type === "found" || reply.type === "error")) {
      this.finishSearch(reply.id);
      if (reply.type === "error") search.reject(new Error(reply.message));
      else search.resolve(outlivesSnapshot(search.message.query) || this.snapshots.get(search.message.root)?.id === search.message.snapshot ? reply.result : null);
      return;
    }
    if (reply.type === "found") return;
    const request = this.pending.get(reply.id);
    if (!request) return;
    const { build, current, progress } = request;
    const valid = () => !this.disposed && Atomics.load(build.cancelled, 0) === 0 && current();
    if (reply.type === "progress") {
      if (valid()) progress(reply.progress);
      else Atomics.store(build.cancelled, 0, 1);
      return;
    }
    this.finish(reply.id);
    if (reply.type === "error") {
      if (valid()) request.reject(new Error(reply.message));
      else request.resolve(null);
      return;
    }
    const built = valid() ? reply.built : null;
    let summary = built?.summary ?? null;
    let stored = false;
    if (reply.restored) this.cacheFiles.set(build.job.project.root, reply.restored);
    // The closed, synced staging file needs only a rename. The revision
    // check, rename and acknowledgement share one server event-loop turn.
    if (summary && reply.staged && build.cache) {
      try {
        renameSync(build.cache.temporary, build.cache.file);
        stored = true;
        this.cacheFiles.set(summary.projectRoot, reply.staged);
      } catch { /* The worker removes the staging file. */ }
    }
    worker.postMessage({ type: "settled", id: reply.id, accepted: summary !== null, stored } satisfies ToIndexWorker);
    if (built && summary) {
      // The same summary object tells the caller that its snapshot still holds.
      const known = this.snapshots.get(summary.projectRoot);
      if (known?.id === reply.snapshot) summary = known.summary;
      else this.snapshots.set(summary.projectRoot, { id: reply.snapshot, summary, usage: built.usage, completedAt: Date.now() });
    }
    request.resolve(summary);
  }

  private finish(id: string): void {
    this.pending.get(id)?.detach();
    this.pending.delete(id);
    this.unrefIdle();
  }

  private finishSearch(id: string): void {
    this.searches.get(id)?.detach();
    this.searches.delete(id);
    this.unrefIdle();
  }

  private unrefIdle(): void {
    if (!this.pending.size && !this.searches.size) this.worker?.unref();
  }

  private fail(worker: Worker, error?: Error): void {
    if (worker !== this.worker) return;
    this.worker = undefined;
    this.lastHeap = null;
    const lost = this.snapshots.size > 0;
    this.snapshots.clear();
    for (const [id, request] of this.searches) {
      this.finishSearch(id);
      if (error) request.reject(error);
      else request.resolve(null);
    }
    for (const [id, request] of this.pending) {
      const cache = request.build.cache;
      if (error && cache) void discardIndexCache(cache.temporary);
      this.finish(id);
      if (error && request.current() && Atomics.load(request.build.cancelled, 0) === 0) request.reject(error);
      else request.resolve(null);
    }
    if (error && lost) this.onSnapshotsLost?.(error);
  }
}
