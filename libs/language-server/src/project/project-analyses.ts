// One language service per Unity project, over the project's files on disk and
// the documents open in the editor. File ids are logical paths inside a
// project, so two projects' `Assets/...` are different files. A file two
// projects hold (a local package both use) is a document and a changed file in
// both; questions about it go to the first.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LanguageService, type FileViewAnswer, type QueryProfile } from "@clerin/shader-engine/language-service/language-service";
import { HARDWARE_RAY_TRACING_PROFILE } from "@clerin/shader-engine/unit/unified-ray-tracing";
import { buildProjectIndex, type ProjectIndex } from "../indexing/project-index";
import type { DocumentAnalysis, UnityProject } from "../protocol";
import { diskProjectHost, isSourceFile, ProjectFiles } from "./project-files";

type Project = {
  project: UnityProject;
  files: ProjectFiles;
  service: LanguageService;
  // The .shader files open as documents: the hosts a header can be analyzed in.
  shaders: Set<string>;
};

type Located = Project & { fileId: string };

/** An open document's project, its file id there, and the profile its questions are answered under. */
export type DocumentContext = Omit<Located, "shaders"> & { profile: QueryProfile };

// Keep other paths tried separate: only files actually read can gain a host.
type Reads = { service: LanguageService; fileId: string; files: Set<string>; candidates: Set<string> };

type IndexState = { revision: number; requested: number; published: number; completed: ProjectIndex | null };

export const DEFAULT_SERVER_CACHE_BYTES = 4 * 1024 ** 3;

function projectKeywords(project: UnityProject, fileId: string): string[] {
  const keywords = project.rendering.keywords;
  return fileId.toLowerCase().endsWith(".urtshader") && project.unifiedRayTracingBackend === "hardware"
    ? [...keywords, HARDWARE_RAY_TRACING_PROFILE] : keywords;
}

export class ProjectAnalyses {
  private readonly projects: Project[];
  private readonly indices = new Map<ProjectFiles, IndexState>();
  // By document URI.
  private readonly reads = new Map<string, Reads>();

  constructor(projects: UnityProject[], platform: NodeJS.Platform, cacheBudgetBytes = DEFAULT_SERVER_CACHE_BYTES) {
    const projectCacheBytes = Math.floor(cacheBudgetBytes / Math.max(1, projects.length));
    this.projects = projects.map((project) => {
      const files = new ProjectFiles(project, platform);
      const service = new LanguageService({ ...diskProjectHost(files), editorVersion: project.editorVersion ?? undefined }, projectCacheBytes);
      return { project, files, service, shaders: new Set<string>() };
    });
  }

  /** Open or change a document. */
  setDocument(uri: string, text: string, version: number): void {
    for (const { files, service, fileId, shaders } of this.locate(uri)) {
      service.setDocument(fileId, text, version);
      if (fileId.endsWith(".shader")) shaders.add(fileId);
      this.indexInputChanged(files);
    }
  }

  /** Close a document: analyses read the file from the disk again. */
  closeDocument(uri: string): void {
    this.reads.delete(uri);
    for (const { files, service, fileId, shaders } of this.locate(uri)) {
      service.removeDocument(fileId);
      shaders.delete(fileId);
      this.indexInputChanged(files);
    }
  }

  /** A file changed on disk, was created or was deleted. */
  fileChanged(uri: string): void {
    for (const { files, service, fileId } of this.locate(uri)) {
      service.hostFileChanged(fileId);
      this.indexInputChanged(files);
    }
  }

  private indexInputChanged(files: ProjectFiles): void {
    const state = this.indices.get(files);
    if (state) state.revision += 1;
  }

  /**
   * Where an open document is analyzed: in the first project that holds it,
   * under the keywords of the project's rendering environment. A header is
   * analyzed in a pass of a .shader open beside it that includes it, by the
   * index's rule; until the project index finds a header's hosts, these are
   * the only ones known. Null: the document is in no project.
   */
  async documentContext(uri: string, current = () => true): Promise<DocumentContext | null> {
    const [located] = this.locate(uri);
    if (!located) return null;
    const { shaders, ...context } = located;
    const program = /\.(?:shader|urtshader|raytrace)$/i.test(context.fileId);
    const host = program ? null : await context.service.autoHost(context.fileId, [...shaders], current);
    return { ...context, profile: { keywords: projectKeywords(context.project, context.fileId), host } };
  }

  /** Index one explicitly selected project, publishing only a completed and current snapshot. */
  async projectIndex(projectRoot: string, current = () => true): Promise<ProjectIndex | null> {
    if (typeof projectRoot !== "string" || !path.isAbsolute(projectRoot) || !current()) return null;
    const selected = this.projects.find(({ project }) => path.relative(project.root, projectRoot) === "");
    if (!selected) return null;
    const { project, files, service } = selected;
    const state = this.indices.get(files) ?? { revision: 0, requested: 0, published: 0, completed: null };
    this.indices.set(files, state);
    const { revision, completed: previous } = state;
    const request = ++state.requested;
    const canPublish = () => current() && state.revision === revision && state.published <= request;
    const openDocuments = service.snapshotOpenDocuments();
    const fileIds = await files.sourceFileIds(canPublish);
    if (!canPublish()) return null;
    const index = await buildProjectIndex({
      projectRoot: project.root,
      fileIds,
      openDocuments,
      host: diskProjectHost(files),
      editorVersion: project.editorVersion ?? undefined,
      keywordsFor: (fileId) => projectKeywords(project, fileId),
      current: canPublish,
      previous,
    });
    if (!index || !canPublish()) return null;
    state.completed = index;
    state.published = request;
    return index;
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
        const header = !read.fileId.endsWith(".shader");
        const hostless = header && ![...read.files].some((file) => file.endsWith(".shader"));
        const host = fileId.endsWith(".shader") && (presence ? header : hostless);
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
  private locate(uri: string): Located[] {
    if (!uri.startsWith("file:") || !isSourceFile(uri)) return [];
    const filePath = fileURLToPath(uri);
    return this.projects.flatMap((project) => {
      const fileId = project.files.fileIdOf(filePath);
      return fileId ? [{ ...project, fileId }] : [];
    });
  }
}
