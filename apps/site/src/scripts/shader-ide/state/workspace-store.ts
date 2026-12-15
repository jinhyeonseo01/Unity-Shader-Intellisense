// Where the user's workspaces are kept.
//
// A store holds path → text per workspace plus each workspace's settings
// (name, folders, selection). The in-memory `VirtualWorkspaceState` stays the
// one the editor and the analyzer read synchronously; the store only loads it
// at startup and receives the changes after each edit:
//
// - `commit` writes only what changed and is all-or-nothing, so a workspace
//   never ends up half saved.
// - Data a store cannot read is copied to a backup, never overwritten.
// - W4: every workspace has a revision. A commit names the revision it was
//   based on; when another tab saved in between, the store refuses the commit
//   (`WorkspaceConflictError`) instead of overwriting that tab's work.
//
// IndexedDB is the browser store: one record per file, no 5 MB limit, and
// transactions. localStorage (the format used before) is the fallback when
// IndexedDB cannot be opened, and is migrated into IndexedDB once. A store
// over the real disk can take the same interface in the IDE version.

export type StoredWorkspaceMeta = {
  id: string;
  name: string;
  updatedAt: string;
  lastOpenFileId: string | null;
  rootPath: string;
  selectedFolderPath: string;
  folders: string[];
  collapsedFolderPaths: string[];
  /** Raised by one on every commit that touches the workspace. */
  revision: number;
};

export type StoredWorkspaceFile = { path: string; source: string };
export type StoredWorkspace = StoredWorkspaceMeta & { files: StoredWorkspaceFile[] };

export type WorkspaceStoreContents = {
  activeWorkspaceId: string | null;
  workspaces: StoredWorkspace[];
};

export type WorkspaceStoreLoadResult = WorkspaceStoreContents & {
  /** Entries that could not be read this time and were copied to a backup. */
  backedUp: number;
};

export type WorkspaceStoreChange = {
  /**
   * The revision each touched workspace has in the store now, as this tab last
   * saw it (null: it must not exist yet). Any difference refuses the commit.
   */
  expectedRevisions: Record<string, number | null>;
  activeWorkspaceId: string;
  putWorkspaces: StoredWorkspaceMeta[];
  deleteWorkspaceIds: string[];
  putFiles: Array<StoredWorkspaceFile & { workspaceId: string }>;
  deleteFiles: Array<{ workspaceId: string; path: string }>;
};

export type WorkspaceStoreBackup = { savedAt: string; reason: string; data: unknown };

export class WorkspaceConflictError extends Error {
  constructor(readonly workspaceIds: string[]) {
    super(`workspace changed elsewhere: ${workspaceIds.join(", ")}`);
    this.name = "WorkspaceConflictError";
  }
}

export function isWorkspaceConflictError(error: unknown): error is WorkspaceConflictError {
  return error instanceof Error && error.name === "WorkspaceConflictError";
}

export interface WorkspaceStore {
  readonly kind: "indexeddb" | "local-storage" | "memory";
  load(): Promise<WorkspaceStoreLoadResult>;
  /**
   * Resolves once the change is stored; rejects and stores nothing when it
   * cannot be (`WorkspaceConflictError` when another tab saved first).
   */
  commit(change: WorkspaceStoreChange): Promise<void>;
  listBackups(): Promise<WorkspaceStoreBackup[]>;
}

// ---------------------------------------------------------------------------
// Reading records. Anything that does not have the expected shape is
// unreadable: it goes to a backup instead of being dropped or overwritten.

const ROOT_PATH = "Assets";

function asStringArray(value: unknown): string[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return null;
  return value.every((item) => typeof item === "string") ? value : null;
}

export function readStoredWorkspaceMeta(raw: unknown): StoredWorkspaceMeta | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const id = typeof record.id === "string" ? record.id.trim() : "";
  const folders = asStringArray(record.folders);
  const collapsedFolderPaths = asStringArray(record.collapsedFolderPaths);
  if (!id || !folders || !collapsedFolderPaths) return null;
  return {
    id,
    name: typeof record.name === "string" ? record.name : "",
    updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : "",
    lastOpenFileId: typeof record.lastOpenFileId === "string" ? record.lastOpenFileId : null,
    rootPath: typeof record.rootPath === "string" && record.rootPath ? record.rootPath : ROOT_PATH,
    selectedFolderPath: typeof record.selectedFolderPath === "string" && record.selectedFolderPath
      ? record.selectedFolderPath
      : ROOT_PATH,
    folders: folders.length > 0 ? folders : [ROOT_PATH],
    collapsedFolderPaths,
    revision: Number.isInteger(record.revision) && Number(record.revision) >= 0 ? Number(record.revision) : 0,
  };
}

function readStoredFile(raw: unknown): StoredWorkspaceFile | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  if (typeof record.path !== "string" || !record.path || typeof record.source !== "string") return null;
  return { path: record.path, source: record.source };
}

/**
 * The settings as text, field order fixed, so equal settings give equal text.
 * The time stamp and the revision are left out: they change on every save.
 */
export function storedWorkspaceMetaKey(meta: StoredWorkspaceMeta): string {
  return JSON.stringify([
    meta.id, meta.name, meta.lastOpenFileId, meta.rootPath,
    meta.selectedFolderPath, meta.folders, meta.collapsedFolderPaths,
  ]);
}

// The localStorage format (versions 1–3): one JSON value per site version,
// either a collection of workspaces or, before workspaces existed, one tree.
export const LEGACY_WORKSPACE_FORMAT_VERSION = 3;

export function parseLegacyWorkspaceCollection(raw: string): WorkspaceStoreContents | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const value = parsed as Record<string, unknown>;
  const version = Number(value.version);
  if (!Number.isFinite(version) || version < 1 || version > LEGACY_WORKSPACE_FORMAT_VERSION) return null;

  const rawWorkspaces = Array.isArray(value.workspaces)
    ? value.workspaces
    : [{ ...value, id: "workspace-legacy", name: "" }];
  const workspaces: StoredWorkspace[] = [];
  for (const rawWorkspace of rawWorkspaces) {
    const meta = readStoredWorkspaceMeta(rawWorkspace);
    const rawFiles = (rawWorkspace as { files?: unknown }).files ?? [];
    if (!meta || !Array.isArray(rawFiles)) return null;
    const files: StoredWorkspaceFile[] = [];
    for (const rawFile of rawFiles) {
      const file = readStoredFile(rawFile);
      if (!file) return null;
      files.push(file);
    }
    workspaces.push({ ...meta, files });
  }
  const activeWorkspaceId = typeof value.activeWorkspaceId === "string" ? value.activeWorkspaceId : null;
  return { activeWorkspaceId, workspaces };
}

export function serializeLegacyWorkspaceCollection(contents: WorkspaceStoreContents): string {
  return JSON.stringify({
    version: LEGACY_WORKSPACE_FORMAT_VERSION,
    activeWorkspaceId: contents.activeWorkspaceId,
    workspaces: contents.workspaces,
  });
}

function cloneContents(contents: WorkspaceStoreContents): WorkspaceStoreContents {
  return {
    activeWorkspaceId: contents.activeWorkspaceId,
    workspaces: contents.workspaces.map((workspace) => ({
      ...workspace,
      folders: [...workspace.folders],
      collapsedFolderPaths: [...workspace.collapsedFolderPaths],
      files: workspace.files.map((file) => ({ ...file })),
    })),
  };
}

function findRevisionConflicts(
  expected: Record<string, number | null>,
  currentRevision: (workspaceId: string) => number | null,
): string[] {
  return Object.entries(expected)
    .filter(([workspaceId, revision]) => currentRevision(workspaceId) !== revision)
    .map(([workspaceId]) => workspaceId);
}

/**
 * The contents after `change`; `contents` itself is left as it was. Throws
 * `WorkspaceConflictError` when a revision does not match.
 */
export function applyWorkspaceStoreChange(
  contents: WorkspaceStoreContents,
  change: WorkspaceStoreChange,
): WorkspaceStoreContents {
  const byId = new Map<string, StoredWorkspace>();
  for (const workspace of cloneContents(contents).workspaces) byId.set(workspace.id, workspace);
  const conflicts = findRevisionConflicts(change.expectedRevisions, (id) => byId.get(id)?.revision ?? null);
  if (conflicts.length > 0) throw new WorkspaceConflictError(conflicts);
  for (const id of change.deleteWorkspaceIds) byId.delete(id);
  for (const meta of change.putWorkspaces) {
    byId.set(meta.id, { ...meta, files: byId.get(meta.id)?.files ?? [] });
  }
  for (const { workspaceId, path } of change.deleteFiles) {
    const workspace = byId.get(workspaceId);
    if (workspace) workspace.files = workspace.files.filter((file) => file.path !== path);
  }
  for (const { workspaceId, path, source } of change.putFiles) {
    const workspace = byId.get(workspaceId);
    if (!workspace) continue;
    const existing = workspace.files.find((file) => file.path === path);
    if (existing) existing.source = source;
    else workspace.files.push({ path, source });
  }
  return { activeWorkspaceId: change.activeWorkspaceId, workspaces: [...byId.values()] };
}

// ---------------------------------------------------------------------------
// Memory: tests, and pages where the browser allows no storage at all.

export function createMemoryWorkspaceStore(
  initial: WorkspaceStoreContents = { activeWorkspaceId: null, workspaces: [] },
  options: { failCommit?: () => boolean } = {},
): WorkspaceStore & { contents(): WorkspaceStoreContents } {
  let contents = cloneContents(initial);
  return {
    kind: "memory",
    contents: () => cloneContents(contents),
    load: async () => ({ ...cloneContents(contents), backedUp: 0 }),
    commit: async (change) => {
      if (options.failCommit?.()) throw new Error("memory store: commit refused");
      contents = applyWorkspaceStoreChange(contents, change);
    },
    listBackups: async () => [],
  };
}

// ---------------------------------------------------------------------------
// localStorage: the previous format, kept as the fallback.

function localStorageOrNull(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

const BACKUP_KEY_SUFFIX = ":backup:";

function createLocalStorageWorkspaceStore(storageKey: string): WorkspaceStore {
  let contents: WorkspaceStoreContents = { activeWorkspaceId: null, workspaces: [] };
  return {
    kind: "local-storage",
    async load() {
      const storage = localStorageOrNull();
      const raw = storage?.getItem(storageKey) ?? null;
      if (raw === null) return { ...contents, backedUp: 0 };
      const parsed = parseLegacyWorkspaceCollection(raw);
      if (parsed) {
        contents = parsed;
        return { ...cloneContents(parsed), backedUp: 0 };
      }
      // Unreadable: keep a copy under its own key before anything overwrites it.
      try {
        storage?.setItem(`${storageKey}${BACKUP_KEY_SUFFIX}${new Date().toISOString()}`, raw);
      } catch {
        // No room for the copy: leave the original where it is and save nothing over it.
        throw new Error("local-storage store: unreadable data could not be backed up");
      }
      return { ...contents, backedUp: 1 };
    },
    async commit(change) {
      const storage = localStorageOrNull();
      if (!storage) throw new Error("local-storage store: unavailable");
      // Another tab may have saved since: start from what the key holds now.
      const raw = storage.getItem(storageKey);
      const current = raw === null ? { activeWorkspaceId: null, workspaces: [] } : parseLegacyWorkspaceCollection(raw);
      if (!current) throw new Error("local-storage store: saved data became unreadable");
      const next = applyWorkspaceStoreChange(current, change);
      storage.setItem(storageKey, serializeLegacyWorkspaceCollection(next));
      contents = next;
    },
    async listBackups() {
      const storage = localStorageOrNull();
      if (!storage) return [];
      const backups: WorkspaceStoreBackup[] = [];
      for (let index = 0; index < storage.length; index += 1) {
        const key = storage.key(index) || "";
        if (!key.startsWith(`${storageKey}${BACKUP_KEY_SUFFIX}`)) continue;
        backups.push({
          savedAt: key.slice(storageKey.length + BACKUP_KEY_SUFFIX.length),
          reason: "unreadable workspace data",
          data: storage.getItem(key),
        });
      }
      return backups;
    },
  };
}

// ---------------------------------------------------------------------------
// IndexedDB.

// Raise when the object stores change, and add a step to `upgradeDatabase`.
const DATABASE_VERSION = 1;
const WORKSPACES = "workspaces";
const FILES = "files";
const SETTINGS = "settings";
const BACKUPS = "backups";
const ACTIVE_WORKSPACE_KEY = "activeWorkspaceId";

function upgradeDatabase(db: IDBDatabase, oldVersion: number): void {
  // Each step runs once, in order, for a database older than it.
  if (oldVersion < 1) {
    db.createObjectStore(WORKSPACES, { keyPath: "id" });
    db.createObjectStore(FILES, { keyPath: ["workspaceId", "path"] });
    db.createObjectStore(SETTINGS);
    db.createObjectStore(BACKUPS, { autoIncrement: true });
  }
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error ?? new Error("indexeddb: transaction aborted"));
  });
}

function openDatabase(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, DATABASE_VERSION);
    request.onupgradeneeded = (event) => upgradeDatabase(request.result, event.oldVersion);
    request.onsuccess = () => {
      const db = request.result;
      // A newer version of the site in another tab needs this connection closed to upgrade.
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("indexeddb: upgrade blocked by another tab"));
  });
}

async function writeChange(db: IDBDatabase, change: WorkspaceStoreChange): Promise<void> {
  const transaction = db.transaction([WORKSPACES, FILES, SETTINGS], "readwrite");
  const done = transactionDone(transaction);
  done.catch(() => undefined); // awaited below; a refused check aborts it on purpose
  const workspaces = transaction.objectStore(WORKSPACES);
  const files = transaction.objectStore(FILES);
  // The revision check and the writes share one transaction, so no other tab
  // can save between them.
  const ids = Object.keys(change.expectedRevisions);
  const records = await Promise.all(ids.map((id) => requestResult(workspaces.get(id))));
  const current = new Map(ids.map((id, index) => [id, readStoredWorkspaceMeta(records[index])?.revision ?? null]));
  const conflicts = findRevisionConflicts(change.expectedRevisions, (id) => current.get(id) ?? null);
  if (conflicts.length > 0) {
    transaction.abort();
    throw new WorkspaceConflictError(conflicts);
  }
  for (const id of change.deleteWorkspaceIds) {
    workspaces.delete(id);
    // [id] sorts before every [id, path], and [id, []] after them (arrays sort after strings).
    files.delete(IDBKeyRange.bound([id], [id, []]));
  }
  for (const meta of change.putWorkspaces) workspaces.put(meta);
  for (const { workspaceId, path } of change.deleteFiles) files.delete([workspaceId, path]);
  for (const file of change.putFiles) files.put(file);
  transaction.objectStore(SETTINGS).put(change.activeWorkspaceId, ACTIVE_WORKSPACE_KEY);
  await done;
}

async function readDatabase(db: IDBDatabase): Promise<WorkspaceStoreLoadResult> {
  const transaction = db.transaction([WORKSPACES, FILES, SETTINGS], "readonly");
  const done = transactionDone(transaction);
  const workspaceStore = transaction.objectStore(WORKSPACES);
  const fileStore = transaction.objectStore(FILES);
  const [workspaceKeys, workspaceRecords, fileKeys, fileRecords, activeWorkspaceId] = await Promise.all([
    requestResult(workspaceStore.getAllKeys()),
    requestResult(workspaceStore.getAll()),
    requestResult(fileStore.getAllKeys()),
    requestResult(fileStore.getAll()),
    requestResult(transaction.objectStore(SETTINGS).get(ACTIVE_WORKSPACE_KEY)),
  ]);
  await done;

  const unreadable: Array<{ store: string; key: IDBValidKey; record: unknown }> = [];
  const byId = new Map<string, StoredWorkspace>();
  workspaceRecords.forEach((record, index) => {
    const meta = readStoredWorkspaceMeta(record);
    if (meta && meta.id === workspaceKeys[index]) byId.set(meta.id, { ...meta, files: [] });
    else unreadable.push({ store: WORKSPACES, key: workspaceKeys[index], record });
  });
  fileRecords.forEach((record, index) => {
    const file = readStoredFile(record);
    const workspaceId = (record as { workspaceId?: unknown } | null)?.workspaceId;
    const workspace = typeof workspaceId === "string" ? byId.get(workspaceId) : undefined;
    if (file && workspace) workspace.files.push(file);
    else unreadable.push({ store: FILES, key: fileKeys[index], record });
  });

  if (unreadable.length > 0) {
    // Move them to backups in one step: copied, then removed from where they were.
    const repair = db.transaction([WORKSPACES, FILES, BACKUPS], "readwrite");
    const repaired = transactionDone(repair);
    const savedAt = new Date().toISOString();
    for (const entry of unreadable) {
      repair.objectStore(BACKUPS).add({ savedAt, reason: `unreadable ${entry.store} record`, data: entry.record });
      repair.objectStore(entry.store).delete(entry.key);
    }
    await repaired;
  }

  return {
    activeWorkspaceId: typeof activeWorkspaceId === "string" ? activeWorkspaceId : null,
    workspaces: [...byId.values()],
    backedUp: unreadable.length,
  };
}

// Moves the localStorage data into an empty database once. When the database
// already has workspaces (a tab of the previous site version wrote the old key
// after the move), that data is only kept as a backup: it is older than what
// the database holds, so it must not replace it.
async function migrateFromLocalStorage(db: IDBDatabase, legacyKey: string, databaseIsEmpty: boolean): Promise<number> {
  const storage = localStorageOrNull();
  const raw = storage?.getItem(legacyKey) ?? null;
  if (raw === null) return 0;
  const parsed = databaseIsEmpty ? parseLegacyWorkspaceCollection(raw) : null;
  if (parsed) {
    await writeChange(db, {
      expectedRevisions: Object.fromEntries(parsed.workspaces.map((workspace) => [workspace.id, null])),
      activeWorkspaceId: parsed.activeWorkspaceId ?? parsed.workspaces[0]?.id ?? "",
      putWorkspaces: parsed.workspaces.map(({ files: _files, ...meta }) => meta),
      deleteWorkspaceIds: [],
      putFiles: parsed.workspaces.flatMap((workspace) =>
        workspace.files.map((file) => ({ workspaceId: workspace.id, ...file }))),
      deleteFiles: [],
    });
  } else {
    const transaction = db.transaction([BACKUPS], "readwrite");
    const done = transactionDone(transaction);
    transaction.objectStore(BACKUPS).add({
      savedAt: new Date().toISOString(),
      reason: databaseIsEmpty ? "unreadable localStorage workspace data" : "localStorage workspace data written after the move",
      data: raw,
    });
    await done;
  }
  // Only once the data is safely in IndexedDB.
  storage?.removeItem(legacyKey);
  // Only unreadable data is reported; leftovers of an old tab are kept quietly.
  return parsed || !databaseIsEmpty ? 0 : 1;
}

async function createIndexedDbWorkspaceStore(storageKey: string): Promise<WorkspaceStore> {
  const db = await openDatabase(storageKey);
  return {
    kind: "indexeddb",
    async load() {
      const current = await readDatabase(db);
      const databaseIsEmpty = current.workspaces.length === 0;
      const migratedBackups = await migrateFromLocalStorage(db, storageKey, databaseIsEmpty);
      // Read again only when the move may have filled the database.
      const contents = databaseIsEmpty ? await readDatabase(db) : current;
      const backedUp = current.backedUp + (databaseIsEmpty ? contents.backedUp : 0) + migratedBackups;
      return { ...contents, backedUp };
    },
    commit: (change) => writeChange(db, change),
    async listBackups() {
      const transaction = db.transaction([BACKUPS], "readonly");
      const records = await requestResult(transaction.objectStore(BACKUPS).getAll());
      return records as WorkspaceStoreBackup[];
    },
  };
}

/** IndexedDB when the browser allows it, else localStorage, else memory only. */
export async function openWorkspaceStore(storageKey: string): Promise<WorkspaceStore> {
  if (typeof indexedDB !== "undefined") {
    try {
      return await createIndexedDbWorkspaceStore(storageKey);
    } catch {
      // Private windows of some browsers refuse IndexedDB.
    }
  }
  if (localStorageOrNull()) return createLocalStorageWorkspaceStore(storageKey);
  return createMemoryWorkspaceStore();
}
