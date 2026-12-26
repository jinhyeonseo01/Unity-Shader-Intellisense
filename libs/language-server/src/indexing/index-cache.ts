import { createHash } from "node:crypto";
import { mkdir, open, unlink } from "node:fs/promises";
import path from "node:path";
import { deserialize, serialize } from "node:v8";
import { pathKey } from "../project/path-key";
import type { IndexJob } from "./index-job";
import type { CacheFile } from "./index-worker-messages";
import type { ProjectIndex } from "./project-index";

const SCHEMA = 10;
const CACHE_HEADER = Buffer.from(`Unity Shader Index ${SCHEMA}\n`);
const DIGEST_BYTES = 32;
const digest = (bytes: Buffer) => createHash("sha256").update(bytes).digest();

export function indexCacheFile(directory: string, root: string, platform: NodeJS.Platform): string {
  return path.join(directory, createHash("sha256").update(pathKey(root, platform)).digest("hex") + ".index");
}

export function indexCacheIdentity({ project, platform }: IndexJob, engine: string): string {
  const { root, editorVersion, editorPath, packages, rendering, unifiedRayTracingBackend } = project;
  // The builder rechecks source text and candidate presence, including for
  // packages that have been changed without changing their version.
  return JSON.stringify([SCHEMA, engine, platform, root, editorVersion, editorPath, packages,
    rendering.keywords, unifiedRayTracingBackend ?? "compute"]);
}

export type IndexCacheRead = { index: ProjectIndex | null; damaged: boolean; file?: CacheFile };

export async function readIndexCache(file: string, identity: string, root: string, onOpen?: () => void): Promise<IndexCacheRead> {
  try {
    const handle = await open(file, "r");
    let stored: Buffer;
    let read: CacheFile;
    try {
      onOpen?.();
      // Reject older formats before allocating their potentially much larger snapshots.
      const header = Buffer.alloc(CACHE_HEADER.length);
      const { bytesRead } = await handle.read(header, 0, header.length, null);
      if (bytesRead !== header.length || !header.equals(CACHE_HEADER)) return { index: null, damaged: true };
      stored = await handle.readFile();
      const { size, mtimeMs } = await handle.stat();
      read = { bytes: size, savedAt: Math.round(mtimeMs) };
    } finally {
      await handle.close();
    }
    const data = stored.subarray(DIGEST_BYTES);
    if (!digest(data).equals(stored.subarray(0, DIGEST_BYTES))) return { index: null, damaged: true };
    const entry = deserialize(data) as { identity?: unknown; index?: ProjectIndex } | null;
    if (entry?.identity !== identity) return { index: null, damaged: false };
    const index = entry.index;
    const valid = index?.projectRoot === root && Array.isArray(index.units) && index.files instanceof Map && index.unmodeledIncludes instanceof Set &&
      index.includedBy instanceof Map && index.triedBy instanceof Map &&
      index.observations?.inventory instanceof Map && index.observations.assets instanceof Map && index.observations.sources instanceof Map &&
      index.observations.candidates instanceof Map && index.observations.declarations instanceof Map &&
      index.names?.shaders instanceof Map && index.names.scripts instanceof Map && index.names.declarations instanceof Map &&
      index.names.references instanceof Map && index.names.sites instanceof Map && index.names.renameBlockedShaders instanceof Set &&
      index.materials?.guids instanceof Map && index.materials.materials instanceof Map && index.materials.byShader instanceof Map &&
      index.graphs?.files instanceof Map && index.graphs.guids instanceof Map &&
      Array.isArray(index.unreadableFiles);
    return valid ? { index, damaged: false, file: read } : { index: null, damaged: true };
  } catch (error) {
    return { index: null, damaged: (error as NodeJS.ErrnoException).code !== "ENOENT" };
  }
}

/** Write and close a sibling file. Only the server can publish it as current. */
export async function stageIndexCache(temporary: string, identity: string, index: ProjectIndex): Promise<CacheFile> {
  const data = serialize({ identity, index });
  await mkdir(path.dirname(temporary), { recursive: true });
  const handle = await open(temporary, "wx", 0o600);
  try {
    await handle.writeFile(CACHE_HEADER);
    await handle.writeFile(digest(data));
    await handle.writeFile(data);
    await handle.sync();
    return { bytes: CACHE_HEADER.length + DIGEST_BYTES + data.length, savedAt: Date.now() };
  } finally {
    await handle.close();
  }
}

export async function discardIndexCache(temporary: string): Promise<void> {
  await unlink(temporary).catch(() => undefined);
}
