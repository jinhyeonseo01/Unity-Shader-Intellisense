// One language service per Unity project, over the project's files on disk and
// the documents open in the editor. File ids are logical paths inside a
// project, so two projects' `Assets/...` are different files. A file two
// projects hold (a local package both use) is a document and a changed file in
// both; questions about it go to the first.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LanguageService, type FileViewAnswer, type QueryProfile } from "@clerin/shader-engine/language-service/language-service";
import { UNDECLARED_KEYWORDS } from "@clerin/shader-engine/profile/keyword-catalog";
import { isWholeFileProgram } from "@clerin/shader-engine/unit/package-units";
import type { IndexRunner } from "../indexing/index-job";
import type { IndexedHost, IndexedHosts, IndexQuery, IndexQueryResult } from "../indexing/index-search";
import type { VariantResult, VariantTokens } from "../indexing/variant-check";
import type { AutoIncludeQuery, IncludeSuggestion } from "../indexing/auto-include";
import type { DocumentAnalysis, DocumentPlace, EnvironmentForm, HostChoices, HostPass, IndexStatus, MaterialSlot, ProjectUsage, ResourceUsage, UnityProject } from "../protocol";
import { environmentForm } from "./environment-form";
import { PreviewStore, type EnteredPass, type PreviewReach } from "./preview-store";
import { diskProjectHost, isProjectIndexFile, isShaderHeader, isSourceFile, normalizedSource, ProjectFiles } from "./project-files";
import { ShaderProfiles, type FindMaterial, type UnityState } from "./shader-profiles";

type Project = {
  project: UnityProject;
  files: ProjectFiles;
  service: LanguageService;
  profiles: ShaderProfiles;
  // Open shaders and whole-file programs can host a header while the project index is unavailable.
  shaders: Set<string>;
  assets: Map<string, string>;
};

type Located = Project & { fileId: string };

/**
 * An open document's project, its file id there, and the profile its questions
 * are answered under. `chosen`: whether the user picked the host of a header,
 * or `unavailable` when that pass does not include it now, or `entered` when
 * the host is what they came to the header from. `revision`: the preview's
 * when it was read.
 */
export type DocumentContext = Omit<Located, "shaders"> & { profile: QueryProfile; chosen: boolean | "unavailable" | "entered"; revision: number };

// Keep other paths tried separate: only files actually read can gain a host.
type Reads = { service: LanguageService; fileId: string; files: Set<string>; candidates: Set<string> };

type IndexState<T> = {
  revision: number;
  input: AbortController;
  status?: IndexStatus;
  ready?: { cancel: AbortController };
  // The last completed snapshot. Its host candidates outlive an edit, since
  // the language service confirms each of them against the current files.
  completed?: { index: T; cancel: AbortController; hosts: Map<string, Promise<IndexedHosts | null>> };
  timer?: ReturnType<typeof setTimeout>;
  active?: { cancel: AbortController; revision: number; result: Promise<T | null> };
};
const isShader = (fileId: string) => fileId.toLowerCase().endsWith(".shader");
/** Whether Unity compiles the file itself, so that a header can be analyzed in it. */
const isProgram = (fileId: string) => isShader(fileId) || isWholeFileProgram(fileId);
/** The text of the file's open document, null when it is not open. */
const openText = ({ service, assets, fileId }: Located) =>
  assets.get(fileId) ?? service.snapshotOpenDocuments().get(fileId) ?? null;
/** Whether a file can be analyzed in a program that includes it. */
const canUseHost = (fileId: string) => !/\.(?:shader|urtshader|raytrace)$/i.test(fileId);
export type IndexScope = {
  root: string;
  files: ProjectFiles;
  status: IndexStatus["state"];
  signal?: AbortSignal;
  /** Whether the names in C# strings are completed and checked. */
  csharp: boolean;
};
type ProjectIndexing<T> = {
  runner: IndexRunner<T>;
  status?: (status: IndexStatus, previous?: IndexStatus["state"]) => void;
  error?: (message: string) => void;
};

// Each has to be preprocessed under the previewed environment to know.
const MAX_POSSIBLE_HOSTS = 32;
export const DEFAULT_SERVER_CACHE_BYTES = 4 * 1024 ** 3;

export class ProjectAnalyses<T = unknown> {
  private readonly projects: Project[];
  private readonly platform: NodeJS.Platform;
  private readonly indexing?: ProjectIndexing<T>;
  private readonly preview: PreviewStore;
  private readonly indices = new Map<ProjectFiles, IndexState<T>>();
  private background = false;
  private disposed = false;
  // By document URI.
  private readonly reads = new Map<string, Reads>();
  private readonly entering = new Map<string, Promise<void>>();

  constructor(projects: UnityProject[], platform: NodeJS.Platform, cacheBudgetBytes = DEFAULT_SERVER_CACHE_BYTES, indexing?: ProjectIndexing<T>,
    preview = new PreviewStore(platform), unity?: UnityState,
  ) {
    this.platform = platform;
    this.preview = preview;
    this.indexing = indexing;
    if (indexing) indexing.runner.onSnapshotsLost = (error) => {
      if (this.disposed) return;
      for (const state of this.indices.values()) {
        state.completed?.cancel.abort();
        state.completed = undefined;
        if (!state.ready || !state.status) continue;
        state.ready.cancel.abort();
        state.ready = undefined;
        this.indexStatus(state, { ...state.status, state: "failed", error: error.message });
      }
      indexing.error?.(error.message);
    };
    const projectCacheBytes = Math.floor(cacheBudgetBytes / Math.max(1, projects.length));
    this.projects = projects.map((project) => {
      const files = new ProjectFiles(project, platform);
      const service = new LanguageService({ ...diskProjectHost(files), editorVersion: project.editorVersion ?? undefined }, projectCacheBytes);
      const profiles = new ShaderProfiles(project, preview, (shader) => service.snapshotOpenDocuments().get(shader) ?? files.readSourceSync(shader), platform, unity);
      return { project, files, service, profiles, shaders: new Set<string>(), assets: new Map<string, string>() };
    });
  }

  /** Open or change a document. */
  setDocument(uri: string, text: string, version: number): void {
    for (const located of this.locate(uri, isProjectIndexFile)) {
      const { project, files, service, profiles, fileId, shaders, assets } = located;
      profiles.fileChanged(fileId);
      const unchanged = this.indices.has(files) &&
        normalizedSource(openText(located) ?? files.readSourceSync(fileId)) === normalizedSource(text);
      if (isSourceFile(fileId)) {
        service.setDocument(fileId, text, version);
        if (isProgram(fileId)) shaders.add(fileId);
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
      const { project, files, service, profiles, fileId, shaders, assets } = located;
      profiles.fileChanged(fileId);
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
    for (const { project, files, service, profiles, fileId } of this.locate(uri, isProjectIndexFile)) {
      profiles.fileChanged(fileId);
      if (isSourceFile(fileId)) {
        service.hostFileChanged(fileId);
        this.indexing?.runner.fileChanged?.(project.root, fileId);
      }
      this.indexInputChanged(project, files);
    }
  }

  private indexInputChanged(project: UnityProject, files: ProjectFiles): void {
    const state = this.indices.get(files);
    if (!state) return;
    state.revision += 1;
    state.input.abort();
    state.input = new AbortController();
    // The first index takes long and goes on, or edits would keep it from ever
    // finishing: the next build starts from its snapshot.
    if (state.completed) state.active?.cancel.abort();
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
    // A first index that goes on keeps reporting its own progress.
    if (!state.active || state.active.cancel.signal.aborted) this.indexStatus(state, { projectRoot: project.root, state: "indexing", done: 0, total: null });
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
    return { files, root: project.root, status, signal: index?.ready?.cancel.signal, csharp: project.csharp !== false };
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
    const owners = this.holding(fileURLToPath(uri));
    return owners.length === 1 && owners[0].project.root === root;
  }

  async suggestIncludes({ project, files, fileId, service, profile }: DocumentContext,
    query: Pick<AutoIncludeQuery, "positions" | "completion">, current: () => boolean, signal?: AbortSignal,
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
   * Check a document, or for a header the passes that include it, under other
   * keywords than those shown, on the text that is open now. Null: the
   * project's index is not current, or the check was stopped.
   */
  async checkVariants({ project, files, fileId, service, profiles, profile }: DocumentContext, samples: boolean, signal: AbortSignal): Promise<VariantResult | null> {
    const runner = this.indexing?.runner;
    const index = this.indices.get(files);
    if (!runner?.search || !index?.ready || !index.completed || this.disposed) return null;
    const hosts: IndexedHost[] = [];
    if (isShaderHeader(fileId)) {
      const { host } = profile;
      const found = await this.hostCandidates(project, files, fileId, index.completed);
      if (signal.aborted) return null;
      if (host) hosts.push(host);
      hosts.push(...(found?.candidates ?? []).filter(({ shader, pass }) => shader !== host?.shader || pass?.subShader !== host.pass?.subShader || pass?.pass !== host.pass?.pass));
    }
    const tokens = new Map([...new Set(hosts.length ? hosts.map(({ shader }) => shader) : [fileId])].map((id): [string, VariantTokens] =>
      [id, { shown: profiles.keywords(id), ...profiles.otherKeywords(id) }]));
    const result = await runner.search(project.root, { kind: "variants", fileId, hosts, tokens, openDocuments: service.snapshotOpenDocuments(), samples }, signal);
    return !signal.aborted && result?.kind === "variants" ? result.report : null;
  }

  /**
   * The host among the passes the last completed snapshot found the header in,
   * confirmed on the current files. Undefined: no snapshot can answer, or the
   * files changed since it and none of its passes includes the header now.
   */
  private async indexedHost(context: Located, current: () => boolean) {
    const { files, fileId, project, service, profiles } = context;
    const state = this.indices.get(files);
    while (state?.completed && current() && !this.disposed) {
      const { completed: { cancel: { signal } }, input, ready } = state;
      const indexed = await this.hostCandidates(project, files, fileId, state.completed);
      if (!current()) return undefined;
      if (signal.aborted) continue;
      if (indexed === null) return undefined;
      const host = await service.confirmHost(fileId, indexed.candidates, (shader) => profiles.keywords(shader), current);
      if (!current()) return undefined;
      // An edit cancels the pass analyses it reaches, which then confirm nothing.
      if (state.input !== input) continue;
      return host ?? (ready ? null : undefined);
    }
    return undefined;
  }

  /** The passes a completed snapshot found the header in, in the index's order; null when it cannot answer. */
  private async hostCandidates(project: UnityProject, files: ProjectFiles, fileId: string,
    { cancel: { signal }, hosts }: NonNullable<IndexState<T>["completed"]>,
  ): Promise<IndexedHosts | null> {
    let pending = hosts.get(fileId);
    if (!pending) {
      const scope: IndexScope = { files, root: project.root, status: "ready", signal, csharp: project.csharp !== false };
      pending = this.searchIndex(scope, { kind: "hosts", fileId }, signal)
        .then((result) => result?.kind === "hosts" ? result : null);
      hosts.set(fileId, pending);
    }
    const found = await pending;
    if (found === null && hosts.get(fileId) === pending) hosts.delete(fileId);
    return found;
  }

  /**
   * The user moved to a document from another one. A header takes over the
   * shader and pass shown there; what asks about it meanwhile waits for them.
   */
  async enter(uri: string, from: DocumentPlace): Promise<void> {
    const [located] = this.locate(uri);
    if (!located || !isShaderHeader(located.fileId) || from.uri === uri) return;
    const { project: { root }, fileId } = located;
    // It asks for the other document's own state before it waits for anything,
    // so two headers entered from each other do not wait for each other.
    const work = this.passShown(from, root).catch(() => null).then((pass) => {
      if (this.entering.get(uri) !== work) return;
      this.entering.delete(uri);
      this.preview.enter(root, fileId, pass);
    });
    this.entering.set(uri, work);
    await work;
  }

  /** The shader and pass a place in a document of the project is shown in. */
  private async passShown({ uri, line }: DocumentPlace, root: string): Promise<EnteredPass | null> {
    const context = await this.documentContext(uri);
    if (!context || context.project.root !== root) return null;
    const { service, fileId, profile } = context;
    const host = isShader(fileId) ? { shader: fileId, pass: await service.passAt(fileId, line + 1, profile) }
      : isWholeFileProgram(fileId) ? { shader: fileId, pass: null } : profile.host;
    if (!host?.pass) return host && { shader: host.shader, pass: null, name: null };
    const { shader, pass: { subShader, pass } } = host;
    const name = (await service.programPasses(shader)).find((choice) => choice.subShader === subShader && choice.pass === pass)?.passName ?? null;
    return { shader, pass: { subShader, pass }, name };
  }

  /**
   * Where an open document is analyzed: in the first project that holds it. A
   * .shader has its own profile, and a header that of the shader that hosts
   * it: the pass the user chose, while it includes the header, else the one
   * the header was entered from, else one the last snapshot found (also while
   * a change is being indexed), else one of the programs that are open,
   * previewed, or under a previewed environment.
   */
  async documentContext(uri: string, current = () => true): Promise<DocumentContext | null> {
    const [located] = this.locate(uri);
    if (!located) return null;
    const { shaders, ...context } = located;
    const { fileId, service, profiles } = context;
    const entering = this.entering.get(uri);
    if (entering) await entering;
    const { revision } = this.preview;
    const keywordsOf = (shader: string) => profiles.keywords(shader);
    const chosen = await this.chosenPass(located);
    if (!canUseHost(fileId)) {
      const own = chosen?.shader === fileId ? chosen : null;
      return current() ? { ...context, profile: { keywords: keywordsOf(fileId), host: own }, chosen: own !== null, revision } : null;
    }
    let host = chosen && await service.confirmHost(fileId, [chosen], keywordsOf, current);
    let isChosen: DocumentContext["chosen"] = host ? true : this.chosenHost(located) ? "unavailable" : false;
    if (!host && current()) {
      host = await this.enteredHost(located, keywordsOf, current);
      if (host && !isChosen) isChosen = "entered";
    }
    if (!host && current()) {
      const indexed = isShaderHeader(fileId) ? await this.indexedHost(located, current) : undefined;
      if (!indexed && current()) {
        const others = new Set([...await this.previewedHosts(located), ...(indexed === undefined ? shaders : [])]);
        host = await service.autoHost(fileId, [...others], keywordsOf, current);
      } else host = indexed ?? null;
    }
    return current() ? { ...context, profile: { keywords: keywordsOf(host?.shader ?? fileId), host }, chosen: isChosen, revision } : null;
  }

  /** The shaders whose preview can turn on an include of the header that the index did not follow. */
  private async previewedHosts({ project, files, fileId, shaders }: Located): Promise<string[]> {
    const { environment, shaders: previewed } = this.preview.project(project.root);
    if (!environment) return Object.keys(previewed);
    const completed = this.indices.get(files)?.completed;
    const indexed = completed && isShaderHeader(fileId) ? await this.hostCandidates(project, files, fileId, completed) : null;
    return [...Object.keys(previewed), ...shaders, ...(indexed?.possible.slice(0, MAX_POSSIBLE_HOSTS) ?? [])];
  }

  private chosenHost({ project, fileId }: Located): HostPass | undefined {
    return this.preview.project(project.root).hosts[fileId];
  }

  /** The pass the user chose for the file, found by its name when an edit moved it. */
  private async chosenPass(located: Located): Promise<IndexedHost | null> {
    const chosen = this.chosenHost(located);
    return chosen ? this.passNow(located, chosen) : null;
  }

  /** The pass the header was entered from, else another pass of that shader; null when none includes it. */
  private async enteredHost(located: Located, keywordsOf: (shader: string) => Promise<string[]> | string[], current: () => boolean): Promise<IndexedHost | null> {
    const { project, fileId, service } = located;
    const entered = this.preview.enteredPass(project.root, fileId);
    if (!entered) return null;
    const { shader, pass, name } = entered;
    const same = pass && await this.passNow(located, { shader, ...pass, name });
    return (same && await service.confirmHost(fileId, [same], keywordsOf, current))
      ?? (current() ? service.autoHost(fileId, [shader], keywordsOf, current) : null);
  }

  private async passNow({ service }: Located, { shader, subShader, pass, name }: HostPass): Promise<IndexedHost | null> {
    const named = (await service.programPasses(shader)).filter(({ passName }) => passName === name);
    const found = named.find((choice) => choice.subShader === subShader && choice.pass === pass)
      ?? (name !== null && named.length === 1 ? named[0] : undefined);
    return found ? { shader, pass: { subShader: found.subShader, pass: found.pass } } : null;
  }

  /** The passes a header can be analyzed in, or a .shader's own, and the one in use. */
  async hostChoices(uri: string, current = () => true): Promise<Omit<HostChoices, "revision"> | null> {
    const [located] = this.locate(uri);
    const context = located && await this.documentContext(uri, current);
    if (!context || !current()) return null;
    const { project, files, fileId, service, profiles, shaders } = located;
    const { host } = context.profile;
    const choices: HostChoices["choices"] = [];
    if (isShader(fileId)) {
      for (const { subShader, pass, passName, label } of await service.programPasses(fileId)) {
        choices.push({ shader: fileId, subShader, pass, name: passName, label, line: null });
      }
      const active = host?.pass ?? (await service.analysisHost(fileId, context.profile) || null)?.active;
      const index = choices.findIndex(({ subShader, pass }) => subShader === active?.subShader && pass === active?.pass);
      return { choices, active: index < 0 ? null : index, auto: !context.chosen };
    }
    if (!canUseHost(fileId)) return { choices, active: null, auto: true };
    const completed = this.indices.get(files)?.completed;
    const indexed = completed && isShaderHeader(fileId) ? await this.hostCandidates(project, files, fileId, completed) : null;
    // The index's order first: the shaders of its first candidates.
    const candidates = new Set([...(host ? [host.shader] : []), ...(indexed?.candidates ?? []).map(({ shader }) => shader),
      ...shaders, ...await this.previewedHosts(located)]);
    for (const shader of candidates) {
      for (const { subShader, pass, passName, label, line } of await service.hostPasses(fileId, shader, profiles.keywords(shader), current)) {
        choices.push({ shader, subShader, pass, name: passName, label, line: line === null ? null : line - 1 });
      }
      if (!current()) return null;
    }
    const active = choices.findIndex(({ shader, subShader, pass }) => shader === host?.shader && subShader === host.pass?.subShader && pass === host.pass?.pass);
    return { choices, active: active < 0 ? null : active, auto: context.chosen !== true };
  }

  /** The open documents a preview change can reach. A shader's profile is also that of the headers it hosts. */
  previewReaches(uri: string, reach: PreviewReach): boolean {
    const [located] = this.locate(uri);
    if (!located) return false;
    if (!reach) return true;
    if (path.relative(located.project.root, reach.projectRoot) !== "") return false;
    return reach.file === null || located.fileId === reach.file || (isShader(reach.file) && canUseHost(located.fileId));
  }

  /** Whether the settings Unity's editor tells are others than before. */
  editorChanged(root: string): boolean {
    return this.projectAtRoot(root)?.profiles.editorChanged() ?? false;
  }

  /** The shaders whose material is another since the selection in the project's Unity editor changed. */
  selectionChanged(root: string): string[] {
    return this.projectAtRoot(root)?.profiles.selectionChanged() ?? [];
  }

  private finder(project: Project): FindMaterial {
    return async (guid, fileId) => {
      const scope = this.scopeOf(project);
      const result = scope.signal ? await this.searchIndex(scope, { kind: "material", guid, fileId }, scope.signal) : null;
      return result?.kind === "material" ? result.material : null;
    };
  }

  /** Look a material up before a shader's preview takes it. Null: the project has none like it. The result makes it known. */
  async findMaterial(root: string, shader: string, slot: MaterialSlot): Promise<(() => void) | null> {
    const project = this.projectAtRoot(root);
    return project ? await project.profiles.findMaterial(shader, slot, this.finder(project)) || null : null;
  }

  async shaderKeywords(root: string, shader: string): Promise<string[] | null> {
    const project = this.projectAtRoot(root);
    if (!project || !isShader(shader) || project.files.readSourceSync(shader) === null) return null;
    const { keywords } = await project.service.keywordContext(shader, { keywords: project.profiles.keywords(shader), host: null });
    return [...keywords, ...UNDECLARED_KEYWORDS];
  }

  async environmentForm(root: string, shader: string | null): Promise<EnvironmentForm | null> {
    const project = this.projectAtRoot(root);
    return project ? environmentForm(project.project, project.profiles, shader, this.preview.revision) : null;
  }

  // The materials a preview names are files of the project: a new index can
  // have changed, moved or lost them.
  private async refreshMaterials(project: Project): Promise<void> {
    const { changed, dropped } = await project.profiles.refreshMaterials(this.finder(project));
    if (!this.disposed && (changed || dropped.length)) this.preview.materialsChanged(project.project.root, dropped);
  }

  /** What the analyses and the index hold now, from counts they already keep. */
  resourceUsage(): Pick<ResourceUsage, "indexHeap" | "projects"> {
    const runner = this.indexing?.runner;
    return {
      indexHeap: runner?.heap?.() ?? null,
      projects: this.projects.map(({ project: { root }, service }): ProjectUsage => {
        const { bytes, budget } = service.cacheUsage();
        return { projectRoot: root, analysisCache: { bytes, limit: budget }, index: runner?.usage?.(root) ?? null };
      }),
    };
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
    // The first index, still running for the files before a change.
    while (state.active && !state.active.cancel.signal.aborted && state.active.revision !== revision) {
      await state.active.result.catch(() => undefined);
      if (this.disposed || state.revision !== revision) return null;
    }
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
  private runIndex(selected: Project, state: IndexState<T>): Promise<T | null> {
    const { project, service, assets } = selected;
    if (state.active && !state.active.cancel.signal.aborted) return state.active.result;
    const { indexing } = this;
    if (!indexing) return Promise.resolve(null);
    const revision = state.revision;
    const cancel = new AbortController();
    // A run that is not cancelled is of use to the next one, though a change made it out of date.
    const valid = () => !this.disposed && !cancel.signal.aborted;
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
      if (state.revision !== revision) return null;
      state.ready ??= { cancel };
      this.indexStatus(state, { ...state.status, state: "ready" });
      void this.refreshMaterials(selected);
      return index;
    }, (error: unknown) => {
      if (!valid() || !state.status) return null;
      if (!state.ready) this.indexStatus(state, { ...state.status, state: "failed", error: error instanceof Error ? error.message : String(error) });
      throw error;
    }).finally(() => {
      if (state.active?.cancel === cancel) state.active = undefined;
    });
    state.active = { cancel, revision, result };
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
   * change, as their last views read: those that read it. For a program
   * (headers pick their host among the open ones): every header when it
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
        const hostless = canHost && ![...read.files].some((id) => id !== read.fileId && isProgram(id));
        const host = isProgram(fileId) && (presence ? canHost : hostless);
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
    return this.holding(fileURLToPath(uri));
  }

  /** A folder outside a project can hold a local package of one: its files are the project's. */
  private holding(filePath: string): Located[] {
    const found = this.projects.flatMap((project) => {
      const fileId = project.files.fileIdOf(filePath);
      return fileId ? [{ ...project, fileId }] : [];
    });
    const inProjects = found.filter(({ project }) => !project.standalone);
    return inProjects.length ? inProjects : found;
  }
}
