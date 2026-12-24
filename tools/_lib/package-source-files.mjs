// Package shader sources on disk (`Packages/`) as engine SourceFiles,
// for the build tools, checks and build-time pages: `load(fileId)` (cached,
// null when the file is missing; also serves the built-in analysis hosts),
// the include resolver over the same files, and `list(pattern)`, the sorted ids
// of the files whose name matches.

import fs from "node:fs";
import path from "node:path";
import { SourceFile } from "../../libs/engine/src/text/source-file.ts";
import { createIncludeResolver, PACKAGE_SOURCE_DIRS } from "../../libs/engine/src/preprocess/include-resolver.ts";
import { analysisHostSource } from "../../libs/engine/src/unit/builtin-hosts.ts";

export function createPackageSourceFiles(repoRoot = path.resolve(".")) {
  const cache = new Map();
  const load = (fileId) => {
    if (cache.has(fileId)) return cache.get(fileId);
    const root = Object.keys(PACKAGE_SOURCE_DIRS).find((r) => fileId.startsWith(`${r}/`));
    const abs = root ? path.join(repoRoot, PACKAGE_SOURCE_DIRS[root], fileId.slice(root.length + 1)) : "";
    const text = analysisHostSource(fileId) ?? (root && fs.existsSync(abs) ? fs.readFileSync(abs, "utf8") : null);
    const file = text === null ? null : new SourceFile(fileId, text);
    cache.set(fileId, file);
    return file;
  };
  const resolveInclude = createIncludeResolver({ exists: (id) => load(id) !== null });
  const list = (pattern) => Object.entries(PACKAGE_SOURCE_DIRS).flatMap(([root, dir]) =>
    fs.readdirSync(path.join(repoRoot, dir), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && pattern.test(entry.name))
      .map((entry) => `${root}/${path.relative(path.join(repoRoot, dir), path.join(entry.parentPath, entry.name)).replaceAll("\\", "/")}`)).sort();
  return { load, resolveInclude, list };
}
