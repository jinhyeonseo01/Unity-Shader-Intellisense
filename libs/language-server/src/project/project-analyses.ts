// One language service per Unity project, over the project's files on disk and
// the documents open in the editor. File ids are logical paths inside a
// project, so two projects' `Assets/...` are different files. A file two
// projects hold (a local package both use) is a document and a changed file in
// both; questions about it go to the first.
import { fileURLToPath } from "node:url";
import { LanguageService, type QueryProfile } from "@clerin/shader-engine/language-service/language-service";
import type { DocumentAnalysis, UnityProject } from "../protocol";
import { diskProjectHost, ProjectFiles } from "./project-files";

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

export class ProjectAnalyses {
  private readonly projects: Project[];

  constructor(projects: UnityProject[], platform: NodeJS.Platform) {
    this.projects = projects.map((project) => {
      const files = new ProjectFiles(project, platform);
      return { project, files, service: new LanguageService(diskProjectHost(files)), shaders: new Set<string>() };
    });
  }

  /** Open or change a document. */
  setDocument(uri: string, text: string, version: number): void {
    for (const { service, fileId, shaders } of this.locate(uri)) {
      service.setDocument(fileId, text, version);
      if (fileId.endsWith(".shader")) shaders.add(fileId);
    }
  }

  /** Close a document: analyses read the file from the disk again. */
  closeDocument(uri: string): void {
    for (const { service, fileId, shaders } of this.locate(uri)) {
      service.removeDocument(fileId);
      shaders.delete(fileId);
    }
  }

  /** A file changed on disk, was created or was deleted. */
  fileChanged(uri: string): void {
    for (const { service, fileId } of this.locate(uri)) service.hostFileChanged(fileId);
  }

  /**
   * Where an open document is analyzed: in the first project that holds it,
   * under no keywords until the project's rendering environment and the
   * preview give them. A header is analyzed in a pass of a .shader open
   * beside it that includes it, by the index's rule; until the project index
   * finds a header's hosts, these are the only ones known. Null: the document
   * is in no project.
   */
  async documentContext(uri: string): Promise<DocumentContext | null> {
    const [located] = this.locate(uri);
    if (!located) return null;
    const { shaders, ...context } = located;
    const host = context.fileId.endsWith(".shader") ? null : await context.service.autoHost(context.fileId, [...shaders]);
    return { ...context, profile: { keywords: [], host } };
  }

  /** What the analysis of an open document read. */
  async documentAnalysis(uri: string): Promise<DocumentAnalysis> {
    const context = await this.documentContext(uri);
    if (!context) return { fileId: null, files: [], unresolved: [] };
    const read = await context.service.unitFiles(context.fileId, context.profile);
    return { fileId: context.fileId, files: read?.files ?? [], unresolved: read?.unresolved ?? [] };
  }

  // The projects that hold a file:// URI, with its file id in each.
  private locate(uri: string): Located[] {
    if (!uri.startsWith("file:")) return [];
    const filePath = fileURLToPath(uri);
    return this.projects.flatMap((project) => {
      const fileId = project.files.fileIdOf(filePath);
      return fileId ? [{ ...project, fileId }] : [];
    });
  }
}
