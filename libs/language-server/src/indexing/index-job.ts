import type { IndexStatus, ProjectIndexSummary, UnityProject } from "../protocol";
import { diskProjectHost, ProjectFiles } from "../project/project-files";
import { projectKeywords } from "../project/project-keywords";
import { buildProjectIndex, type ProjectIndex } from "./project-index";
import type { IndexQuery, IndexQueryResult } from "./index-search";

export type IndexJob = {
  project: UnityProject;
  platform: NodeJS.Platform;
  openDocuments: ReadonlyMap<string, string>;
};

export type IndexProgress = Omit<IndexStatus, "projectRoot">;
export type ReportProgress = (progress: IndexProgress) => void;

export interface IndexRunner<T> {
  run(job: IndexJob, signal: AbortSignal, isCurrent: () => boolean, progress: ReportProgress): Promise<T | null>;
  search?(root: string, query: IndexQuery, signal: AbortSignal): Promise<IndexQueryResult | null>;
  dispose(): void;
}

export async function runIndexJob(
  job: IndexJob, previous: ProjectIndex | null, current: () => boolean, progress?: (done: number, total: number) => void,
): Promise<ProjectIndex | null> {
  const { project, platform, openDocuments } = job;
  const files = new ProjectFiles(project, platform);
  const fileIds = await files.sourceFileIds(current);
  if (!current()) return null;
  return buildProjectIndex({
    projectRoot: project.root, fileIds, openDocuments, host: diskProjectHost(files),
    editorVersion: project.editorVersion ?? undefined,
    keywordsFor: (fileId) => projectKeywords(project, fileId),
    current, previous, progress,
  });
}

export function indexSummary(index: ProjectIndex): ProjectIndexSummary {
  return { projectRoot: index.projectRoot, fileIds: [...index.files.keys()], unitCount: index.units.length,
    unreadableFiles: index.unreadableFiles };
}
