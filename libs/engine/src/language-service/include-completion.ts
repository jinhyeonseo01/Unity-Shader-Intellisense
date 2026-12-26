import { BUILTIN_INCLUDE_ROOT, createIncludeResolver, dirnameOf, fileIdRoot, normalizePath } from "../preprocess/include-resolver";
import type { SourceFile } from "../text/source-file";
import { prefixItems, type CompletionItem } from "./completion";

export type IncludeDirectoryEntry = { name: string; directory: boolean };

export function includeDirectoryEntries(ids: Iterable<string>, directory: string): IncludeDirectoryEntry[] {
  const prefix = directory + "/";
  const entries = new Map<string, IncludeDirectoryEntry>();
  for (const id of ids) {
    if (!id.startsWith(prefix)) continue;
    const relative = id.slice(prefix.length);
    const slash = relative.indexOf("/");
    const name = slash < 0 ? relative : relative.slice(0, slash);
    entries.set(name, { name, directory: slash >= 0 });
  }
  return [...entries.values()];
}

export async function includeCompletions(file: SourceFile, line: number, col: number, literal: string, delimiter: string,
  list: (directory: string) => Promise<readonly IncludeDirectoryEntry[]>, exists: (id: string) => boolean): Promise<CompletionItem[]> {
  const path = literal.replace(/\\/g, "/");
  if (/^\/|:/.test(path)) return [];
  const slash = path.lastIndexOf("/");
  const folder = path.slice(0, slash + 1);
  const word = path.slice(slash + 1);
  const closing = delimiter === '"' ? '"' : ">";
  const tail = file.lineText(line).slice(col - 1).split(closing, 1)[0];
  const trailingSegment = /^[^/\\]*/.exec(tail)![0];
  const hasNextSegment = tail.length > trailingSegment.length;
  const fromDir = dirnameOf(file.fileId);
  const root = fileIdRoot(file.fileId);
  const relative = normalizePath(fromDir + "/" + folder);
  const builtIn = normalizePath(BUILTIN_INCLUDE_ROOT + "/" + folder);
  const explicit = normalizePath(folder);
  const directories = [
    ...(/^(?:Assets|Packages)\//.test(folder) && /^(?:Assets|Packages)(?:\/|$)/.test(explicit) ? [explicit] : []),
    ...(relative === root || relative.startsWith(root + "/") ? [relative] : []),
    ...(builtIn === BUILTIN_INCLUDE_ROOT || builtIn.startsWith(BUILTIN_INCLUDE_ROOT + "/") ? [builtIn] : []),
  ];
  const resolve = createIncludeResolver({ exists });
  const results = new Map<string, CompletionItem>();
  const add = (entry: IncludeDirectoryEntry) => {
    if (hasNextSegment && !entry.directory) return;
    const label = entry.name + (entry.directory ? "/" : "");
    const item = prefixItems([label], entry.directory ? "folder" : "file", word, trailingSegment, col)[0];
    if (!item || results.has(label)) return;
    if (hasNextSegment) item.edit!.text = entry.name;
    results.set(label, item);
  };
  if (!folder) for (const name of ["Assets", "Packages"]) add({ name, directory: true });
  const children = await Promise.all([...new Set(directories)].map(async (directory) => ({ directory, entries: await list(directory) })));
  for (const { directory, entries } of children) {
    for (const entry of entries) {
      if (!entry.name.toLowerCase().startsWith(word.toLowerCase())) continue;
      if (entry.directory || (/\.(?:hlsl|hlsli|hlslinc|cginc|glslinc|inc)$/i.test(entry.name)
        && resolve(folder + entry.name, file.fileId) === directory + "/" + entry.name)) add(entry);
    }
  }
  return [...results.values()];
}
