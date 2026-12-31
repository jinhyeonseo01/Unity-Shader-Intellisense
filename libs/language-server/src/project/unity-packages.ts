// Where each package of a Unity project is on disk. The answer is the one
// Unity chose: Packages/packages-lock.json says where each package comes from,
// and this follows it instead of guessing from versions or folder names.
//
// - embedded and local: the lock's `file:` path, relative to Packages/.
//   Unity records an embedded package even when a registry or local package of
//   the same name is asked for, because the embedded copy wins.
// - all others (builtin, registry, git, local-tarball): the copy Unity unpacked
//   into Library/PackageCache, in a folder named <name>@<hash>, or <name> for
//   the engine's modules. Unity keeps one folder per package and removes the
//   old one when a version changes.
import fs from "node:fs";
import path from "node:path";
import type { UnityPackage, UnityProject } from "../protocol";
import { isFile, isRecord, readJson } from "./files";
import { builtInPackagesFolder } from "./unity-editor";

// Embedded and local packages are the user's to edit; Unity overwrites the others.
const EDITABLE_SOURCES = new Set(["embedded", "local"]);
// Sources whose lock version is the package's own, which the unpacked package.json
// must match: a copy of another version is one Unity has yet to replace.
const VERSIONED_SOURCES = new Set(["builtin", "registry"]);

type CachedPackage = { folder: string; version: unknown; unpacked: number };

/** A package the project has, by its name. */
export const packageOf = ({ packages }: UnityProject, name: string) => packages?.find((unityPackage) => unityPackage.name === name);

/** Those that Unity has yet to put on disk, by their names. */
export const packagesNotOnDisk = ({ packages }: UnityProject): string[] => (packages ?? []).flatMap(({ name, path: folder }) => (folder === null ? [name] : []));

/** The packages of the project's lock, in its order; null when there is no readable lock. */
export function readPackages(projectRoot: string, editor: string | null, platform: NodeJS.Platform): UnityPackage[] | null {
  const packagesFolder = path.join(projectRoot, "Packages");
  const lock = readJson(path.join(packagesFolder, "packages-lock.json"));
  if (!isRecord(lock) || !isRecord(lock.dependencies)) return null;
  const packageCache = readPackageCache(path.join(projectRoot, "Library", "PackageCache"));
  const builtIn = editor ? builtInPackagesFolder(editor, platform) : null;

  const packages: UnityPackage[] = [];
  for (const [name, entry] of Object.entries(lock.dependencies)) {
    if (!isRecord(entry) || typeof entry.version !== "string" || typeof entry.source !== "string") continue;
    const { version, source } = entry;
    const editable = EDITABLE_SOURCES.has(source);
    const folder = editable
      ? lockFileFolder(packagesFolder, version)
      : unpackedFolder(name, version, source, packageCache.get(name) ?? [], builtIn);
    packages.push({ name, version: VERSIONED_SOURCES.has(source) ? version : versionIn(folder), source, path: folder, readOnly: !editable });
  }
  return packages;
}

/** The packages an editor holds itself, all of them: no lock says which ones are used. */
export function readBuiltInPackages(editor: string, platform: NodeJS.Platform): UnityPackage[] {
  const folder = builtInPackagesFolder(editor, platform);
  let names: string[];
  try {
    names = fs.readdirSync(folder);
  } catch {
    return [];
  }
  return names.flatMap((name) => {
    const manifest = readJson(path.join(folder, name, "package.json"));
    return isRecord(manifest) && manifest.name === name && typeof manifest.version === "string"
      ? [{ name, version: manifest.version, source: "builtin", path: path.join(folder, name), readOnly: true }] : [];
  });
}

/** The version in the package.json of a package's folder. */
function versionIn(folder: string | null): string | null {
  const manifest = folder && readJson(path.join(folder, "package.json"));
  return isRecord(manifest) && typeof manifest.version === "string" ? manifest.version : null;
}

function isPackageFolder(folder: string): boolean {
  return isFile(path.join(folder, "package.json"));
}

function lockFileFolder(packagesFolder: string, version: string): string | null {
  if (!version.startsWith("file:")) return null;
  const folder = path.resolve(packagesFolder, version.slice("file:".length));
  return isPackageFolder(folder) ? folder : null;
}

function unpackedFolder(
  name: string,
  version: string,
  source: string,
  cached: CachedPackage[],
  builtIn: string | null,
): string | null {
  const matching = cached.filter((copy) => !VERSIONED_SOURCES.has(source) || copy.version === version);
  // Only folders Unity failed to remove leave more than one; the last one it unpacked is current.
  const current = matching.sort((a, b) => b.unpacked - a.unpacked)[0];
  if (current) return current.folder;
  // With no copy in Library/PackageCache (a fresh clone that Unity has not
  // opened yet), a built-in package is the editor's own copy of the same version.
  if (source === "builtin" && builtIn) {
    const folder = path.join(builtIn, name);
    const manifest = readJson(path.join(folder, "package.json"));
    if (isRecord(manifest) && manifest.version === version) return folder;
  }
  return null;
}

/** The unpacked packages by name, from each folder's package.json. */
function readPackageCache(cacheFolder: string): Map<string, CachedPackage[]> {
  const byName = new Map<string, CachedPackage[]>();
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(cacheFolder, { withFileTypes: true });
  } catch {
    return byName;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const folder = path.join(cacheFolder, entry.name);
    const manifest = readJson(path.join(folder, "package.json"));
    // Unity may remove the folder while this reads the cache.
    const stat = fs.statSync(folder, { throwIfNoEntry: false });
    const name = entry.name.split("@")[0];
    if (!stat || !isRecord(manifest) || manifest.name !== name) continue;
    const copies = byName.get(name) ?? [];
    copies.push({ folder, version: manifest.version, unpacked: stat.mtimeMs });
    byName.set(name, copies);
  }
  return byName;
}
