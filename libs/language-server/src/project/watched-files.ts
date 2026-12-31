// The files whose changes on disk the client reports, and what a change to a
// folder means for them: a client tells of a folder that was renamed or deleted
// alone, not of the files that were in it.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { FileChangeType, WatchKind, type FileEvent, type FileSystemWatcher } from "vscode-languageserver/node";
import { pathKey } from "./path-key";
import { isProjectIndexFile, SOURCE_EXTENSIONS } from "./project-files";

const isAsset = (uriOrPath: string) => /\.asset$/i.test(uriOrPath);
const isProjectFile = (uriOrPath: string) =>
  /[\\/](?:ProjectSettings[\\/]ProjectVersion\.txt|Packages[\\/](?:manifest|packages-lock)\.json|Library[\\/]PackageCache[\\/][^\\/]+[\\/]package\.json)$/.test(uriOrPath);

/** The folders of a project whose own changes are watched too. */
const FOLDERS = ["Assets", "Packages"];

// The files whose change can change a project come first: its version, what it
// asks for, what Unity resolved, the packages Unity unpacks after a fresh
// clone, and the assets its rendering environment is read from. Unity writes
// many other assets, so a change to an asset counts only if a project read it.
export const WATCHERS: FileSystemWatcher[] = [
  "**/ProjectSettings/ProjectVersion.txt",
  "**/Packages/manifest.json",
  "**/Packages/packages-lock.json",
  "**/Library/PackageCache/*/package.json",
  "**/*.asset",
  `**/*.{${SOURCE_EXTENSIONS.join(",")},cs,mat,shadergraph,shadersubgraph}`,
  "**/*.{shader,shadergraph,shadersubgraph,mat,hlsl,cginc}.meta",
  "**/Temp/shader-stripping.json",
].map((globPattern): FileSystemWatcher => ({ globPattern })).concat({
  // Unity deletes the whole folder when it quits.
  globPattern: "**/Temp", kind: WatchKind.Delete,
}, {
  // No glob takes folders alone: this one also tells of files nobody reads.
  globPattern: `**/{${FOLDERS.join(",")}}/**`, kind: WatchKind.Create | WatchKind.Delete,
});

/** Whether a change to the file itself matters. */
export const isWatchedFile = (uriOrPath: string) => isProjectIndexFile(uriOrPath) || isAsset(uriOrPath) || isProjectFile(uriOrPath);

/** The files in the folder, and in those in it, whose change matters. */
export async function filesBelow(folder: string): Promise<string[]> {
  const files: string[] = [];
  const pending = [folder];
  while (pending.length) {
    const directory = pending.pop()!;
    // What was reported as created can be a file, or be gone again.
    for (const entry of await fs.promises.readdir(directory, { withFileTypes: true }).catch(() => [])) {
      const at = path.join(directory, entry.name);
      if (entry.isDirectory()) pending.push(at);
      else if (entry.isFile() && isWatchedFile(at)) files.push(at);
    }
  }
  return files;
}

/** Knows which files the folders of the projects hold, to tell of them when a folder comes or goes. */
export class WatchedFolders {
  // By path key.
  private readonly files = new Map<string, string>();
  private readonly roots = new Set<string>();
  // Changes are read in the order they came.
  private last: Promise<unknown> = Promise.resolve();

  /** Reads the folders of a project once; changes keep them up to date. */
  add(projectRoot: string): void {
    for (const name of FOLDERS) {
      const folder = path.join(projectRoot, name);
      if (this.roots.has(pathKey(folder))) continue;
      this.roots.add(pathKey(folder));
      this.last = this.last.then(async () => {
        for (const file of await filesBelow(folder)) this.files.set(pathKey(file), file);
      });
    }
  }

  /** The changes to files that changes to folders stand for; those reported as files themselves are left out. */
  filesOf(changes: readonly FileEvent[]): Promise<FileEvent[]> {
    const read = this.last.then(() => this.read(changes));
    this.last = read.catch(() => undefined);
    return read;
  }

  private async read(changes: readonly FileEvent[]): Promise<FileEvent[]> {
    const gone = new Set<string>();
    const came: string[] = [];
    const reported = new Set<string>();
    for (const { uri, type } of changes) {
      if (!uri.startsWith("file:")) continue;
      const at = fileURLToPath(uri);
      if (isWatchedFile(at)) {
        reported.add(pathKey(at));
        if (type === FileChangeType.Deleted) this.files.delete(pathKey(at));
        else this.files.set(pathKey(at), at);
      } else if (type === FileChangeType.Deleted) gone.add(pathKey(at));
      // Unity writes a .meta next to everything it imports.
      else if (type === FileChangeType.Created && !/\.meta$/i.test(at)) came.push(at);
    }
    const found: FileEvent[] = [];
    const report = (file: string, type: FileChangeType) => found.push({ uri: pathToFileURL(file).href, type });
    if (gone.size) {
      for (const [key, file] of this.files) {
        let folder = path.dirname(key);
        while (!gone.has(folder) && folder !== path.dirname(folder)) folder = path.dirname(folder);
        if (!gone.has(folder)) continue;
        this.files.delete(key);
        report(file, FileChangeType.Deleted);
      }
    }
    for (const folder of came) {
      for (const file of await filesBelow(folder)) {
        // A known file can be another one now: what takes the place of a folder can come as one change.
        this.files.set(pathKey(file), file);
        if (!reported.has(pathKey(file))) report(file, FileChangeType.Created);
      }
    }
    return found;
  }
}
