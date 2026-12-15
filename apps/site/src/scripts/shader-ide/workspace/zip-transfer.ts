import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import type { WorkspaceImportExtensionCandidate } from "./file-prompts";

export type WorkspaceZipSourceFile = {
  path: string;
  source: string;
};

export type WorkspaceZipCandidate = WorkspaceImportExtensionCandidate & {
  zipPath: string;
  workspacePath: string;
  source: string;
};

export function buildWorkspaceZipBytes(
  files: ReadonlyArray<WorkspaceZipSourceFile>,
  toZipPath: (workspacePath: string) => string,
): Uint8Array {
  const entries: Record<string, Uint8Array> = {};
  for (const file of files) {
    const zipPath = toZipPath(file.path);
    entries[zipPath] = strToU8(String(file.source || ""));
  }
  const zipped = zipSync(entries, { level: 6 });
  // Use a fresh ArrayBuffer-backed view for Blob compatibility across TS DOM lib versions.
  const stable = new Uint8Array(zipped.length);
  stable.set(zipped);
  return stable;
}

export function tryReadWorkspaceZipArchive(bytes: Uint8Array): {
  ok: boolean;
  archive?: Record<string, Uint8Array>;
  error?: string;
} {
  try {
    const archive = unzipSync(bytes) as Record<string, Uint8Array>;
    return { ok: true, archive };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, error: message };
  }
}

// Decode + normalize readable zip entries once so workspace import flow can focus on
// mutation/sync logic and keep IO parsing concerns out of bootstrap.
export function collectWorkspaceZipCandidates(options: {
  archive: Record<string, Uint8Array>;
  importExtensions: ReadonlySet<string>;
  normalizeZipEntryPath: (path: string) => string;
  getPathExtension: (path: string) => string;
  toWorkspaceImportPath: (zipPath: string) => string | null;
}): WorkspaceZipCandidate[] {
  const candidates: WorkspaceZipCandidate[] = [];
  for (const [zipPath, content] of Object.entries(options.archive)) {
    const normalizedZipPath = options.normalizeZipEntryPath(zipPath);
    if (!normalizedZipPath || normalizedZipPath.endsWith("/")) continue;

    const extension = options.getPathExtension(normalizedZipPath);
    if (!options.importExtensions.has(extension)) continue;

    const workspacePath = options.toWorkspaceImportPath(normalizedZipPath);
    if (!workspacePath) continue;

    let source = "";
    try {
      source = strFromU8(content);
    } catch {
      continue;
    }
    candidates.push({
      zipPath: normalizedZipPath,
      workspacePath,
      extension,
      source,
    });
  }
  return candidates;
}
