// The folder tree both file panels show, built from paths: folders (from the
// files' paths, plus empty folders the workspace keeps), the files in each,
// and how many files each folder holds, subfolders included. `flattenPathTree`
// turns it into the rows to draw: open folders show their subfolders first,
// then their files, each sorted by name with numbers in order (2 before 10).

export type PathTreeFolder<F> = {
  path: string;
  name: string;
  folders: PathTreeFolder<F>[];
  files: F[];
  /** Files anywhere below the folder. */
  fileCount: number;
};

export type PathTreeRow<F> =
  | { kind: "folder"; folder: PathTreeFolder<F>; depth: number; isOpen: boolean }
  | { kind: "file"; file: F; path: string; depth: number };

const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
export const comparePathNames = (a: string, b: string): number => collator.compare(a, b);

export const pathBaseName = (path: string): string => path.slice(path.lastIndexOf("/") + 1);
export const pathParent = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf("/")));

/**
 * The top folders of the tree (one per first path segment, or the paths
 * `parentOf` gives no parent), in the order of
 * `compareRoots` (by name when not given). Files at the top level, outside any
 * folder, are left out: both panels keep every file inside a root.
 */
export function buildPathTree<F>(args: {
  files: readonly F[];
  pathOf: (file: F) => string;
  /** Parent folder of a folder, "" for a root (default: `pathParent`). */
  parentOf?: (path: string) => string;
  /** Folders to show even when empty (the workspace's own). */
  folders?: readonly string[];
  compareRoots?: (a: PathTreeFolder<F>, b: PathTreeFolder<F>) => number;
}): PathTreeFolder<F>[] {
  const parentOf = args.parentOf ?? pathParent;
  const byPath = new Map<string, PathTreeFolder<F>>();
  const roots: PathTreeFolder<F>[] = [];
  const folderAt = (path: string): PathTreeFolder<F> => {
    const existing = byPath.get(path);
    if (existing) return existing;
    const folder: PathTreeFolder<F> = { path, name: pathBaseName(path), folders: [], files: [], fileCount: 0 };
    byPath.set(path, folder);
    const parent = parentOf(path);
    if (parent) folderAt(parent).folders.push(folder);
    else roots.push(folder);
    return folder;
  };
  for (const path of args.folders ?? []) if (path) folderAt(path);
  for (const file of args.files) {
    const parent = pathParent(args.pathOf(file));
    if (!parent) continue;
    folderAt(parent).files.push(file);
    for (let path = parent; path; path = parentOf(path)) byPath.get(path)!.fileCount += 1;
  }
  for (const folder of byPath.values()) {
    folder.folders.sort((a, b) => comparePathNames(a.name, b.name));
    folder.files.sort((a, b) => comparePathNames(pathBaseName(args.pathOf(a)), pathBaseName(args.pathOf(b))));
  }
  return roots.sort(args.compareRoots ?? ((a, b) => comparePathNames(a.name, b.name)));
}

/**
 * The rows to draw. With `matches`, a file shows when it matches and a folder
 * when it matches or holds a match; every folder is open then, so the matches
 * are in view.
 */
export function flattenPathTree<F>(
  roots: readonly PathTreeFolder<F>[],
  args: {
    pathOf: (file: F) => string;
    isOpen: (folder: PathTreeFolder<F>) => boolean;
    matches?: (path: string) => boolean;
  },
): PathTreeRow<F>[] {
  const { pathOf, matches } = args;
  const rows: PathTreeRow<F>[] = [];
  if (!matches) {
    const visit = (folder: PathTreeFolder<F>, depth: number): void => {
      const isOpen = args.isOpen(folder);
      rows.push({ kind: "folder", folder, depth, isOpen });
      if (!isOpen) return;
      for (const child of folder.folders) visit(child, depth + 1);
      for (const file of folder.files) rows.push({ kind: "file", file, path: pathOf(file), depth: depth + 1 });
    };
    for (const root of roots) visit(root, 0);
    return rows;
  }
  const visitMatching = (folder: PathTreeFolder<F>, depth: number): PathTreeRow<F>[] => {
    const nested: PathTreeRow<F>[] = [];
    for (const child of folder.folders) nested.push(...visitMatching(child, depth + 1));
    for (const file of folder.files) {
      const path = pathOf(file);
      if (matches(path)) nested.push({ kind: "file", file, path, depth: depth + 1 });
    }
    if (nested.length === 0 && !matches(folder.path)) return [];
    return [{ kind: "folder", folder, depth, isOpen: true }, ...nested];
  };
  for (const root of roots) rows.push(...visitMatching(root, 0));
  return rows;
}

/** Every folder of the tree, depth first. */
export function listPathTreeFolders<F>(roots: readonly PathTreeFolder<F>[]): PathTreeFolder<F>[] {
  const out: PathTreeFolder<F>[] = [];
  const visit = (folder: PathTreeFolder<F>) => {
    out.push(folder);
    folder.folders.forEach(visit);
  };
  roots.forEach(visit);
  return out;
}
