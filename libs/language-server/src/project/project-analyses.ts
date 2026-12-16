// One language service per Unity project, over the project's files on disk and
// the documents open in the editor. File ids are logical paths inside a
// project, so two projects' `Assets/...` are different files. A file two
// projects hold (a local package both use) is a document and a changed file in
// both; questions about it go to the first.
import { fileURLToPath } from "node:url";
import { LanguageService, type QueryProfile } from "@clerin/shader-engine/language-service/language-service";
import type { DocumentAnalysis, UnityProject } from "../protocol";
import { diskProjectHost, ProjectFiles } from "./project-files";

type Located = { service: LanguageService; fileId: string };

// No keywords and no chosen host pass until the project's rendering
// environment and the preview give them.
const DEFAULT_PROFILE: QueryProfile = { keywords: [], host: null };

export class ProjectAnalyses {
  private readonly projects: { files: ProjectFiles; service: LanguageService }[];

  constructor(projects: UnityProject[], platform: NodeJS.Platform) {
    this.projects = projects.map((project) => {
      const files = new ProjectFiles(project, platform);
      return { files, service: new LanguageService(diskProjectHost(files)) };
    });
  }

  /** Open or change a document. */
  setDocument(uri: string, text: string, version: number): void {
    for (const { service, fileId } of this.locate(uri)) service.setDocument(fileId, text, version);
  }

  /** Close a document: analyses read the file from the disk again. */
  closeDocument(uri: string): void {
    for (const { service, fileId } of this.locate(uri)) service.removeDocument(fileId);
  }

  /** A file changed on disk, was created or was deleted. */
  fileChanged(uri: string): void {
    for (const { service, fileId } of this.locate(uri)) service.hostFileChanged(fileId);
  }

  /** What the analysis of an open document read. */
  async documentAnalysis(uri: string): Promise<DocumentAnalysis> {
    const [located] = this.locate(uri);
    if (!located) return { fileId: null, files: [], unresolved: [] };
    const read = await located.service.unitFiles(located.fileId, DEFAULT_PROFILE);
    return { fileId: located.fileId, files: read?.files ?? [], unresolved: read?.unresolved ?? [] };
  }

  // The projects that hold a file:// URI, with its file id in each.
  private locate(uri: string): Located[] {
    if (!uri.startsWith("file:")) return [];
    const filePath = fileURLToPath(uri);
    return this.projects.flatMap(({ files, service }) => {
      const fileId = files.fileIdOf(filePath);
      return fileId ? [{ service, fileId }] : [];
    });
  }
}
