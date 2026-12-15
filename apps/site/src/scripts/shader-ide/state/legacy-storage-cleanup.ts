// Removes what the IDE stored under its old `shader-viewer-v2` names (before
// 2026-12-02). The data is not moved: the rename was allowed to drop it, and
// deleting it keeps the old copies from sitting in the browser for good.

const LEGACY_KEY_PREFIX = "shader-viewer-v2";
const LEGACY_DATABASES = [
  "shader-viewer-v2.virtual-workspace:urp-17.5.0",
  "shader-viewer-v2-preprocess-cache",
];
const DONE_KEY = "shader-ide.legacyStorageCleared.v1";

function removeLegacyKeys(storage: Storage | null): void {
  if (!storage) return;
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (key?.startsWith(LEGACY_KEY_PREFIX)) keys.push(key);
  }
  for (const key of keys) storage.removeItem(key);
}

function storageOrNull(kind: "localStorage" | "sessionStorage"): Storage | null {
  try {
    return window[kind];
  } catch {
    return null;
  }
}

/** Runs once per browser; later calls return at once. Never throws. */
export function clearLegacyStorage(): void {
  try {
    const local = storageOrNull("localStorage");
    if (local?.getItem(DONE_KEY) === "1") return;
    removeLegacyKeys(local);
    removeLegacyKeys(storageOrNull("sessionStorage"));
    if (typeof indexedDB !== "undefined") {
      for (const name of LEGACY_DATABASES) indexedDB.deleteDatabase(name);
    }
    local?.setItem(DONE_KEY, "1");
  } catch {
    // Storage blocked (private window, policy): nothing to clean.
  }
}
