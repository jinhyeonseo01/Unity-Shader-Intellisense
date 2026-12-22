export const MiB = 1024 * 1024;
export const PREFIX_CACHE_BYTES = 128 * MiB;
export const UNIT_CACHE_BYTES = 256 * MiB;
export const HOST_CACHE_BYTES = 4 * MiB;

export function workspaceCacheBudget(bytes = PREFIX_CACHE_BYTES + UNIT_CACHE_BYTES + HOST_CACHE_BYTES) {
  // Keep room for both the hot prefix and the completed units when projects
  // have to share a smaller slice of the server's budget.
  const prefixBytes = Math.min(PREFIX_CACHE_BYTES, Math.floor(bytes / 2));
  const hostBytes = Math.min(HOST_CACHE_BYTES, Math.floor(bytes / 16));
  const analysisBytes = Math.min(UNIT_CACHE_BYTES, bytes - prefixBytes - hostBytes);
  return { prefixBytes, hostBytes, analysisBytes };
}

/** Bytes kept, as estimated, and the most that may be. */
export type CacheUsage = { bytes: number; budget: number };
export const addUsage = (a: CacheUsage, b: CacheUsage): CacheUsage => ({ bytes: a.bytes + b.bytes, budget: a.budget + b.budget });

/** Retained entries are bounded by both count and estimated allocation size. */
export class AnalysisCache<T> {
  private readonly entries = new Map<string, { value: T; bytes: number }>();
  private bytes = 0;
  private readonly maxEntries: number;
  private readonly maxBytes: number;

  constructor(maxEntries: number, maxBytes: number) {
    this.maxEntries = maxEntries;
    this.maxBytes = maxBytes;
  }

  usage(): CacheUsage {
    return { bytes: this.bytes, budget: this.maxBytes };
  }

  get(key: string): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T, bytes: number): boolean {
    this.delete(key);
    if (this.maxEntries < 1 || bytes > this.maxBytes) return true;
    let evicted = false;
    while (this.entries.size >= this.maxEntries || this.bytes + bytes > this.maxBytes) {
      this.delete(this.entries.keys().next().value!);
      evicted = true;
    }
    this.entries.set(key, { value, bytes });
    this.bytes += bytes;
    return evicted;
  }

  delete(key: string): void {
    const entry = this.entries.get(key);
    if (!entry) return;
    this.bytes -= entry.bytes;
    this.entries.delete(key);
  }

  clear(): void {
    this.entries.clear();
    this.bytes = 0;
  }

  *[Symbol.iterator](): IterableIterator<[string, T]> {
    for (const [key, entry] of this.entries) yield [key, entry.value];
  }
}
