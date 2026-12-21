import type { IndexProgress, ProjectIndexSummary, UnityProject } from "../protocol";
import { diskProjectHost, isProjectIndexFile, isSourceFile, isUnityAssetInput, ProjectFiles } from "../project/project-files";
import { projectKeywords } from "../project/project-keywords";
import { buildProjectIndex, type ProjectIndex } from "./project-index";
import type { IndexQuery, IndexQueryResult } from "./index-search";

export type IndexJob = {
  project: UnityProject;
  platform: NodeJS.Platform;
  openDocuments: ReadonlyMap<string, string>;
  openAssets?: ReadonlyMap<string, string>;
};

export type ReportProgress = (progress: IndexProgress) => void;

export interface IndexRunner<T> {
  /** A worker exit also invalidates completed projects with no outstanding requests. */
  onSnapshotsLost?: (error: Error) => void;
  run(job: IndexJob, signal: AbortSignal, isCurrent: () => boolean, progress: ReportProgress): Promise<T | null>;
  search?(root: string, query: IndexQuery, signal: AbortSignal): Promise<IndexQueryResult | null>;
  dispose(): void;
}

export async function runIndexJob(
  job: IndexJob, previous: ProjectIndex | null, current: () => boolean, progress?: (done: number, total: number) => void,
): Promise<ProjectIndex | null> {
  const { project, platform, openDocuments, openAssets } = job;
  const files = new ProjectFiles(project, platform);
  const ids = await files.sourceFileIds(current, true, isProjectIndexFile);
  if (!current()) return null;
  return buildProjectIndex({
    projectRoot: project.root, fileIds: ids.filter(isSourceFile), assetIds: ids.filter(isUnityAssetInput),
    openDocuments, openAssets, host: diskProjectHost(files),
    editorVersion: project.editorVersion ?? undefined,
    keywordsFor: (fileId) => projectKeywords(project, fileId),
    current, previous, progress,
  });
}

export function indexSummary(index: ProjectIndex): ProjectIndexSummary {
  return { projectRoot: index.projectRoot, fileIds: [...index.files.keys()], unitCount: index.units.length,
    unreadableFiles: index.unreadableFiles };
}
