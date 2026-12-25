// The index of one project: when it is built again, what it tells of its
// state, and which snapshot can answer now. Building and searching run in a
// worker (`IndexRunner`).
import type { LanguageService } from "@clerin/shader-engine/language-service/language-service";
import type { IndexRunner } from "../indexing/index-job";
import type { IndexedHosts, IndexQuery, IndexQueryResult } from "../indexing/index-search";
import type { IndexedHost } from "../indexing/project-index";
import type { IndexStatus, UnityProject } from "../protocol";
import { graphOfShader } from "./graph-shaders";
import type { ProjectFiles } from "./project-files";

export type IndexScope = {
  root: string;
  files: ProjectFiles;
  status: IndexStatus["state"];
  signal?: AbortSignal;
  /** Whether the names in C# strings are completed and checked. */
  csharp: boolean;
};

export type IndexingOptions<T> = {
  runner: IndexRunner<T>;
  status?: (status: IndexStatus, previous?: IndexStatus["state"]) => void;
  error?: (message: string) => void;
};

/** What an index is built from. `assets`: the open documents that are no shader source. */
export type IndexInput = { project: UnityProject; files: ProjectFiles; service: LanguageService; assets: ReadonlyMap<string, string> };

// The last completed snapshot. Its host candidates outlive an edit, since
// the language service confirms each of them against the current files.
type Snapshot<T> = { index: T; cancel: AbortController; hosts: Map<string, Promise<IndexedHosts | null>> };

const DELAY_MS = 400;

export class ProjectIndexing<T> {
  private readonly source: IndexInput;
  private readonly platform: NodeJS.Platform;
  private readonly options: IndexingOptions<T> | undefined;
  private readonly refreshed: () => void;
  // Nothing follows the files until an index was asked for.
  private asked = false;
  private background = false;
  // The next index starts from the sources alone.
  private fresh = false;
  private disposed = false;
  private revision = 0;
  private input = new AbortController();
  private status: IndexStatus | undefined;
  private ready: { cancel: AbortController } | undefined;
  private completed: Snapshot<T> | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private active: { cancel: AbortController; revision: number; result: Promise<T | null> } | undefined;

  /** `options`: undefined when nothing can build an index. `refreshed`: a snapshot of the files as they are now is there. */
  constructor(source: IndexInput, platform: NodeJS.Platform, options: IndexingOptions<T> | undefined, refreshed: () => void) {
    this.source = source;
    this.platform = platform;
    this.options = options;
    this.refreshed = refreshed;
  }

  /** Whether the index follows the files. */
  get following(): boolean {
    return this.asked;
  }

  /** Whether the last snapshot is of the files as they are now. */
  get current(): boolean {
    return this.ready !== undefined;
  }

  /** Aborted by the next change of a file; undefined while no index follows them. */
  get inputSignal(): AbortSignal | undefined {
    return this.asked ? this.input.signal : undefined;
  }

  scope(): IndexScope {
    const { project, files } = this.source;
    const status = project.indexEnabled === false ? "off" : this.status?.state ?? "indexing";
    return { files, root: project.root, status, signal: this.ready?.cancel.signal, csharp: project.csharp !== false };
  }

  /** Build the index in the background, now and after each change. */
  start(): void {
    if (!this.options || this.disposed) return;
    this.background = true;
    this.asked = true;
    this.schedule();
  }

  /** A file the index reads changed, on disk or in the editor. */
  inputChanged(): void {
    if (!this.asked) return;
    this.revision += 1;
    this.input.abort();
    this.input = new AbortController();
    // The first index takes long and goes on, or edits would keep it from ever
    // finishing: the next build starts from its snapshot.
    if (this.completed && !this.fresh) this.active?.cancel.abort();
    this.ready?.cancel.abort();
    this.ready = undefined;
    if (this.background) this.schedule();
  }

  /** Delete the cache file and index from the sources, while the last snapshot keeps completing names. The bytes the file had; null without an index. */
  rebuild(): number | null {
    const { project } = this.source;
    if (!this.options || this.disposed || project.indexEnabled === false) return null;
    this.active?.cancel.abort();
    const freed = this.options.runner.deleteCache?.(project.root, this.platform) ?? 0;
    this.fresh = true;
    this.background = true;
    this.asked = true;
    this.inputChanged();
    return freed;
  }

  /** Check the disk and store the index once the buffers are saved, while the current snapshot keeps answering. */
  saved(): void {
    // An index already scheduled or running for a change reads the disk itself.
    if (!this.background || this.timer || this.source.project.indexEnabled === false) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void (async () => {
        await this.active?.result;
        if (this.ready && !this.active && !this.timer && !this.disposed) await this.run();
      })().catch((error: unknown) => this.report(error));
    }, DELAY_MS);
  }

  /** The worker ended, and its snapshots with it. */
  snapshotsLost(error: Error): void {
    if (this.disposed) return;
    this.completed?.cancel.abort();
    this.completed = undefined;
    if (!this.ready || !this.status) return;
    this.ready.cancel.abort();
    this.ready = undefined;
    this.tell({ ...this.status, state: "failed", error: error.message });
  }

  dispose(): void {
    this.disposed = true;
    clearTimeout(this.timer);
    this.active?.cancel.abort();
    this.ready?.cancel.abort();
    this.completed?.cancel.abort();
    this.input.abort();
  }

  /** `scopeSignal`: that of the snapshot the question is about. Null: it cannot answer. */
  async search(scopeSignal: AbortSignal | undefined, query: IndexQuery, signal: AbortSignal): Promise<IndexQueryResult | null> {
    const runner = this.options?.runner;
    if (!runner?.search || !scopeSignal || this.disposed) return null;
    const { root } = this.source.project;
    const input = AbortSignal.any([scopeSignal, signal]);
    if (input.aborted) return null;
    try {
      const result = await runner.search(root, query, input);
      return input.aborted ? null : result;
    } catch (error) {
      this.options?.error?.(`Project index search for ${root}: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  }

  /** The passes the last completed snapshot found a header in, in the index's order; null when none can answer. */
  hosts(fileId: string): Promise<IndexedHosts | null> {
    return this.completed ? this.hostsIn(this.completed, fileId) : Promise.resolve(null);
  }

  /**
   * The host among those `hosts` finds, which `confirm` picks on the current
   * files. Undefined: no snapshot can answer, or the files changed since it
   * and none of its passes includes the header now.
   */
  async confirmedHost(fileId: string, confirm: (candidates: IndexedHost[]) => Promise<IndexedHost | null>, current: () => boolean): Promise<IndexedHost | null | undefined> {
    while (this.completed && current() && !this.disposed) {
      const { completed, input, ready } = this;
      const indexed = await this.hostsIn(completed, fileId);
      if (!current()) return undefined;
      if (completed.cancel.signal.aborted) continue;
      if (indexed === null) return undefined;
      const host = await confirm(indexed.candidates);
      if (!current()) return undefined;
      // An edit cancels the pass analyses it reaches, which then confirm nothing.
      if (this.input !== input) continue;
      return host ?? (ready ? null : undefined);
    }
    return undefined;
  }

  private async hostsIn({ cancel: { signal }, hosts }: Snapshot<T>, fileId: string): Promise<IndexedHosts | null> {
    let pending = hosts.get(fileId);
    if (!pending) {
      pending = this.search(signal, { kind: "hosts", fileId }, signal).then((result) => result?.kind === "hosts" ? result : null);
      hosts.set(fileId, pending);
    }
    const found = await pending;
    if (found === null && hosts.get(fileId) === pending) hosts.delete(fileId);
    return found;
  }

  /** Build the index of the files as they are now. Null: they changed meanwhile, or there is no index for the project. */
  async build(current: () => boolean): Promise<T | null> {
    const { project } = this.source;
    if (!this.options || this.disposed || !current() || project.indexEnabled === false) return null;
    this.asked = true;
    clearTimeout(this.timer);
    this.timer = undefined;
    const { revision } = this;
    // The first index, still running for the files before a change.
    while (this.active && !this.active.cancel.signal.aborted && this.active.revision !== revision) {
      await this.active.result.catch(() => undefined);
      if (this.disposed || this.revision !== revision) return null;
    }
    if (!this.active || this.active.cancel.signal.aborted) {
      this.ready?.cancel.abort();
      this.ready = undefined;
      this.tell({ projectRoot: project.root, state: "indexing", done: 0, total: null });
    }
    const index = await this.run();
    return current() && this.revision === revision && !this.disposed ? index : null;
  }

  private schedule(): void {
    const { project } = this.source;
    clearTimeout(this.timer);
    if (project.indexEnabled === false) {
      this.tell({ projectRoot: project.root, state: "off", done: 0, total: null });
      return;
    }
    // A first index that goes on keeps reporting its own progress.
    if (!this.active || this.active.cancel.signal.aborted) this.tell({ projectRoot: project.root, state: "indexing", done: 0, total: null });
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.build(() => true).catch((error: unknown) => this.report(error));
    }, DELAY_MS);
  }

  /**
   * Share the current run or start one. A run that starts while a snapshot is
   * ready leaves it in use and reports nothing unless the files turn out to differ.
   */
  private run(): Promise<T | null> {
    if (this.active && !this.active.cancel.signal.aborted) return this.active.result;
    const { options, platform, revision, source: { project, service, assets } } = this;
    if (!options) return Promise.resolve(null);
    const cancel = new AbortController();
    const { fresh } = this;
    // A run that is not cancelled is of use to the next one, though a change made it out of date.
    const valid = () => !this.disposed && !cancel.signal.aborted;
    const result = Promise.resolve().then(() => valid() ? options.runner.run({
      project, platform, openDocuments: new Map([...service.snapshotOpenDocuments()].filter(([id]) => graphOfShader(id) === null)), openAssets: new Map(assets), fresh,
    }, cancel.signal, valid, (progress) => {
      if (valid() && !this.ready) this.tell({ projectRoot: project.root, ...progress });
    }) : null).then((index) => {
      if (!valid() || !this.status) return null;
      if (!index) {
        if (!this.ready) this.tell({ ...this.status, state: "failed" });
        return null;
      }
      if (fresh) this.fresh = false;
      if (this.completed?.index !== index) {
        this.completed?.cancel.abort();
        this.completed = { index, cancel: new AbortController(), hosts: new Map() };
        if (this.ready) {
          this.ready.cancel.abort();
          this.ready = undefined;
          this.tell({ ...this.status, state: "indexing" });
        }
      }
      if (this.revision !== revision) return null;
      this.ready ??= { cancel };
      this.tell({ ...this.status, state: "ready" });
      this.refreshed();
      return index;
    }, (error: unknown) => {
      if (!valid() || !this.status) return null;
      if (!this.ready) this.tell({ ...this.status, state: "failed", error: error instanceof Error ? error.message : String(error) });
      throw error;
    }).finally(() => {
      if (this.active?.cancel === cancel) this.active = undefined;
    });
    this.active = { cancel, revision, result };
    return result;
  }

  private tell(status: IndexStatus): void {
    const last = this.status;
    if (last?.state === status.state && last.done === status.done && last.total === status.total) return;
    this.status = status;
    this.options?.status?.(status, last?.state);
  }

  private report(error: unknown): void {
    this.options?.error?.(`Project index for ${this.source.project.root}: ${error instanceof Error ? error.message : String(error)}`);
  }
}
