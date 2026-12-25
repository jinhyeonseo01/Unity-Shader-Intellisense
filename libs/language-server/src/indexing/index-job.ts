import type { IndexProgress, IndexUsage, ProjectIndexSummary, ResourceUsage, UnityProject } from "../protocol";
import { diskProjectHost, isProjectIndexFile, isSourceFile, isUnityAssetInput, ProjectFiles } from "../project/project-files";
import { indexKeywords } from "../project/material-defaults";
import { buildProjectIndex, type ProjectIndex } from "./project-index";
import type { IndexQuery, IndexQueryResult } from "./index-search";

export type IndexJob = {
  project: UnityProject;
  platform: NodeJS.Platform;
  openDocuments: ReadonlyMap<string, string>;
  openAssets?: ReadonlyMap<string, string>;
  /** Take nothing over from an earlier index. */
  fresh?: boolean;
};

export type ReportProgress = (progress: IndexProgress) => void;

export interface IndexRunner<T> {
  /** A worker exit also invalidates completed projects with no outstanding requests. */
  onSnapshotsLost?: (error: Error) => void;
  run(job: IndexJob, signal: AbortSignal, isCurrent: () => boolean, progress: ReportProgress): Promise<T | null>;
  /** A file changed on disk, which searches that keep sources have to read again. */
  fileChanged?(root: string, fileId: string): void;
  search?(root: string, query: IndexQuery, signal: AbortSignal): Promise<IndexQueryResult | null>;
  /** What the last completed build of a project tells of itself; null before the first one. */
  usage?(root: string): IndexUsage | null;
  heap?(): ResourceUsage["indexHeap"];
  /** Delete the cache file of a project; the bytes it had. */
  deleteCache?(root: string, platform: NodeJS.Platform): number;
  dispose(): void;
}

export async function runIndexJob(
  job: IndexJob, previous: ProjectIndex | null, current: () => boolean, progress?: (done: number, total: number) => void,
  yieldAnalysis?: () => Promise<void>,
): Promise<ProjectIndex | null> {
  const { project, platform, openDocuments, openAssets } = job;
  const files = new ProjectFiles(project, platform);
  const ids = await files.sourceFileIds(current, true, isProjectIndexFile);
  if (!current()) return null;
  return buildProjectIndex({
    projectRoot: project.root, fileIds: ids.filter(isSourceFile), assetIds: ids.filter(isUnityAssetInput),
    openDocuments, openAssets, host: { ...diskProjectHost(files), ...(yieldAnalysis ? { yieldAnalysis } : {}) },
    stamp: (id) => files.stamp(id),
    editorVersion: project.editorVersion ?? undefined,
    keywordsFor: (file) => indexKeywords(project, file),
    current, previous, progress,
  });
}

/** What a finished build tells of itself; the server adds what it published. */
export type BuildUsage = Omit<IndexUsage, "completedAt" | "file">;

/** What a build took and reused. `restored`: the index it started from came from the cache file. */
export function buildUsage(index: ProjectIndex, previous: ProjectIndex | null, restored: boolean): BuildUsage {
  const before = new Set(previous?.units);
  return {
    sourceFiles: index.observations.inventory.size, assetFiles: index.observations.assets.size, unreadableFiles: index.unreadableFiles.length,
    units: index.units.length, reusedUnits: index.units.filter((unit) => before.has(unit)).length,
    origin: restored ? "restored" : "rebuilt",
  };
}

export function indexSummary(index: ProjectIndex): ProjectIndexSummary {
  return { projectRoot: index.projectRoot, fileIds: [...index.files.keys()], unitCount: index.units.length,
    unreadableFiles: index.unreadableFiles };
}
