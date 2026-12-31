// One language service per Unity project, over the project's files on disk and
// the documents open in the editor. File ids are logical paths inside a
// project, so two projects' `Assets/...` are different files. A file two
// projects hold (a local package both use) is a document and a changed file in
// both; questions about it go to the first.
import path from "node:path";
import { LanguageService, type FileViewAnswer, type QueryProfile } from "@clerin/shader-engine/language-service/language-service";
import { UNDECLARED_KEYWORDS } from "@clerin/shader-engine/profile/keyword-catalog";
import { isShaderFile } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import { isProgram } from "@clerin/shader-engine/unit/file-kind";
import type { ViewPassChoice } from "@clerin/shader-engine/unit/package-units";
import { withDefines } from "@clerin/shader-engine/unit/unity-pass-unit";
import type { IndexQuery, IndexQueryResult } from "../indexing/index-search";
import type { IndexedHost } from "../indexing/project-index";
import type { VariantResult, VariantTokens } from "../indexing/variant-check";
import type { AutoIncludeQuery, IncludeSuggestion } from "../indexing/auto-include";
import {
  isShaderHeader, type DocumentAnalysis, type DocumentPlace, type EnvironmentForm, type HostChoices, type HostSource, type IncludeProgram, type IndexStatus,
  type MaterialSlot, type ProjectUsage, type ResourceUsage, type ShaderPass, type UnityProject,
} from "../protocol";
import { environmentForm } from "./environment-form";
import { fileUri } from "../features/positions";
import { documentPath, graphOfShader, GraphShaders, shaderOfGraph } from "./graph-shaders";
import { PreviewStore, type EnteredPass, type PreviewReach } from "./preview-store";
import { diskProjectHost, isProjectIndexFile, isSourceFile, normalizedSource, ProjectFiles } from "./project-files";
import { ProjectIndexing, type IndexingOptions, type IndexScope } from "./project-indexing";
import { canUseHost, sameHost, ShaderHosts } from "./shader-hosts";
import { isShaderGraph, isSubGraph } from "./shader-graph";
import { isUnityFile, looseFolderOf, projectOf, readLooseFolder, readUnopenedProject, type UnopenedFiles } from "./unopened-files";
import { ShaderProfiles, type UnityState } from "./shader-profiles";
import type { FindMaterial } from "./shader-materials";
import type { UnityBridge } from "./unity-bridge";
import { volumeProfileFiles } from "./volume-profiles";

type Project<T> = {
  project: UnityProject;
  files: ProjectFiles;
  service: LanguageService;
  profiles: ShaderProfiles;
  index: ProjectIndexing<T>;
  hosts: ShaderHosts;
  graphs: GraphShaders;
  /** The open programs, and by file the text of the open documents that are no shader source. */
  programs: Set<string>;
  assets: Map<string, string>;
};

type Located<T> = Project<T> & { fileId: string };

/**
 * An open document's project, its file id there, and the profile its questions
 * are answered under. `revision`: the preview's when it was read.
 */
export type DocumentContext = Pick<Located<unknown>, "project" | "files" | "service" | "profiles" | "hosts" | "fileId"> & {
  profile: QueryProfile; hostSource: HostSource; revision: number;
};

/** What a file was found to be in one context. `incomplete`: an include it reads, or one of theirs, was not found. */
export type AnalyzedView = { context: DocumentContext; view: FileViewAnswer | null; incomplete: boolean };

// Keep other paths tried separate: only files actually read can gain a host.
type Reads = { service: LanguageService; fileId: string; files: Set<string>; candidates: Set<string> };

/** The text of the file's open document, null when it is not open. */
const openText = ({ service, assets, fileId }: Located<unknown>) =>
  assets.get(fileId) ?? service.snapshotOpenDocuments().get(fileId) ?? null;

/** What a search cannot read from the disk as it is now: the open documents, and the shaders Unity made of graphs. */
const heldTexts = (files: ProjectFiles, service: LanguageService): ReadonlyMap<string, string> => new Map([...files.generated, ...service.snapshotOpenDocuments()]);

/** The most memory the analyses of one project take by default, and those of all projects together. */
export const PROJECT_CACHE_BYTES = 768 * 1024 ** 2;
const SERVER_CACHE_BYTES = 4 * 1024 ** 3;

export class ProjectAnalyses<T = unknown> {
  // Those of the workspace first, then the unopened ones, of which the inner answer for their files.
  private projects: Project<T>[];
  private readonly indexing?: IndexingOptions<T>;
  private readonly preview: PreviewStore;
  private readonly unity: UnityState | undefined;
  private disposed = false;
  // By document URI.
  private readonly reads = new Map<string, Reads>();
  private readonly entering = new Map<string, Promise<void>>();
  // The open shader files, by URI: whether each is left to other extensions.
  private readonly open = new Map<string, boolean>();
  private readonly build: (project: UnityProject) => Project<T>;
  private readonly unopened: UnopenedFiles | undefined;
  private started = false;

  /** `unopened`: how files outside the workspace are read; without it they are not analyzed. */
  constructor(projects: UnityProject[], platform: NodeJS.Platform, projectCacheBytes = PROJECT_CACHE_BYTES, indexing?: IndexingOptions<T>,
    preview = new PreviewStore(platform), unity?: UnityState & Pick<UnityBridge, "ask" | "importedGraphs">, graphChanged?: (projectRoot: string, graph: string) => void,
    unopened?: UnopenedFiles,
  ) {
    this.preview = preview;
    this.unity = unity;
    this.indexing = indexing;
    this.unopened = unopened;
    if (indexing) indexing.runner.onSnapshotsLost = (error) => {
      if (this.disposed) return;
      for (const { index } of this.projects) index.snapshotsLost(error);
      indexing.error?.(error.message);
    };
    const cacheBytes = Math.min(projectCacheBytes, Math.floor(SERVER_CACHE_BYTES / Math.max(1, projects.length)));
    this.build = (project) => {
      const files = new ProjectFiles(project, platform);
      const service = new LanguageService({ ...diskProjectHost(files), editorVersion: project.editorVersion ?? undefined }, cacheBytes);
      const profiles = new ShaderProfiles(project, preview, (shader) => service.snapshotOpenDocuments().get(shader) ?? files.readSourceSync(shader), platform, unity);
      const programs = new Set<string>();
      const assets = new Map<string, string>();
      const index = new ProjectIndexing({ project, files, service, assets }, platform, indexing, () => void this.refreshMaterials(built));
      const graphs = new GraphShaders({ root: project.root, files, service, unity, format: project.formatGenerated !== false, changed: (graph) => {
        profiles.materials.fileChanged(shaderOfGraph(graph));
        graphChanged?.(project.root, graph);
      } });
      const hosts = new ShaderHosts({ root: project.root, service, profiles, index, preview, graphs, open: programs });
      const built: Project<T> = { project, files, service, profiles, index, hosts, graphs, programs, assets };
      return built;
    };
    this.projects = projects.map(this.build);
  }

  /** The projects and folders of the workspace, and those read for open files outside of it. */
  unityProjects(): UnityProject[] {
    return this.projects.map(({ project }) => project);
  }

  /** Whether an open file is left to other extensions: nothing is said of it, though a shader can still include it. */
  leaves(uri: string): boolean {
    return this.open.get(uri) === true;
  }

  /** Decide again whether a file is Unity's, which its text tells too; whether that changed. Not at each key, or its features would come and go. */
  judgeAgain(uri: string, text: string, version: number): boolean {
    if (!this.open.has(uri) || this.isLeft(uri, text) === this.leaves(uri)) return false;
    this.open.delete(uri);
    this.setDocument(uri, text, version);
    this.dropUnopened();
    return true;
  }

  /** Decide what a file that is opened is analyzed with, if with anything. */
  private place(uri: string, text: string): void {
    const left = this.isLeft(uri, text);
    this.open.set(uri, left);
    if (uri.startsWith("file:") && !left) this.readUnopened(documentPath(uri)!);
  }

  private isLeft(uri: string, text: string): boolean {
    const filePath = documentPath(uri);
    if (filePath === null) return false;
    const found = this.holding(filePath).find(({ project }) => !project.unopened);
    const only = found ? found.project.standalone?.onlyUnityFiles : this.unopened?.options.onlyUnityFiles;
    return only === true && projectOf(filePath) === null && !isUnityFile(filePath, text);
  }

  private readUnopened(filePath: string): void {
    if (!this.unopened || this.holding(filePath).some(({ project }) => !project.unopened)) return;
    const root = projectOf(filePath);
    if (root !== null) {
      const known = this.projectAtRoot(root);
      const project = known ?? this.build(readUnopenedProject(root, this.unopened));
      // A project does not hold what is beside its Assets and packages.
      if (project.files.fileIdOf(filePath) !== null) {
        if (!known) this.add(project);
        return;
      }
    }
    // A file of a package or of the editor, reached from a file that is analyzed with it.
    if (this.holding(filePath).some(({ project, fileId }) => !fileId.startsWith(`${project.standalone?.fileRoot}/`))) return;
    const folder = looseFolderOf(filePath);
    if (!this.projectAtRoot(folder)) this.add(this.build(readLooseFolder(folder, this.unopened)));
  }

  private add(project: Project<T>): void {
    const depth = ({ project: { unopened, root } }: Project<T>) => unopened ? -root.length : -Infinity;
    this.projects = [...this.projects, project].sort((a, b) => (depth(a) === depth(b) ? 0 : depth(a) - depth(b)));
    if (this.started) project.index.start();
  }

  private dropUnopened(): void {
    const used = new Set([...this.open].flatMap(([uri, left]) => left ? [] : this.locate(uri).slice(0, 1).map(({ project }) => project)));
    const gone = this.projects.filter(({ project }) => project.unopened && !used.has(project));
    if (!gone.length) return;
    this.projects = this.projects.filter((project) => !gone.includes(project));
    for (const { project: { root: projectRoot }, index, graphs } of gone) {
      index.dispose();
      graphs.dispose();
      this.indexing?.status?.({ projectRoot, state: "off", done: 0, total: null });
    }
  }

  /** Open or change a document. */
  setDocument(uri: string, text: string, version: number): void {
    if (isSourceFile(uri) && !this.open.has(uri)) this.place(uri, text);
    for (const located of this.locate(uri, isProjectIndexFile)) {
      const { files, service, profiles, index, fileId, graphs, programs, assets } = located;
      const graph = graphOfShader(fileId);
      // Its document can be from before the projects were read again.
      if (graph) graphs.ready([graph]);
      profiles.materials.fileChanged(fileId);
      const unchanged = index.following &&
        normalizedSource(openText(located) ?? files.readSourceSync(fileId)) === normalizedSource(text);
      if (isSourceFile(fileId)) {
        service.setDocument(fileId, text, version);
        if (isProgram(fileId)) programs.add(fileId);
      } else {
        assets.set(fileId, normalizedSource(text)!);
      }
      if (!unchanged) index.inputChanged();
    }
  }

  /** Close a document: analyses read the file from the disk again. */
  closeDocument(uri: string): void {
    this.reads.delete(uri);
    for (const located of this.locate(uri, isProjectIndexFile)) {
      const { files, service, profiles, index, fileId, programs, assets } = located;
      profiles.materials.fileChanged(fileId);
      const unchanged = index.following &&
        normalizedSource(openText(located)) === normalizedSource(files.readSourceSync(fileId));
      if (isSourceFile(fileId)) {
        service.removeDocument(fileId);
        programs.delete(fileId);
      } else {
        assets.delete(fileId);
      }
      if (!unchanged) index.inputChanged();
    }
    if (this.open.delete(uri)) this.dropUnopened();
  }

  /** A saved overlay may now be persisted in the project index. */
  documentSaved(uri: string): void {
    for (const located of this.locate(uri, isProjectIndexFile)) located.index.saved();
  }

  /** A file changed on disk, was created or was deleted. */
  fileChanged(uri: string): void {
    for (const { project, service, profiles, index, graphs, fileId } of this.locate(uri, isProjectIndexFile)) {
      profiles.materials.fileChanged(fileId);
      if (isSourceFile(fileId)) {
        service.hostFileChanged(fileId);
        this.indexing?.runner.fileChanged?.(project.root, fileId);
      }
      if (isShaderGraph(fileId) || isSubGraph(fileId)) graphs.saved();
      index.inputChanged();
    }
  }

  /** The document of the shader Unity makes of a graph; null when no project holds the graph. */
  async graphDocument(uri: string): Promise<string | null> {
    const [located] = this.locate(uri);
    const graph = located && graphOfShader(located.fileId);
    return graph ? located.graphs.document(graph) : null;
  }

  /** Unity read assets of the project again. */
  unityImported(root: string): void {
    this.projectAtRoot(root)?.graphs.imported();
  }

  /** The connection to the Unity editor of a project is another one. */
  unityConnected(root: string): void {
    this.projectAtRoot(root)?.graphs.connectionChanged();
  }

  /** Whether the document at `uri` can be analyzed in the shader of a graph of the project. */
  graphReaches(uri: string, root: string): boolean {
    const [located] = this.locate(uri);
    return !!located && located.project.root === root && canUseHost(located.fileId);
  }

  /** The URI of the document of a graph's shader. */
  graphShaderUri(root: string, graph: string): string | null {
    const project = this.projectAtRoot(root);
    return project ? fileUri(project.files, shaderOfGraph(graph)) : null;
  }

  startIndexing(): void {
    this.started = true;
    for (const { index } of this.projects) index.start();
  }

  dispose(): void {
    this.disposed = true;
    for (const { index, graphs } of this.projects) {
      index.dispose();
      graphs.dispose();
    }
    this.indexing?.runner.dispose();
  }

  /** Index one explicitly selected project, publishing only a completed and current snapshot. */
  async projectIndex(projectRoot: string, current = () => true): Promise<T | null> {
    return await this.projectAtRoot(projectRoot)?.index.build(current) ?? null;
  }

  /** Index a project again without its cache file; the bytes that had, null for one that is not indexed. */
  rebuildIndex(projectRoot: string): number | null {
    return this.projectAtRoot(projectRoot)?.index.rebuild() ?? null;
  }

  /** Drop the analyses kept for the editor; their estimated size. */
  clearAnalyses(): number {
    const bytes = () => this.projects.reduce((sum, { service }) => sum + service.cacheUsage().bytes, 0);
    const before = bytes();
    for (const { service } of this.projects) service.clearCache();
    return before - bytes();
  }

  private projectAtRoot(root: string): Project<T> | undefined {
    if (typeof root !== "string" || !path.isAbsolute(root)) return undefined;
    return this.projects.find(({ project }) => path.relative(project.root, root) === "");
  }

  /** `last`: while a change is indexed, the index from before it answers, so its places can be some lines off. */
  indexScope(root: string, last = false): IndexScope | undefined {
    const index = this.projectAtRoot(root)?.index;
    const scope = index?.scope();
    if (last && scope && scope.status !== "off") {
      if (scope.status === "ready" && !scope.signal) scope.status = "indexing";
      scope.signal = index!.inputSignal;
    }
    return scope;
  }

  indexScopes(): IndexScope[] {
    return this.projects.map(({ index }) => index.scope());
  }

  async searchIndex(scope: IndexScope, query: IndexQuery, signal: AbortSignal): Promise<IndexQueryResult | null> {
    return await this.projectAtRoot(scope.root)?.index.search(scope.signal, query, signal) ?? null;
  }

  /** `unityNames`: the shaders the project's Unity editor knows without a source file. */
  nameContext(uri: string, purpose?: "completion"): { scope: IndexScope; project: UnityProject; fileId: string; unityNames: readonly string[] } | null {
    if (!/\.(?:shader|cs)$/i.test(uri)) return null;
    const [located] = this.locate(uri, isProjectIndexFile);
    if (!located) return null;
    const scope = located.index.scope();
    if (purpose === "completion" && scope.status !== "off") {
      // Only completion can use the last approved catalog with a live buffer.
      scope.signal = located.index.inputSignal;
    }
    return { scope, project: located.project, fileId: located.fileId, unityNames: this.unity?.shaderNames(scope.root) ?? [] };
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
    const filePath = documentPath(uri);
    if (filePath === null) return false;
    const owners = this.holding(filePath);
    return owners.length === 1 && owners[0].project.root === root;
  }

  async suggestIncludes({ project, files, fileId, service, profile }: DocumentContext,
    query: Pick<AutoIncludeQuery, "positions" | "completion" | "untried" | "picked">, current: () => boolean, signal?: AbortSignal,
  ): Promise<IncludeSuggestion[]> {
    const runner = this.indexing?.runner;
    const index = this.projectAtRoot(project.root)?.index;
    if (!runner?.search || !index?.inputSignal || this.disposed || project.autoInclude === false || project.indexEnabled === false ||
      files.readOnly(fileId) || !current() || (!query.completion && !index.current)) return [];
    const input = signal ? AbortSignal.any([signal, index.inputSignal]) : index.inputSignal;
    try {
      const result = await runner.search(project.root, {
        kind: "autoInclude", fileId, profile, openDocuments: heldTexts(files, service), currentIndex: index.current, ...query,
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
    const index = this.projectAtRoot(project.root)?.index;
    if (!runner?.search || !index?.current || this.disposed) return null;
    const hosts: IndexedHost[] = [];
    if (isShaderHeader(fileId)) {
      const { host } = profile;
      const found = await index.hosts(fileId);
      if (signal.aborted) return null;
      // Unity compiles no pass that is only assumed to include it.
      if (host && !host.assumed) hosts.push(host);
      hosts.push(...(found?.candidates ?? []).filter((candidate) => !sameHost(candidate, host)));
    }
    const tokens = new Map([...new Set(hosts.length ? hosts.map(({ shader }) => shader) : [fileId])].map((id): [string, VariantTokens] =>
      [id, { shown: profiles.keywords(id), ...profiles.otherKeywords(id) }]));
    const result = await runner.search(project.root, { kind: "variants", fileId, hosts, tokens, openDocuments: heldTexts(files, service), samples }, signal);
    return !signal.aborted && result?.kind === "variants" ? result.report : null;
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
    return this.projectAtRoot(root)!.hosts.passShown(context.fileId, line, context.profile);
  }

  /**
   * Where an open document is analyzed: in the first project that holds it. A
   * .shader has its own profile, and a header that of the shader that hosts
   * it (`ShaderHosts.hostOf`). Null for a file that is left to other extensions.
   */
  async documentContext(uri: string, current = () => true): Promise<DocumentContext | null> {
    if (this.leaves(uri)) return null;
    const [located] = this.locate(uri);
    if (!located) return null;
    const { project, files, service, profiles, hosts, fileId } = located;
    const entering = this.entering.get(uri);
    if (entering) await entering;
    const { revision } = this.preview;
    const { host, source: hostSource } = await hosts.hostOf(fileId, current);
    if (!current()) return null;
    const keywords = withDefines(profiles.keywords(host?.shader ?? fileId), profiles.defines(fileId));
    return { project, files, service, profiles, hosts, fileId, profile: { keywords, host }, hostSource, revision };
  }

  /** A program of the project by itself, open or not, under its shader's keywords; null when it is gone. */
  async programContext(root: string, { shader, pass }: IncludeProgram): Promise<DocumentContext | null> {
    const found = this.projectAtRoot(root);
    if (!found || !isProgram(shader) || (!found.service.snapshotOpenDocuments().has(shader) && found.files.readSourceSync(shader) === null)) return null;
    const { project, files, service, profiles, hosts } = found;
    const host = pass && await hosts.passNow(pass);
    if (pass && !host) return null;
    return { project, files, service, profiles, hosts, fileId: shader, profile: { keywords: profiles.keywords(shader), host }, hostSource: "chosen", revision: this.preview.revision };
  }

  /** The line (1-based) of the shader whose include brings the file into the pass, as `isPass` tells it; without one, into the shader's program. */
  async lineBringing(root: string, shader: string, isPass: ((pass: ViewPassChoice) => boolean) | null, keywords: readonly string[], target: string): Promise<number | null> {
    const service = this.projectAtRoot(root)?.service;
    const pass = isPass && (await service?.programPasses(shader))?.find(isPass);
    return !service || pass === undefined ? null : service.lineBringing({ shader, pass }, keywords, target);
  }

  /** The passes a header can be analyzed in, or a .shader's own, and the one in use. */
  async hostChoices(uri: string, current = () => true): Promise<Omit<HostChoices, "revision"> | null> {
    const [located] = this.locate(uri);
    const context = located && await this.documentContext(uri, current);
    return context && current() ? located.hosts.choices(context.fileId, context.profile, context.hostSource, current) : null;
  }

  async shaderPasses(root: string, shader: string): Promise<ShaderPass[]> {
    return isShaderFile(shader) ? await this.projectAtRoot(root)?.hosts.shaderPasses(shader) ?? [] : [];
  }

  /** The open documents a preview change can reach. A shader's profile is also that of the headers it hosts. */
  previewReaches(uri: string, reach: PreviewReach): boolean {
    const [located] = this.locate(uri);
    if (!located) return false;
    if (!reach) return true;
    if (path.relative(located.project.root, reach.projectRoot) !== "") return false;
    return reach.file === null || located.fileId === reach.file || (isProgram(reach.file) && canUseHost(located.fileId));
  }

  /** Whether the settings Unity's editor tells are others than before. */
  editorChanged(root: string): boolean {
    return this.projectAtRoot(root)?.profiles.editorChanged() ?? false;
  }

  /** The shaders whose material is another since the selection in the project's Unity editor changed. */
  selectionChanged(root: string): string[] {
    return this.projectAtRoot(root)?.profiles.materials.selectionChanged() ?? [];
  }

  private finder({ index }: Project<T>): FindMaterial {
    return async (guid, fileId) => {
      const { signal } = index.scope();
      const result = signal ? await index.search(signal, { kind: "material", guid, fileId }, signal) : null;
      return result?.kind === "material" ? result.material : null;
    };
  }

  /** Look a material up before a shader's preview takes it. Null: the project has none like it. The result makes it known. */
  async findMaterial(root: string, shader: string, slot: MaterialSlot): Promise<(() => void) | null> {
    const project = this.projectAtRoot(root);
    return project ? await project.profiles.materials.findMaterial(shader, slot, this.finder(project)) || null : null;
  }

  /** The keywords a shader's preview can turn on: those it declares, and those Unity sets without a pragma. Null: the project has no such shader. */
  async shaderKeywords(root: string, shader: string): Promise<string[] | null> {
    const project = this.projectAtRoot(root);
    if (!project || !isShaderFile(shader) || project.files.readSourceSync(shader) === null) return null;
    const { keywords } = await project.service.keywordContext(shader, { keywords: project.profiles.keywords(shader), host: null });
    return [...keywords, ...UNDECLARED_KEYWORDS];
  }

  async environmentForm(root: string): Promise<EnvironmentForm | null> {
    const project = this.projectAtRoot(root);
    return project ? environmentForm(project.project, project.profiles, this.preview.revision) : null;
  }

  /** The Volume Profiles of the project at the root; none for a folder outside a project. */
  async volumeProfiles(root: string): Promise<string[]> {
    const project = this.projectAtRoot(root)?.project;
    return project && !project.standalone ? volumeProfileFiles(project.root) : [];
  }

  // The materials a preview names are files of the project: a new index can
  // have changed, moved or lost them.
  private async refreshMaterials(project: Project<T>): Promise<void> {
    const { changed, dropped } = await project.profiles.materials.refreshMaterials(this.finder(project));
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

  /**
   * The file view of an open document (diagnostics, inactive code), with the
   * context it was analyzed in. What the analysis read is kept for
   * `reachedBy`. `reaches`: the other open documents it reads and its last
   * analysis did not, since the pass it ran in may now host them; none after
   * a first analysis, since opening a document reaches the headers it can
   * host. Null: the document is in no project.
   */
  async documentView(uri: string, current = () => true): Promise<(AnalyzedView & { reaches: string[] }) | null> {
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
    return { context, view, incomplete: !!read?.unresolved.length, reaches };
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

  // The projects that hold the URI of a shader source, with its file id in each.
  private locate(uri: string, accepts = isSourceFile): Located<T>[] {
    const filePath = accepts(uri) ? documentPath(uri) : null;
    return filePath === null ? [] : this.holding(filePath);
  }

  /** A folder outside a project can hold a local package of one: its files are the project's. What the workspace holds is no unopened one's. */
  private holding(filePath: string): Located<T>[] {
    const found = this.projects.flatMap((project) => {
      const fileId = project.files.fileIdOf(filePath);
      return fileId ? [{ ...project, fileId }] : [];
    });
    const opened = found.filter(({ project }) => !project.unopened);
    const all = opened.length ? opened : found;
    const inProjects = all.filter(({ project }) => !project.standalone);
    return inProjects.length ? inProjects : all;
  }
}
