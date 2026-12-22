// One language service per Unity project, over the project's files on disk and
// the documents open in the editor. File ids are logical paths inside a
// project, so two projects' `Assets/...` are different files. A file two
// projects hold (a local package both use) is a document and a changed file in
// both; questions about it go to the first.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LanguageService, type FileViewAnswer, type QueryProfile } from "@clerin/shader-engine/language-service/language-service";
import type { IndexRunner } from "../indexing/index-job";
import type { IndexedHost, IndexQuery, IndexQueryResult } from "../indexing/index-search";
import type { AutoIncludeQuery, IncludeSuggestion } from "../indexing/auto-include";
import type { DocumentAnalysis, IndexStatus, UnityProject } from "../protocol";
import { diskProjectHost, isProjectIndexFile, isShaderHeader, isSourceFile, normalizedSource, ProjectFiles } from "./project-files";
import { projectKeywords } from "./project-keywords";

type Project = {
  project: UnityProject;
  files: ProjectFiles;
  service: LanguageService;
  // Open shaders can host a header while the project index is unavailable.
  shaders: Set<string>;
  assets: Map<string, string>;
};

type Located = Project & { fileId: string };

/** An open document's project, its file id there, and the profile its questions are answered under. */
export type DocumentContext = Omit<Located, "shaders"> & { profile: QueryProfile };

// Keep other paths tried separate: only files actually read can gain a host.
type Reads = { service: LanguageService; fileId: string; files: Set<string>; candidates: Set<string> };

type IndexState<T> = {
  revision: number;
  input: AbortController;
  status?: IndexStatus;
  ready?: { cancel: AbortController };
  // The last completed snapshot. Its host candidates outlive an edit, since
  // the language service confirms each of them against the current files.
  completed?: { index: T; cancel: AbortController; hosts: Map<string, Promise<IndexedHost[] | null>> };
  timer?: ReturnType<typeof setTimeout>;
  active?: { cancel: AbortController; result: Promise<T | null> };
};
const isShader = (fileId: string) => fileId.toLowerCase().endsWith(".shader");
/** The text of the file's open document, null when it is not open. */
const openText = ({ service, assets, fileId }: Located) =>
  assets.get(fileId) ?? service.snapshotOpenDocuments().get(fileId) ?? null;
const canUseHost = (fileId: string) => !/\.(?:shader|urtshader|raytrace)$/i.test(fileId);
export type IndexScope = {
  root: string;
  files: ProjectFiles;
  status: IndexStatus["state"];
  signal?: AbortSignal;
};
type ProjectIndexing<T> = {
  runner: IndexRunner<T>;
  status?: (status: IndexStatus, previous?: IndexStatus["state"]) => void;
  error?: (message: string) => void;
};

export const DEFAULT_SERVER_CACHE_BYTES = 4 * 1024 ** 3;

export class ProjectAnalyses<T = unknown> {
  private readonly projects: Project[];
  private readonly platform: NodeJS.Platform;
  private readonly indexing?: ProjectIndexing<T>;
  private readonly indices = new Map<ProjectFiles, IndexState<T>>();
  private background = false;
  private disposed = false;
  // By document URI.
  private readonly reads = new Map<string, Reads>();

  constructor(projects: UnityProject[], platform: NodeJS.Platform, cacheBudgetBytes = DEFAULT_SERVER_CACHE_BYTES, indexing?: ProjectIndexing<T>) {
    this.platform = platform;
    this.indexing = indexing;
    if (indexing) indexing.runner.onSnapshotsLost = (error) => {
      if (this.disposed) return;
      for (const state of this.indices.values()) {
        state.completed?.cancel.abort();
        state.completed = undefined;
        if (!state.ready || !state.status) continue;
        state.ready.cancel.abort();
        state.ready = undefined;
        this.indexStatus(state, { ...state.status, state: "failed" });
      }
      indexing.error?.(error.message);
    };
    const projectCacheBytes = Math.floor(cacheBudgetBytes / Math.max(1, projects.length));
    this.projects = projects.map((project) => {
      const files = new ProjectFiles(project, platform);
      const service = new LanguageService({ ...diskProjectHost(files), editorVersion: project.editorVersion ?? undefined }, projectCacheBytes);
      return { project, files, service, shaders: new Set<string>(), assets: new Map<string, string>() };
    });
  }

  /** Open or change a document. */
  setDocument(uri: string, text: string, version: number): void {
    for (const located of this.locate(uri, isProjectIndexFile)) {
      const { project, files, service, fileId, shaders, assets } = located;
      const unchanged = this.indices.has(files) &&
        normalizedSource(openText(located) ?? files.readSourceSync(fileId)) === normalizedSource(text);
      if (isSourceFile(fileId)) {
        service.setDocument(fileId, text, version);
        if (isShader(fileId)) shaders.add(fileId);
      } else {
        assets.set(fileId, normalizedSource(text)!);
      }
      if (!unchanged) this.indexInputChanged(project, files);
    }
  }

  /** Close a document: analyses read the file from the disk again. */
  closeDocument(uri: string): void {
    this.reads.delete(uri);
    for (const located of this.locate(uri, isProjectIndexFile)) {
      const { project, files, service, fileId, shaders, assets } = located;
      const unchanged = this.indices.has(files) &&
        normalizedSource(openText(located)) === normalizedSource(files.readSourceSync(fileId));
      if (isSourceFile(fileId)) {
        service.removeDocument(fileId);
        shaders.delete(fileId);
      } else {
        assets.delete(fileId);
      }
      if (!unchanged) this.indexInputChanged(project, files);
    }
  }

  /** A saved overlay may now be persisted in the project index. */
  documentSaved(uri: string): void {
    for (const located of this.locate(uri, isProjectIndexFile)) this.scheduleStore(located);
  }

  /** A file changed on disk, was created or was deleted. */
  fileChanged(uri: string): void {
    for (const { project, files, service, fileId } of this.locate(uri, isProjectIndexFile)) {
      if (isSourceFile(fileId)) service.hostFileChanged(fileId);
      this.indexInputChanged(project, files);
    }
  }

  private indexInputChanged(project: UnityProject, files: ProjectFiles): void {
    const state = this.indices.get(files);
    if (!state) return;
    state.revision += 1;
    state.input.abort();
    state.input = new AbortController();
    state.active?.cancel.abort();
    state.ready?.cancel.abort();
    state.ready = undefined;
    if (this.background) this.scheduleIndex(project, state);
  }

  startIndexing(): void {
    if (!this.indexing || this.disposed) return;
    this.background = true;
    for (const { project, files } of this.projects) this.scheduleIndex(project, this.indexState(files));
  }

  dispose(): void {
    this.disposed = true;
    for (const state of this.indices.values()) {
      clearTimeout(state.timer);
      state.active?.cancel.abort();
      state.ready?.cancel.abort();
      state.completed?.cancel.abort();
      state.input.abort();
    }
    this.indexing?.runner.dispose();
  }

  private indexState(files: ProjectFiles): IndexState<T> {
    const state = this.indices.get(files) ?? { revision: 0, input: new AbortController() };
    this.indices.set(files, state);
    return state;
  }

  private scheduleIndex(project: UnityProject, state: IndexState<T>): void {
    clearTimeout(state.timer);
    if (project.indexEnabled === false) {
      this.indexStatus(state, { projectRoot: project.root, state: "off", done: 0, total: null });
      return;
    }
    this.indexStatus(state, { projectRoot: project.root, state: "indexing", done: 0, total: null });
    state.timer = setTimeout(() => {
      state.timer = undefined;
      void this.projectIndex(project.root).catch((error: unknown) => this.reportIndexError(project, error));
    }, 400);
  }

  /** Check the disk and store the index once the buffers are saved, while the current snapshot keeps answering. */
  private scheduleStore(selected: Project): void {
    const { project, files } = selected;
    const state = this.indices.get(files);
    // An index already scheduled or running for a change reads the disk itself.
    if (!this.background || !state || state.timer || project.indexEnabled === false) return;
    state.timer = setTimeout(() => {
      state.timer = undefined;
      void (async () => {
        await state.active?.result;
        if (state.ready && !state.active && !state.timer && !this.disposed) await this.runIndex(selected, state);
      })().catch((error: unknown) => this.reportIndexError(project, error));
    }, 400);
  }

  private reportIndexError(project: UnityProject, error: unknown): void {
    this.indexing?.error?.(`Project index for ${project.root}: ${error instanceof Error ? error.message : String(error)}`);
  }

  private indexStatus(state: IndexState<T>, status: IndexStatus): void {
    const last = state.status;
    if (last?.state === status.state && last.done === status.done && last.total === status.total) return;
    state.status = status;
    this.indexing?.status?.(status, last?.state);
  }

  private projectAtRoot(root: string): Project | undefined {
    if (typeof root !== "string" || !path.isAbsolute(root)) return undefined;
    return this.projects.find(({ project }) => path.relative(project.root, root) === "");
  }

  private scopeOf({ project, files }: Project): IndexScope {
    const index = this.indices.get(files);
    const status = project.indexEnabled === false ? "off" : index?.status?.state ?? "indexing";
    return { files, root: project.root, status, signal: index?.ready?.cancel.signal };
  }

  indexScope(root: string): IndexScope | undefined {
    const project = this.projectAtRoot(root);
    return project && this.scopeOf(project);
  }

  indexScopes(): IndexScope[] {
    return this.projects.map((project) => this.scopeOf(project));
  }

  async searchIndex(scope: IndexScope, query: IndexQuery, signal: AbortSignal): Promise<IndexQueryResult | null> {
    const runner = this.indexing?.runner;
    if (!runner?.search || !scope.signal || this.disposed) return null;
    const input = AbortSignal.any([scope.signal, signal]);
    if (input.aborted) return null;
    try {
      const result = await runner.search(scope.root, query, input);
      return input.aborted ? null : result;
    } catch (error) {
      this.indexing?.error?.(`Project index search for ${scope.root}: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  }

  nameContext(uri: string, purpose?: "completion"): { scope: IndexScope; fileId: string } | null {
    if (!/\.(?:shader|cs)$/i.test(uri)) return null;
    const [located] = this.locate(uri, isProjectIndexFile);
    if (!located) return null;
    const scope = this.scopeOf(located);
    if (purpose === "completion" && scope.status !== "off") {
      // Only completion can use the last approved catalog with a live buffer.
      scope.signal = this.indices.get(located.files)?.input.signal;
    }
    return { scope, fileId: located.fileId };
  }

  /** Name diagnostics need a current snapshot. A lost worker also drops indexed hosts and include suggestions. */
  indexAffects(uri: string, { projectRoot, state }: IndexStatus): boolean {
    if (this.nameContext(uri)?.scope.root === projectRoot) return true;
    if (state !== "ready" && state !== "failed") return false;
    const [located] = this.locate(uri);
    return !!located && located.project.root === projectRoot &&
      (isShaderHeader(located.fileId) || (located.project.autoInclude !== false && !located.files.readOnly(located.fileId)));
  }

  /** Shared package files may affect another project's independent bindings. */
  hasSingleProjectFile(uri: string, root: string): boolean {
    if (!uri.startsWith("file:")) return false;
    const file = fileURLToPath(uri);
    const owners = this.projects.filter(({ files }) => files.fileIdOf(file) !== null);
    return owners.length === 1 && owners[0].project.root === root;
  }

  async suggestIncludes({ project, files, fileId, service, profile }: DocumentContext,
    query: Pick<AutoIncludeQuery, "positions" | "completion" | "visibleNames">, current: () => boolean, signal?: AbortSignal,
  ): Promise<IncludeSuggestion[]> {
    const runner = this.indexing?.runner;
    const index = this.indices.get(files);
    if (!runner?.search || !index || this.disposed || project.autoInclude === false || project.indexEnabled === false ||
      files.readOnly(fileId) || !current() || (!query.completion && !index.ready)) return [];
    const input = signal ? AbortSignal.any([signal, index.input.signal]) : index.input.signal;
    try {
      const result = await runner.search(project.root, {
        kind: "autoInclude", fileId, profile, openDocuments: service.snapshotOpenDocuments(), currentIndex: !!index.ready, ...query,
      }, input);
      return current() && !input.aborted && result?.kind === "autoInclude" ? result.suggestions : [];
    } catch (error) {
      this.indexing?.error?.(`Include search for ${fileId}: ${error instanceof Error ? error.message : String(error)}`);
      return [];
    }
  }

  /**
   * The host among the passes the last completed snapshot found the header in,
   * confirmed on the current files. Undefined: no snapshot can answer, or the
   * files changed since it and none of its passes includes the header now.
   */
  private async indexedHost(context: Located, keywords: readonly string[], current: () => boolean) {
    const { files, fileId, project, service } = context;
    const state = this.indices.get(files);
    while (state?.completed && current() && !this.disposed) {
      const { completed: { cancel: { signal }, hosts }, input, ready } = state;
      let pending = hosts.get(fileId);
      if (!pending) {
        const scope: IndexScope = { files, root: project.root, status: "ready", signal };
        pending = this.searchIndex(scope, { kind: "hosts", fileId }, signal)
          .then((result) => result?.kind === "hosts" ? result.candidates : null);
        hosts.set(fileId, pending);
      }
      const candidates = await pending;
      if (!current()) return undefined;
      if (signal.aborted) continue;
      if (candidates === null) {
        hosts.delete(fileId);
        return undefined;
      }
      const host = await service.confirmHost(fileId, candidates, keywords, current);
      if (!current()) return undefined;
      // An edit cancels the pass analyses it reaches, which then confirm nothing.
      if (state.input !== input) continue;
      return host ?? (ready ? null : undefined);
    }
    return undefined;
  }

  /**
   * Where an open document is analyzed: in the first project that holds it,
   * under the keywords of its rendering environment. Headers try the passes of
   * the last snapshot first, also while a change is being indexed, and then
   * the open shaders.
   */
  async documentContext(uri: string, current = () => true): Promise<DocumentContext | null> {
    const [located] = this.locate(uri);
    if (!located) return null;
    const { shaders, ...context } = located;
    const keywords = projectKeywords(context.project, context.fileId);
    if (!canUseHost(context.fileId)) return { ...context, profile: { keywords, host: null } };
    const indexed = isShaderHeader(context.fileId) ? await this.indexedHost(located, keywords, current) : undefined;
    const host = indexed === undefined ? await context.service.autoHost(context.fileId, [...shaders], current, keywords) : indexed;
    return current() ? { ...context, profile: { keywords, host } } : null;
  }

  /** Index one explicitly selected project, publishing only a completed and current snapshot. */
  async projectIndex(projectRoot: string, current = () => true): Promise<T | null> {
    if (!this.indexing || this.disposed || !current()) return null;
    const selected = this.projectAtRoot(projectRoot);
    if (!selected || selected.project.indexEnabled === false) return null;
    const state = this.indexState(selected.files);
    clearTimeout(state.timer);
    state.timer = undefined;
    const revision = state.revision;
    if (!state.active || state.active.cancel.signal.aborted) {
      state.ready?.cancel.abort();
      state.ready = undefined;
      this.indexStatus(state, { projectRoot: selected.project.root, state: "indexing", done: 0, total: null });
    }
    const index = await this.runIndex(selected, state);
    return current() && state.revision === revision && !this.disposed ? index : null;
  }

  /**
   * Share the current run or start one. A run that starts while a snapshot is
   * ready leaves it in use and reports nothing unless the files turn out to differ.
   */
  private runIndex({ project, files, service, assets }: Project, state: IndexState<T>): Promise<T | null> {
    if (state.active && !state.active.cancel.signal.aborted) return state.active.result;
    const { indexing } = this;
    if (!indexing) return Promise.resolve(null);
    const revision = state.revision;
    const cancel = new AbortController();
    const valid = () => !this.disposed && !cancel.signal.aborted && state.revision === revision;
    const result = Promise.resolve().then(() => valid() ? indexing.runner.run({
      project, platform: this.platform, openDocuments: service.snapshotOpenDocuments(), openAssets: new Map(assets),
    }, cancel.signal, valid, (progress) => {
      if (valid() && !state.ready) this.indexStatus(state, { projectRoot: project.root, ...progress });
    }) : null).then((index) => {
      if (!valid() || !state.status) return null;
      if (!index) {
        if (!state.ready) this.indexStatus(state, { ...state.status, state: "failed" });
        return null;
      }
      if (state.completed?.index !== index) {
        state.completed?.cancel.abort();
        state.completed = { index, cancel: new AbortController(), hosts: new Map() };
        if (state.ready) {
          state.ready.cancel.abort();
          state.ready = undefined;
          this.indexStatus(state, { ...state.status, state: "indexing" });
        }
      }
      state.ready ??= { cancel };
      this.indexStatus(state, { ...state.status, state: "ready" });
      return index;
    }, (error: unknown) => {
      if (!valid() || !state.status) return null;
      if (!state.ready) this.indexStatus(state, { ...state.status, state: "failed" });
      throw error;
    }).finally(() => {
      if (state.active?.cancel === cancel) state.active = undefined;
    });
    state.active = { cancel, result };
    return result;
  }

  /**
   * The file view of an open document (diagnostics, inactive code), with the
   * context it was analyzed in. What the analysis read is kept for
   * `reachedBy`. `reaches`: the other open documents it reads and its last
   * analysis did not, since the pass it ran in may now host them; none after
   * a first analysis, since opening a document reaches the headers it can
   * host. Null: the document is in no project.
   */
  async documentView(uri: string, current = () => true): Promise<{ context: DocumentContext; view: FileViewAnswer | null; reaches: string[] } | null> {
    const context = await this.documentContext(uri, current);
    if (!context || !current()) return null;
    const answer = await context.service.fileViewWithDependencies(context.fileId, context.profile, current);
    if (!current()) return null;
    const { view = null, read } = answer ?? {};
    const files = new Set(read?.files ?? [context.fileId]);
    const before = this.reads.get(uri)?.files;
    this.reads.set(uri, { service: context.service, fileId: context.fileId, files, candidates: new Set(read?.candidates) });
    const reaches = !before ? [] : [...this.reads]
      .filter(([document, other]) => document !== uri && other.service === context.service && files.has(other.fileId) && !before.has(other.fileId))
      .map(([document]) => document);
    return { context, view, reaches };
  }

  /**
   * The open documents whose analysis a change to the file at `uri` can
   * change, as their last views read: those that read it. For a .shader
   * (headers pick their host among the open shaders): every header when it
   * comes or goes, else the headers analyzed alone, which it may now host.
   * A path tried before a match can now shadow it, and a missing include
   * can now resolve. An edit that makes a shader include an open header
   * reaches the header only
   * through the shader's new view (`documentView`).
   */
  reachedBy(uri: string, presence: boolean): string[] {
    const reached = new Set<string>();
    for (const { service, fileId } of this.locate(uri)) {
      for (const [document, read] of this.reads) {
        if (read.service !== service) continue;
        const canHost = canUseHost(read.fileId);
        const hostless = canHost && ![...read.files].some(isShader);
        const host = isShader(fileId) && (presence ? canHost : hostless);
        if (read.files.has(fileId) || host || read.candidates.has(fileId)) reached.add(document);
      }
    }
    return [...reached];
  }

  /** What the analysis of an open document read. */
  async documentAnalysis(uri: string): Promise<DocumentAnalysis> {
    const context = await this.documentContext(uri);
    if (!context) return { fileId: null, files: [], unresolved: [] };
    const read = await context.service.unitFiles(context.fileId, context.profile);
    return { fileId: context.fileId, files: read?.files ?? [], unresolved: read?.unresolved ?? [] };
  }

  // The projects that hold a file:// URI of a shader source, with its file id in each.
  private locate(uri: string, accepts = isSourceFile): Located[] {
    if (!uri.startsWith("file:") || !accepts(uri)) return [];
    const filePath = fileURLToPath(uri);
    return this.projects.flatMap((project) => {
      const fileId = project.files.fileIdOf(filePath);
      return fileId ? [{ ...project, fileId }] : [];
    });
  }
}
