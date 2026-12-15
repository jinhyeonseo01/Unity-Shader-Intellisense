import type { ViewerIndexSymbolEntry } from "../ui/symbol-index-page";

export type SymbolIndexQueryCache = {
  sourceEntries: ViewerIndexSymbolEntry[] | null;
  byKind: Map<string, ViewerIndexSymbolEntry[]>;
  exact: Map<string, ViewerIndexSymbolEntry[]>;
  lastByKind: Map<string, { query: string; matches: ViewerIndexSymbolEntry[] }>;
};

export type SymbolIndexQueryResult = {
  total: number;
  matched: number;
  entries: ViewerIndexSymbolEntry[];
};

const MAX_EXACT_CACHE_KEYS = 120;

function normalize(value: string): string {
  return String(value || "").trim().toLowerCase();
}

function cacheExact(
  cache: SymbolIndexQueryCache,
  key: string,
  entries: ViewerIndexSymbolEntry[],
): void {
  if (cache.exact.has(key)) {
    cache.exact.delete(key);
  }
  cache.exact.set(key, entries);
  while (cache.exact.size > MAX_EXACT_CACHE_KEYS) {
    const first = cache.exact.keys().next().value;
    if (!first) break;
    cache.exact.delete(first);
  }
}

function rebuildKindBuckets(
  entries: ViewerIndexSymbolEntry[],
): Map<string, ViewerIndexSymbolEntry[]> {
  const byKind = new Map<string, ViewerIndexSymbolEntry[]>();
  for (const entry of entries) {
    const kind = normalize(entry.kind);
    if (!kind) continue;
    const list = byKind.get(kind);
    if (list) {
      list.push(entry);
      continue;
    }
    byKind.set(kind, [entry]);
  }
  return byKind;
}

function ensureSourceSynced(
  cache: SymbolIndexQueryCache,
  entries: ViewerIndexSymbolEntry[],
): void {
  if (cache.sourceEntries === entries) {
    return;
  }
  cache.sourceEntries = entries;
  cache.byKind = rebuildKindBuckets(entries);
  cache.exact.clear();
  cache.lastByKind.clear();
}

export function createSymbolIndexQueryCache(): SymbolIndexQueryCache {
  return {
    sourceEntries: null,
    byKind: new Map<string, ViewerIndexSymbolEntry[]>(),
    exact: new Map<string, ViewerIndexSymbolEntry[]>(),
    lastByKind: new Map<string, { query: string; matches: ViewerIndexSymbolEntry[] }>(),
  };
}

export function resetSymbolIndexQueryCache(
  cache: SymbolIndexQueryCache,
  entries: ViewerIndexSymbolEntry[],
): void {
  cache.sourceEntries = null;
  ensureSourceSynced(cache, entries);
}

// Name matches first: exact, prefix, contains; then matches in kind/detail/path.
// Stable within a rank, so source order is kept among equals.
function rankByName<T extends { name: string }>(matches: T[], query: string): T[] {
  const rank = (entry: T) => {
    const name = entry.name.toLowerCase();
    if (name === query) return 0;
    if (name.startsWith(query)) return 1;
    return name.includes(query) ? 2 : 3;
  };
  return matches
    .map((entry, order) => ({ entry, order, rank: rank(entry) }))
    .sort((a, b) => a.rank - b.rank || a.order - b.order)
    .map((item) => item.entry);
}

export function querySymbolIndex(
  cache: SymbolIndexQueryCache,
  entries: ViewerIndexSymbolEntry[],
  query: string,
  kindFilter: string,
): SymbolIndexQueryResult {
  ensureSourceSynced(cache, entries);
  const normalizedKind = normalize(kindFilter) || "all";
  const normalizedQuery = normalize(query);
  const kindEntries = normalizedKind === "all"
    ? entries
    : (cache.byKind.get(normalizedKind) || []);

  if (!normalizedQuery) {
    cache.lastByKind.set(normalizedKind, {
      query: "",
      matches: kindEntries,
    });
    return {
      total: entries.length,
      matched: kindEntries.length,
      entries: kindEntries,
    };
  }

  const cacheKey = `${normalizedKind}\u0000${normalizedQuery}`;
  const cached = cache.exact.get(cacheKey);
  if (cached) {
    cache.lastByKind.set(normalizedKind, {
      query: normalizedQuery,
      matches: cached,
    });
    return {
      total: entries.length,
      matched: cached.length,
      entries: cached,
    };
  }

  const last = cache.lastByKind.get(normalizedKind);
  // Incremental typing (`ab` -> `abc`) can only shrink matches, so reuse previous
  // candidates instead of rescanning the full kind bucket.
  const candidates =
    last && normalizedQuery.startsWith(last.query)
      ? last.matches
      : kindEntries;
  const next = rankByName(candidates.filter((entry) => entry.searchText.includes(normalizedQuery)), normalizedQuery);

  cache.lastByKind.set(normalizedKind, {
    query: normalizedQuery,
    matches: next,
  });
  cacheExact(cache, cacheKey, next);

  return {
    total: entries.length,
    matched: next.length,
    entries: next,
  };
}
