import {
  createMemoryWorkspaceStore,
  isWorkspaceConflictError,
  openWorkspaceStore,
  storedWorkspaceMetaKey,
  type StoredWorkspace,
  type StoredWorkspaceMeta,
  type WorkspaceStore,
  type WorkspaceStoreBackup,
  type WorkspaceStoreChange,
  type WorkspaceStoreContents,
} from "./workspace-store";

export const VIRTUAL_WORKSPACE_ROOT_PATH = "Assets";
const DEFAULT_VIRTUAL_WORKSPACE_NAME = "Workspace 1";
const VIRTUAL_WORKSPACE_ALLOWED_EXTENSIONS = new Set<string>([
  "hlsl",
  "hlsli",
  "cginc",
  "compute",
  "shader",
  "urtshader",
  "txt",
]);

const VIRTUAL_WORKSPACE_LEGACY_ROOTS = new Set<string>(["workspace"]);

export type VirtualWorkspaceFile = {
  fileId: string;
  path: string;
  language: "hlsl" | "shaderlab";
  source: string;
};

export type VirtualWorkspaceFileRemap = {
  previousFileId: string;
  previousPath: string;
  file: VirtualWorkspaceFile;
};

export type VirtualWorkspaceSnapshot = {
  workspaceId: string;
  name: string;
  updatedAt: string;
  lastOpenFileId: string | null;
  rootPath: string;
  selectedFolderPath: string;
  folders: string[];
  collapsedFolderPaths: string[];
  files: Array<{ path: string; source: string }>;
};

export type VirtualWorkspaceSummary = {
  workspaceId: string;
  name: string;
  updatedAt: string;
  fileCount: number;
};

export type VirtualWorkspaceState = {
  storageKey: string;
  sourceRevision: number; // Changes to the source snapshot used by the analysis worker.
  activeWorkspaceId: string;
  activeWorkspaceName: string;
  lastOpenFileId: string | null;
  workspaceSnapshotsById: Map<string, VirtualWorkspaceSnapshot>;
  rootPath: string;
  selectedFolderPath: string;
  folders: Set<string>;
  collapsedFolderPaths: Set<string>;
  filesById: Map<string, VirtualWorkspaceFile>;
  fileIdByPath: Map<string, string>;
};

// Every save reports whether it reached browser storage, so
// the UI can tell the user their work is not being kept instead of failing
// silently. Saves are asynchronous (IndexedDB), so this listener is the only
// place the result arrives.
type VirtualWorkspaceSaveListener = (saved: boolean) => void;
const saveListeners = new Set<VirtualWorkspaceSaveListener>();

export function onVirtualWorkspaceSaveResult(listener: VirtualWorkspaceSaveListener): () => void {
  saveListeners.add(listener);
  return () => saveListeners.delete(listener);
}

function reportSaveResult(saved: boolean): boolean {
  for (const listener of saveListeners) listener(saved);
  return saved;
}

function createWorkspaceId(): string {
  return `workspace-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeWorkspaceNameInput(value?: string | null): string {
  return String(value || "").trim().replace(/\s+/g, " ");
}

function normalizeWorkspaceName(value?: string | null): string {
  const normalized = normalizeWorkspaceNameInput(value);
  return normalized || DEFAULT_VIRTUAL_WORKSPACE_NAME;
}

function buildWorkspaceUpdatedAt(value?: string | null): string {
  const normalized = String(value || "").trim();
  return normalized || new Date().toISOString();
}

function normalizeSegment(value: string): string {
  const text = String(value || "").trim().replace(/[\\/]+/g, "_");
  if (!text) return "";
  return text.replace(/[^A-Za-z0-9._-]/g, "_");
}

function normalizePathSegments(path: string): string[] {
  const raw = String(path || "").trim().replace(/\\/g, "/");
  const rawSegments = raw.split("/");
  const out: string[] = [];
  for (const rawSegment of rawSegments) {
    const segment = String(rawSegment || "").trim();
    if (!segment || segment === ".") continue;
    if (segment === "..") {
      if (out.length > 0) out.pop();
      continue;
    }
    const normalized = normalizeSegment(segment);
    if (!normalized) continue;
    out.push(normalized);
  }
  return out;
}

function normalizeWorkspaceRoot(segments: string[]): string[] {
  if (segments.length === 0) return [VIRTUAL_WORKSPACE_ROOT_PATH];
  const head = segments[0] || "";
  const headLower = head.toLowerCase();
  if (
    headLower === VIRTUAL_WORKSPACE_ROOT_PATH.toLowerCase()
    || VIRTUAL_WORKSPACE_LEGACY_ROOTS.has(headLower)
  ) {
    segments[0] = VIRTUAL_WORKSPACE_ROOT_PATH;
    return segments;
  }
  segments.unshift(VIRTUAL_WORKSPACE_ROOT_PATH);
  return segments;
}

function normalizeFolderPath(path: string): string {
  const segments = normalizeWorkspaceRoot(normalizePathSegments(path));
  return segments.join("/");
}

function normalizeFilePath(path: string): string {
  const segments = normalizeWorkspaceRoot(normalizePathSegments(path));
  if (segments.length === 1) {
    segments.push("untitled.hlsl");
  }
  const filename = segments[segments.length - 1];
  const ext = filename.includes(".") ? filename.slice(filename.lastIndexOf(".") + 1).toLowerCase() : "";
  if (!VIRTUAL_WORKSPACE_ALLOWED_EXTENSIONS.has(ext)) {
    segments[segments.length - 1] = `${filename || "untitled"}.hlsl`;
  }
  return segments.join("/");
}

function resolveVirtualLanguage(path: string): "hlsl" | "shaderlab" {
  const normalized = normalizeFilePath(path);
  const lower = normalized.toLowerCase();
  return lower.endsWith(".shader") ? "shaderlab" : "hlsl";
}

function folderParentPath(path: string): string | null {
  const normalized = normalizeFolderPath(path);
  if (normalized === VIRTUAL_WORKSPACE_ROOT_PATH) return null;
  const index = normalized.lastIndexOf("/");
  if (index <= 0) return VIRTUAL_WORKSPACE_ROOT_PATH;
  return normalized.slice(0, index);
}

function fileParentPath(path: string): string {
  const normalized = normalizeFilePath(path);
  const index = normalized.lastIndexOf("/");
  if (index <= 0) return VIRTUAL_WORKSPACE_ROOT_PATH;
  return normalized.slice(0, index);
}

// A workspace file's id is its path (`Assets/...`): Unity's logical path, which
// `#include` takes and the analyzer resolves (include-resolver.ts).
function toVirtualFileId(path: string): string {
  return normalizeFilePath(path);
}

function ensureFolderAncestors(state: VirtualWorkspaceState, folderPath: string): void {
  const normalized = normalizeFolderPath(folderPath);
  const segments = normalized.split("/");
  let cursor = segments[0];
  state.folders.add(cursor);
  for (let i = 1; i < segments.length; i += 1) {
    cursor = `${cursor}/${segments[i]}`;
    state.folders.add(cursor);
  }
}

function ensureFolderAncestorsInSet(folders: Set<string>, folderPath: string): void {
  const normalized = normalizeFolderPath(folderPath);
  const segments = normalized.split("/");
  let cursor = segments[0];
  folders.add(cursor);
  for (let i = 1; i < segments.length; i += 1) {
    cursor = `${cursor}/${segments[i]}`;
    folders.add(cursor);
  }
}

function buildEmptyState(storageKey: string): VirtualWorkspaceState {
  const workspaceId = createWorkspaceId();
  const name = DEFAULT_VIRTUAL_WORKSPACE_NAME;
  return {
    storageKey,
    sourceRevision: 0,
    activeWorkspaceId: workspaceId,
    activeWorkspaceName: name,
    lastOpenFileId: null,
    workspaceSnapshotsById: new Map<string, VirtualWorkspaceSnapshot>([
      [workspaceId, buildEmptyWorkspaceSnapshot(workspaceId, name)],
    ]),
    rootPath: VIRTUAL_WORKSPACE_ROOT_PATH,
    selectedFolderPath: VIRTUAL_WORKSPACE_ROOT_PATH,
    folders: new Set<string>([VIRTUAL_WORKSPACE_ROOT_PATH]),
    collapsedFolderPaths: new Set<string>(),
    filesById: new Map<string, VirtualWorkspaceFile>(),
    fileIdByPath: new Map<string, string>(),
  };
}

function buildEmptyWorkspaceSnapshot(workspaceId: string, name: string): VirtualWorkspaceSnapshot {
  return {
    workspaceId,
    name: normalizeWorkspaceName(name),
    updatedAt: new Date().toISOString(),
    lastOpenFileId: null,
    rootPath: VIRTUAL_WORKSPACE_ROOT_PATH,
    selectedFolderPath: VIRTUAL_WORKSPACE_ROOT_PATH,
    folders: [VIRTUAL_WORKSPACE_ROOT_PATH],
    collapsedFolderPaths: [],
    files: [],
  };
}

function hydrateStateFromWorkspaceSnapshot(
  state: VirtualWorkspaceState,
  snapshot: VirtualWorkspaceSnapshot,
): void {
  const rootPath = normalizeFolderPath(snapshot.rootPath || VIRTUAL_WORKSPACE_ROOT_PATH);
  state.activeWorkspaceId = snapshot.workspaceId;
  state.activeWorkspaceName = normalizeWorkspaceName(snapshot.name);
  state.lastOpenFileId = snapshot.lastOpenFileId && isVirtualFileId(snapshot.lastOpenFileId)
    ? snapshot.lastOpenFileId
    : null;
  state.rootPath = rootPath;
  state.folders = new Set<string>([rootPath]);
  state.filesById = new Map<string, VirtualWorkspaceFile>();
  state.fileIdByPath = new Map<string, string>();
  state.sourceRevision += 1;

  for (const folder of snapshot.folders || []) {
    ensureFolderAncestors(state, folder);
  }
  for (const file of snapshot.files || []) {
    createFileRecord(state, file.path, file.source);
  }

  state.collapsedFolderPaths = new Set<string>();
  for (const folder of snapshot.collapsedFolderPaths || []) {
    const normalized = normalizeFolderPath(folder);
    if (normalized !== rootPath && state.folders.has(normalized)) {
      state.collapsedFolderPaths.add(normalized);
    }
  }
  const selected = normalizeFolderPath(snapshot.selectedFolderPath || rootPath);
  state.selectedFolderPath = state.folders.has(selected) ? selected : rootPath;
  state.workspaceSnapshotsById.set(snapshot.workspaceId, serializeActiveWorkspaceSnapshot(state));
}

function serializeActiveWorkspaceSnapshot(state: VirtualWorkspaceState): VirtualWorkspaceSnapshot {
  return {
    workspaceId: state.activeWorkspaceId,
    name: normalizeWorkspaceName(state.activeWorkspaceName),
    updatedAt: new Date().toISOString(),
    lastOpenFileId: state.lastOpenFileId && state.filesById.has(state.lastOpenFileId)
      ? state.lastOpenFileId
      : null,
    rootPath: state.rootPath,
    selectedFolderPath: state.selectedFolderPath,
    folders: [...state.folders].sort((a, b) => a.localeCompare(b)),
    collapsedFolderPaths: [...state.collapsedFolderPaths].sort((a, b) => a.localeCompare(b)),
    files: [...state.filesById.values()]
      .map((file) => ({ path: file.path, source: file.source }))
      .sort((a, b) => a.path.localeCompare(b.path)),
  };
}

function buildWorkspaceSummary(snapshot: VirtualWorkspaceSnapshot): VirtualWorkspaceSummary {
  return {
    workspaceId: snapshot.workspaceId,
    name: normalizeWorkspaceName(snapshot.name),
    updatedAt: buildWorkspaceUpdatedAt(snapshot.updatedAt),
    fileCount: snapshot.files.length,
  };
}

function normalizeWorkspaceSnapshot(raw: VirtualWorkspaceSnapshot): VirtualWorkspaceSnapshot {
  const rootPath = normalizeFolderPath(raw.rootPath || VIRTUAL_WORKSPACE_ROOT_PATH);
  const folders = new Set<string>([rootPath]);
  for (const folder of raw.folders || []) {
    const normalized = normalizeFolderPath(folder);
    const segments = normalized.split("/");
    let cursor = segments[0];
    folders.add(cursor);
    for (let i = 1; i < segments.length; i += 1) {
      cursor = `${cursor}/${segments[i]}`;
      folders.add(cursor);
    }
  }

  const normalizedFiles: Array<{ path: string; source: string }> = [];
  for (const file of raw.files || []) {
    const path = normalizeFilePath(file.path);
    normalizedFiles.push({ path, source: String(file.source || "") });
    ensureFolderAncestorsInSet(folders, fileParentPath(path));
  }

  const collapsedFolderPaths: string[] = [];
  for (const folder of raw.collapsedFolderPaths || []) {
    const normalized = normalizeFolderPath(folder);
    if (normalized !== rootPath && folders.has(normalized)) {
      collapsedFolderPaths.push(normalized);
    }
  }

  const selectedFolderPath = (() => {
    const selected = normalizeFolderPath(raw.selectedFolderPath || rootPath);
    return folders.has(selected) ? selected : rootPath;
  })();

  const lastOpenFileId = raw.lastOpenFileId && isVirtualFileId(raw.lastOpenFileId)
    ? raw.lastOpenFileId
    : null;

  return {
    workspaceId: raw.workspaceId,
    name: normalizeWorkspaceName(raw.name),
    updatedAt: buildWorkspaceUpdatedAt(raw.updatedAt),
    lastOpenFileId,
    rootPath,
    selectedFolderPath,
    folders: [...folders].sort((a, b) => a.localeCompare(b)),
    collapsedFolderPaths: [...new Set(collapsedFolderPaths)].sort((a, b) => a.localeCompare(b)),
    files: normalizedFiles.sort((a, b) => a.path.localeCompare(b.path)),
  };
}

function isFolderPathWithin(path: string, rootPath: string): boolean {
  const normalizedPath = normalizeFolderPath(path);
  const normalizedRoot = normalizeFolderPath(rootPath);
  return normalizedPath === normalizedRoot || normalizedPath.startsWith(`${normalizedRoot}/`);
}

function isFilePathWithin(path: string, folderPath: string): boolean {
  const normalizedPath = normalizeFilePath(path);
  const normalizedFolder = normalizeFolderPath(folderPath);
  return normalizedPath.startsWith(`${normalizedFolder}/`);
}

function withPathPrefix(path: string, fromPrefix: string, toPrefix: string): string {
  const normalizedFrom = normalizeFolderPath(fromPrefix);
  const normalizedTo = normalizeFolderPath(toPrefix);
  if (path === normalizedFrom) return normalizedTo;
  if (!path.startsWith(`${normalizedFrom}/`)) return path;
  return `${normalizedTo}${path.slice(normalizedFrom.length)}`;
}

function splitFilename(name: string): { stem: string; ext: string } {
  const normalized = normalizeSegment(name);
  if (!normalized.includes(".")) return { stem: normalized, ext: "" };
  const index = normalized.lastIndexOf(".");
  const stem = normalized.slice(0, index) || "untitled";
  const ext = normalized.slice(index);
  return { stem, ext };
}

function fileExistsAtPath(state: VirtualWorkspaceState, path: string, excludeFileId?: string): boolean {
  const normalized = normalizeFilePath(path);
  const existing = state.fileIdByPath.get(normalized);
  if (!existing) return false;
  if (excludeFileId && existing === excludeFileId) return false;
  return true;
}

function folderExistsAtPath(state: VirtualWorkspaceState, path: string, excludeFolderPath?: string): boolean {
  const normalized = normalizeFolderPath(path);
  if (!state.folders.has(normalized)) return false;
  if (excludeFolderPath && normalized === normalizeFolderPath(excludeFolderPath)) return false;
  return true;
}

function resolveUniqueFilePath(
  state: VirtualWorkspaceState,
  parentPath: string,
  filename: string,
  mode: "copy" | "create" | "move" | "rename",
  excludeFileId?: string,
): string {
  const parent = normalizeFolderPath(parentPath);
  const parsed = splitFilename(filename);
  const stem = parsed.stem || "untitled";
  const ext = parsed.ext || ".hlsl";
  const candidate = normalizeFilePath(`${parent}/${stem}${ext}`);
  if (!fileExistsAtPath(state, candidate, excludeFileId)) return candidate;

  if (mode === "copy") {
    const copyBase = `${stem}_copy`;
    const first = normalizeFilePath(`${parent}/${copyBase}${ext}`);
    if (!fileExistsAtPath(state, first, excludeFileId)) return first;
    for (let i = 2; i <= 9999; i += 1) {
      const next = normalizeFilePath(`${parent}/${copyBase}_${i}${ext}`);
      if (!fileExistsAtPath(state, next, excludeFileId)) return next;
    }
  }

  for (let i = 1; i <= 9999; i += 1) {
    const next = normalizeFilePath(`${parent}/${stem}_${i}${ext}`);
    if (!fileExistsAtPath(state, next, excludeFileId)) return next;
  }
  return normalizeFilePath(`${parent}/${stem}_${Date.now()}${ext}`);
}

function resolveUniqueFolderPath(
  state: VirtualWorkspaceState,
  parentPath: string,
  folderName: string,
  mode: "copy" | "move" | "rename",
  excludeFolderPath?: string,
): string {
  const parent = normalizeFolderPath(parentPath);
  const base = normalizeSegment(folderName) || "folder";
  const candidate = normalizeFolderPath(`${parent}/${base}`);
  if (!folderExistsAtPath(state, candidate, excludeFolderPath)) return candidate;

  if (mode === "copy") {
    const copyBase = `${base}_copy`;
    const first = normalizeFolderPath(`${parent}/${copyBase}`);
    if (!folderExistsAtPath(state, first, excludeFolderPath)) return first;
    for (let i = 2; i <= 9999; i += 1) {
      const next = normalizeFolderPath(`${parent}/${copyBase}_${i}`);
      if (!folderExistsAtPath(state, next, excludeFolderPath)) return next;
    }
  }

  for (let i = 1; i <= 9999; i += 1) {
    const next = normalizeFolderPath(`${parent}/${base}_${i}`);
    if (!folderExistsAtPath(state, next, excludeFolderPath)) return next;
  }
  return normalizeFolderPath(`${parent}/${base}_${Date.now()}`);
}

// Gives a file a new path (and so a new id), keeping its text.
function setVirtualFilePath(
  state: VirtualWorkspaceState,
  file: VirtualWorkspaceFile,
  targetPath: string,
): { ok: true; file: VirtualWorkspaceFile; previousFileId: string; previousPath: string } {
  const previousFileId = file.fileId;
  const previousPath = file.path;
  state.filesById.delete(previousFileId);
  state.fileIdByPath.delete(previousPath);
  file.path = targetPath;
  file.fileId = toVirtualFileId(targetPath);
  file.language = resolveVirtualLanguage(targetPath);
  state.filesById.set(file.fileId, file);
  state.fileIdByPath.set(file.path, file.fileId);
  state.sourceRevision += 1;
  return { ok: true, file, previousFileId, previousPath };
}

function createFileRecord(state: VirtualWorkspaceState, path: string, source: string): VirtualWorkspaceFile {
  const normalizedPath = normalizeFilePath(path);
  const file: VirtualWorkspaceFile = {
    fileId: toVirtualFileId(normalizedPath),
    path: normalizedPath,
    language: resolveVirtualLanguage(normalizedPath),
    source: String(source || ""),
  };
  ensureFolderAncestors(state, fileParentPath(normalizedPath));
  state.filesById.set(file.fileId, file);
  state.fileIdByPath.set(file.path, file.fileId);
  state.sourceRevision += 1;
  return file;
}

function remapFolderTree(
  state: VirtualWorkspaceState,
  sourceFolderPath: string,
  targetFolderPath: string,
): VirtualWorkspaceFileRemap[] {
  const source = normalizeFolderPath(sourceFolderPath);
  const target = normalizeFolderPath(targetFolderPath);
  const updatedFiles: VirtualWorkspaceFileRemap[] = [];

  const folderList = [...state.folders].filter((folder) => isFolderPathWithin(folder, source))
    .sort((a, b) => a.length - b.length);
  const nextFolders = new Set<string>();
  for (const folder of state.folders) {
    if (!isFolderPathWithin(folder, source)) nextFolders.add(folder);
  }
  for (const folder of folderList) {
    nextFolders.add(withPathPrefix(folder, source, target));
  }
  state.folders = nextFolders;

  const nextCollapsed = new Set<string>();
  for (const folder of state.collapsedFolderPaths) {
    if (!isFolderPathWithin(folder, source)) {
      nextCollapsed.add(folder);
      continue;
    }
    const mapped = withPathPrefix(folder, source, target);
    if (mapped !== state.rootPath) nextCollapsed.add(mapped);
  }
  state.collapsedFolderPaths = nextCollapsed;

  const sourceFiles = [...state.filesById.values()].filter((file) => isFilePathWithin(file.path, source));
  for (const file of sourceFiles) {
    const previousFileId = file.fileId;
    const previousPath = file.path;
    state.filesById.delete(previousFileId);
    state.fileIdByPath.delete(previousPath);

    const nextPath = withPathPrefix(previousPath, source, target);
    file.path = normalizeFilePath(nextPath);
    file.fileId = toVirtualFileId(file.path);
    file.language = resolveVirtualLanguage(file.path);

    state.filesById.set(file.fileId, file);
    state.fileIdByPath.set(file.path, file.fileId);
    updatedFiles.push({ previousFileId, previousPath, file });
  }
  if (updatedFiles.length) state.sourceRevision += 1;

  if (isFolderPathWithin(state.selectedFolderPath, source)) {
    state.selectedFolderPath = withPathPrefix(state.selectedFolderPath, source, target);
  }
  if (!state.folders.has(state.selectedFolderPath)) {
    state.selectedFolderPath = state.rootPath;
  }

  return updatedFiles;
}

export function isVirtualFileId(fileId: string): boolean {
  return String(fileId || "").startsWith(`${VIRTUAL_WORKSPACE_ROOT_PATH}/`);
}

/** An empty workspace collection, not connected to any storage (see `loadVirtualWorkspaceState`). */
export function createInitialVirtualWorkspaceState(versionDir: string): VirtualWorkspaceState {
  return buildEmptyState(`shader-ide.virtual-workspace:${String(versionDir || "")}`);
}

function hydrateStateFromStoreContents(state: VirtualWorkspaceState, contents: WorkspaceStoreContents): void {
  const snapshots = new Map<string, VirtualWorkspaceSnapshot>();
  for (const stored of contents.workspaces) {
    if (!snapshots.has(stored.id)) snapshots.set(stored.id, snapshotFromStored(stored));
  }
  const active = snapshots.get(String(contents.activeWorkspaceId || "")) || snapshots.values().next().value;
  if (!active) return;
  state.workspaceSnapshotsById = snapshots;
  hydrateStateFromWorkspaceSnapshot(state, active);
}

// The store connected to a loaded workspace state, and
// what that store holds as far as this tab knows (`saved`). A save sends only
// what changed since, and names the revision each workspace had: when
// another tab saved first, the store refuses it, this tab reads the store
// again and merges (`syncVirtualWorkspaceFromStore`), then saves the result.
// Kept beside the state rather than in it: the state is plain data that tests
// and the analyzer handle without any storage.
type SavedWorkspace = { meta: StoredWorkspaceMeta; metaKey: string; files: Map<string, string> };
type WorkspaceChannel = { postMessage(message: unknown): void; onmessage: ((event: MessageEvent) => void) | null };
type WorkspacePersistence = {
  store: WorkspaceStore;
  /** Load failed: nothing was read, so nothing may be written over it. */
  readOnly: boolean;
  saved: Map<string, SavedWorkspace>;
  savedActiveWorkspaceId: string | null;
  backedUp: number;
  /** Saves and reads, one at a time and in order. */
  queue: Promise<unknown>;
  storeChangedListeners: Set<() => void>;
  /** Tells the other tabs of this site that the store changed. */
  channel: WorkspaceChannel | null;
};
const persistenceByState = new WeakMap<VirtualWorkspaceState, WorkspacePersistence>();

function toStoredWorkspaceMeta(snapshot: VirtualWorkspaceSnapshot, revision: number): StoredWorkspaceMeta {
  return {
    id: snapshot.workspaceId,
    name: snapshot.name,
    updatedAt: snapshot.updatedAt,
    lastOpenFileId: snapshot.lastOpenFileId,
    rootPath: snapshot.rootPath,
    selectedFolderPath: snapshot.selectedFolderPath,
    folders: snapshot.folders,
    collapsedFolderPaths: snapshot.collapsedFolderPaths,
    revision,
  };
}

function snapshotFromStored(stored: StoredWorkspace): VirtualWorkspaceSnapshot {
  return normalizeWorkspaceSnapshot({
    workspaceId: stored.id,
    name: normalizeWorkspaceName(stored.name),
    updatedAt: buildWorkspaceUpdatedAt(stored.updatedAt),
    lastOpenFileId: stored.lastOpenFileId,
    rootPath: stored.rootPath,
    selectedFolderPath: stored.selectedFolderPath,
    folders: stored.folders,
    collapsedFolderPaths: stored.collapsedFolderPaths,
    files: stored.files,
  });
}

function savedFromStoreContents(contents: WorkspaceStoreContents): Map<string, SavedWorkspace> {
  const saved = new Map<string, SavedWorkspace>();
  for (const { files, ...meta } of contents.workspaces) {
    saved.set(meta.id, {
      meta,
      metaKey: storedWorkspaceMetaKey(meta),
      files: new Map(files.map((file) => [file.path, file.source])),
    });
  }
  return saved;
}

function snapshotFiles(snapshot: VirtualWorkspaceSnapshot): Map<string, string> {
  return new Map(snapshot.files.map((file) => [file.path, file.source]));
}

function sameFiles(a: Map<string, string>, b: Map<string, string>): boolean {
  if (a.size !== b.size) return false;
  for (const [path, source] of a) if (b.get(path) !== source) return false;
  return true;
}

function sortedJson(values: string[]): string {
  return JSON.stringify([...values].sort());
}

/** The user's content (name, folders, files) differs; view settings such as the selected folder do not count. */
function contentDiffersFromSaved(snapshot: VirtualWorkspaceSnapshot, saved: SavedWorkspace): boolean {
  return snapshot.name !== saved.meta.name
    || sortedJson(snapshot.folders) !== sortedJson(saved.meta.folders)
    || !sameFiles(snapshotFiles(snapshot), saved.files);
}

/** The name, or "name (2)", "name (3)", … when a workspace already has it. */
export function uniqueWorkspaceName(state: VirtualWorkspaceState, baseName: string): string {
  const taken = new Set([...state.workspaceSnapshotsById.values()].map((snapshot) => snapshot.name.trim().toLowerCase()));
  const base = normalizeWorkspaceName(baseName);
  let name = base;
  for (let n = 2; taken.has(name.toLowerCase()); n += 1) name = `${base} (${n})`;
  return name;
}

function defaultWorkspaceChannel(name: string): WorkspaceChannel | null {
  return typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(name);
}

/**
 * Reads the saved workspaces into a new state and connects it to its store;
 * later `persistVirtualWorkspaceState` calls save there. Runs before the first
 * analysis, so includes between workspace files resolve from the start.
 */
export async function loadVirtualWorkspaceState(
  versionDir: string,
  openStore: (storageKey: string) => Promise<WorkspaceStore> = openWorkspaceStore,
  openChannel: (name: string) => WorkspaceChannel | null = defaultWorkspaceChannel,
): Promise<VirtualWorkspaceState> {
  const state = createInitialVirtualWorkspaceState(versionDir);
  const persistence: WorkspacePersistence = {
    store: createMemoryWorkspaceStore(),
    readOnly: false,
    saved: new Map(),
    savedActiveWorkspaceId: null,
    backedUp: 0,
    queue: Promise.resolve(),
    storeChangedListeners: new Set(),
    channel: null,
  };
  try {
    persistence.store = await openStore(state.storageKey);
    const loaded = await persistence.store.load();
    hydrateStateFromStoreContents(state, loaded);
    persistence.saved = savedFromStoreContents(loaded);
    persistence.savedActiveWorkspaceId = loaded.activeWorkspaceId;
    persistence.backedUp = loaded.backedUp;
    persistence.channel = openChannel(state.storageKey);
    if (persistence.channel) persistence.channel.onmessage = () => notifyStoreChanged(persistence);
  } catch {
    persistence.readOnly = true;
  }
  persistenceByState.set(state, persistence);
  return state;
}

function notifyStoreChanged(persistence: WorkspacePersistence): void {
  for (const listener of persistence.storeChangedListeners) listener();
}

/**
 * Called when the store changed under this tab: another tab saved, or this
 * tab's save was refused because another tab saved first. The listener is
 * expected to call `syncVirtualWorkspaceFromStore` and refresh what it shows.
 */
export function onVirtualWorkspaceStoreChanged(state: VirtualWorkspaceState, listener: () => void): () => void {
  const persistence = persistenceByState.get(state);
  if (!persistence) return () => undefined;
  persistence.storeChangedListeners.add(listener);
  return () => persistence.storeChangedListeners.delete(listener);
}

function buildStoreChange(
  persistence: WorkspacePersistence,
  state: VirtualWorkspaceState,
): { change: WorkspaceStoreChange; next: Map<string, SavedWorkspace> } | null {
  const change: WorkspaceStoreChange = {
    expectedRevisions: {},
    activeWorkspaceId: state.activeWorkspaceId,
    putWorkspaces: [],
    deleteWorkspaceIds: [],
    putFiles: [],
    deleteFiles: [],
  };
  const next = new Map<string, SavedWorkspace>();
  for (const snapshot of state.workspaceSnapshotsById.values()) {
    const workspaceId = snapshot.workspaceId;
    const saved = persistence.saved.get(workspaceId);
    const files = snapshotFiles(snapshot);
    const putFiles = [...files]
      .filter(([path, source]) => saved?.files.get(path) !== source)
      .map(([path, source]) => ({ workspaceId, path, source }));
    const deleteFiles = [...(saved?.files.keys() ?? [])]
      .filter((path) => !files.has(path))
      .map((path) => ({ workspaceId, path }));
    const revision = saved ? saved.meta.revision : null;
    const meta = toStoredWorkspaceMeta(snapshot, (revision ?? 0) + 1);
    const metaKey = storedWorkspaceMetaKey(meta);
    if (saved && saved.metaKey === metaKey && putFiles.length === 0 && deleteFiles.length === 0) {
      next.set(workspaceId, saved);
      continue;
    }
    change.expectedRevisions[workspaceId] = revision;
    change.putWorkspaces.push(meta);
    change.putFiles.push(...putFiles);
    change.deleteFiles.push(...deleteFiles);
    next.set(workspaceId, { meta, metaKey, files });
  }
  for (const [workspaceId, saved] of persistence.saved) {
    if (next.has(workspaceId)) continue;
    change.expectedRevisions[workspaceId] = saved.meta.revision;
    change.deleteWorkspaceIds.push(workspaceId);
  }
  const unchanged = persistence.savedActiveWorkspaceId === state.activeWorkspaceId
    && Object.keys(change.expectedRevisions).length === 0;
  return unchanged ? null : { change, next };
}

async function saveNow(persistence: WorkspacePersistence, state: VirtualWorkspaceState): Promise<void> {
  // Built when its turn comes, from the state as it is then: a save waiting
  // behind another one sends everything changed up to that moment.
  const activeSnapshot = serializeActiveWorkspaceSnapshot(state);
  state.workspaceSnapshotsById.set(activeSnapshot.workspaceId, activeSnapshot);
  const built = buildStoreChange(persistence, state);
  if (!built) return;
  try {
    await persistence.store.commit(built.change);
  } catch (error) {
    // Another tab saved first: nothing was written. This tab merges and saves again.
    if (isWorkspaceConflictError(error)) notifyStoreChanged(persistence);
    else reportSaveResult(false);
    return;
  }
  persistence.saved = built.next;
  persistence.savedActiveWorkspaceId = built.change.activeWorkspaceId;
  reportSaveResult(true);
  persistence.channel?.postMessage({ type: "workspace-saved" });
}

export function resetVirtualWorkspaceState(state: VirtualWorkspaceState): void {
  const next = buildEmptyWorkspaceSnapshot(state.activeWorkspaceId, state.activeWorkspaceName);
  hydrateStateFromWorkspaceSnapshot(state, next);
}

/**
 * Saves what changed since the last save, in the background and in order.
 * The result reaches `onVirtualWorkspaceSaveResult`. A state that was not
 * loaded from a store (tests, embeds) is only updated in memory.
 */
export function persistVirtualWorkspaceState(state: VirtualWorkspaceState): void {
  const activeSnapshot = serializeActiveWorkspaceSnapshot(state);
  state.workspaceSnapshotsById.set(activeSnapshot.workspaceId, activeSnapshot);
  const persistence = persistenceByState.get(state);
  if (!persistence) return;
  if (persistence.readOnly) {
    reportSaveResult(false);
    return;
  }
  persistence.queue = persistence.queue.then(() => saveNow(persistence, state)).catch(() => undefined);
}

/** Resolves when every save and read started so far has finished. */
export async function flushVirtualWorkspaceSaves(state: VirtualWorkspaceState): Promise<void> {
  await persistenceByState.get(state)?.queue;
}

export type VirtualWorkspaceSyncResult = {
  /** Active workspace files whose text changed, that are new, or that are gone. */
  changedFileIds: string[];
  /** The active workspace was deleted in another tab; another one is active now. */
  activeReplaced: boolean;
  /** Both tabs changed the same file: this tab's version was kept as a new workspace. */
  conflictCopies: Array<{ name: string; copyName: string }>;
};

type MergeOutcome = { snapshot: VirtualWorkspaceSnapshot | null; conflict: boolean };

// Three-way: `saved` is what both tabs started from. A file changed on one
// side only takes that side; changed on both sides to different text is a
// conflict. View settings (selected folder, collapsed folders) stay this tab's.
function mergeWorkspace(
  saved: SavedWorkspace | null,
  mine: VirtualWorkspaceSnapshot | null,
  theirs: VirtualWorkspaceSnapshot | null,
): MergeOutcome {
  const mineChanged = mine ? !saved || contentDiffersFromSaved(mine, saved) : !!saved;
  const keepView = (snapshot: VirtualWorkspaceSnapshot): VirtualWorkspaceSnapshot => (mine
    ? {
      ...snapshot,
      selectedFolderPath: mine.selectedFolderPath,
      collapsedFolderPaths: mine.collapsedFolderPaths,
      lastOpenFileId: mine.lastOpenFileId,
    }
    : snapshot);
  if (!mineChanged) return { snapshot: theirs && keepView(theirs), conflict: false };
  if (!theirs) return { snapshot: mine, conflict: false }; // deleted there, changed here: keep it
  if (!mine) return { snapshot: theirs, conflict: false }; // deleted here, changed there: their work stays
  if (!saved) return { snapshot: theirs, conflict: true };

  const base = saved.files;
  const mineFiles = snapshotFiles(mine);
  const theirFiles = snapshotFiles(theirs);
  const files: Array<{ path: string; source: string }> = [];
  let conflict = false;
  for (const path of new Set([...base.keys(), ...mineFiles.keys(), ...theirFiles.keys()])) {
    const b = base.get(path);
    const m = mineFiles.get(path);
    const t = theirFiles.get(path);
    const source = m === b ? t : t === b || m === t ? m : undefined;
    if (m !== b && t !== b && m !== t) conflict = true;
    if (source !== undefined) files.push({ path, source });
  }
  const merged = normalizeWorkspaceSnapshot({
    ...theirs,
    name: mine.name !== saved.meta.name ? mine.name : theirs.name,
    folders: [...new Set([...theirs.folders, ...mine.folders])],
    files,
  });
  return { snapshot: keepView(merged), conflict };
}

/**
 * Reads the store again and merges what other tabs saved into this state.
 * Runs in the save queue, so it never interleaves with a save.
 */
export function syncVirtualWorkspaceFromStore(state: VirtualWorkspaceState): Promise<VirtualWorkspaceSyncResult> {
  const empty: VirtualWorkspaceSyncResult = { changedFileIds: [], activeReplaced: false, conflictCopies: [] };
  const persistence = persistenceByState.get(state);
  if (!persistence || persistence.readOnly) return Promise.resolve(empty);
  const run = persistence.queue.then(async () => mergeStoreContents(state, persistence, await persistence.store.load()));
  persistence.queue = run.catch(() => undefined);
  return run.catch(() => empty);
}

function mergeStoreContents(
  state: VirtualWorkspaceState,
  persistence: WorkspacePersistence,
  loaded: WorkspaceStoreContents,
): VirtualWorkspaceSyncResult {
  const result: VirtualWorkspaceSyncResult = { changedFileIds: [], activeReplaced: false, conflictCopies: [] };
  const activeSnapshot = serializeActiveWorkspaceSnapshot(state);
  state.workspaceSnapshotsById.set(activeSnapshot.workspaceId, activeSnapshot);
  const activeId = activeSnapshot.workspaceId;
  const activeFilesBefore = snapshotFiles(activeSnapshot);
  const storedById = new Map(loaded.workspaces.map((workspace) => [workspace.id, workspace]));
  let nextActiveId = activeId;
  let activeTouched = false;

  const ids = new Set([...state.workspaceSnapshotsById.keys(), ...storedById.keys(), ...persistence.saved.keys()]);
  for (const workspaceId of ids) {
    const stored = storedById.get(workspaceId) ?? null;
    const saved = persistence.saved.get(workspaceId) ?? null;
    // Nobody else saved this workspace since this tab last did.
    if ((stored?.revision ?? null) === (saved?.meta.revision ?? null)) continue;
    const mine = state.workspaceSnapshotsById.get(workspaceId) ?? null;
    const theirs = stored ? snapshotFromStored(stored) : null;
    const merged = mergeWorkspace(saved, mine, theirs);
    if (workspaceId === activeId) activeTouched = true;
    if (merged.conflict && mine && workspaceId === activeId) {
      // Keep this tab's version whole, as a new workspace the user stays in;
      // the original takes the other tab's version.
      const copyName = uniqueWorkspaceName(state, mine.name);
      const copyId = createWorkspaceId();
      state.workspaceSnapshotsById.set(copyId, { ...mine, workspaceId: copyId, name: copyName });
      result.conflictCopies.push({ name: mine.name, copyName });
      nextActiveId = copyId;
    }
    const snapshot = merged.conflict ? theirs : merged.snapshot;
    if (snapshot) state.workspaceSnapshotsById.set(workspaceId, snapshot);
    else state.workspaceSnapshotsById.delete(workspaceId);
  }

  persistence.saved = savedFromStoreContents(loaded);
  persistence.savedActiveWorkspaceId = loaded.activeWorkspaceId;
  if (!activeTouched) {
    treatViewAsSaved(state, persistence);
    return result;
  }

  let next = state.workspaceSnapshotsById.get(nextActiveId);
  if (!next) {
    // Deleted in another tab, and nothing of it changed here.
    result.activeReplaced = true;
    next = state.workspaceSnapshotsById.values().next().value;
    if (!next) {
      next = buildEmptyWorkspaceSnapshot(createWorkspaceId(), DEFAULT_VIRTUAL_WORKSPACE_NAME);
      state.workspaceSnapshotsById.set(next.workspaceId, next);
    }
  }
  hydrateStateFromWorkspaceSnapshot(state, next);
  if (!result.activeReplaced) {
    const filesAfter = snapshotFiles(next);
    for (const path of new Set([...activeFilesBefore.keys(), ...filesAfter.keys()])) {
      if (filesAfter.get(path) !== activeFilesBefore.get(path)) result.changedFileIds.push(toVirtualFileId(path));
    }
  }
  treatViewAsSaved(state, persistence);
  return result;
}

// After a sync, a workspace that differs from the store only in this tab's
// view (selected and collapsed folders, last open file) and which workspace is
// open counts as saved. The view is still written with the next real change.
// Saving it right away made two tabs with different views save in turn, each
// save telling the other tab, without end (found 2026-12-03).
function treatViewAsSaved(state: VirtualWorkspaceState, persistence: WorkspacePersistence): void {
  for (const [workspaceId, saved] of persistence.saved) {
    const snapshot = workspaceId === state.activeWorkspaceId
      ? serializeActiveWorkspaceSnapshot(state)
      : state.workspaceSnapshotsById.get(workspaceId);
    if (!snapshot || contentDiffersFromSaved(snapshot, saved)) continue;
    saved.metaKey = storedWorkspaceMetaKey(toStoredWorkspaceMeta(snapshot, saved.meta.revision));
  }
  persistence.savedActiveWorkspaceId = state.activeWorkspaceId;
}

/** Entries the last load could not read and copied to a backup instead. */
export function countVirtualWorkspaceBackupsFromLoad(state: VirtualWorkspaceState): number {
  return persistenceByState.get(state)?.backedUp ?? 0;
}

export async function listVirtualWorkspaceBackups(state: VirtualWorkspaceState): Promise<WorkspaceStoreBackup[]> {
  return (await persistenceByState.get(state)?.store.listBackups()) ?? [];
}

export function listVirtualWorkspaceSummaries(state: VirtualWorkspaceState): VirtualWorkspaceSummary[] {
  const activeWorkspaceId = state.activeWorkspaceId;
  return [...state.workspaceSnapshotsById.values()]
    .map((snapshot) => buildWorkspaceSummary(snapshot))
    .sort((a, b) => {
      if (a.workspaceId === activeWorkspaceId && b.workspaceId !== activeWorkspaceId) return -1;
      if (b.workspaceId === activeWorkspaceId && a.workspaceId !== activeWorkspaceId) return 1;
      return a.name.localeCompare(b.name);
    });
}

export function setVirtualWorkspaceLastOpenFileId(state: VirtualWorkspaceState, fileId: string | null): void {
  state.lastOpenFileId = fileId && state.filesById.has(fileId) ? fileId : null;
}

export function createNamedVirtualWorkspace(state: VirtualWorkspaceState, name: string): VirtualWorkspaceSummary {
  state.workspaceSnapshotsById.set(state.activeWorkspaceId, serializeActiveWorkspaceSnapshot(state));
  const workspaceId = createWorkspaceId();
  const snapshot = buildEmptyWorkspaceSnapshot(workspaceId, normalizeWorkspaceName(name));
  state.workspaceSnapshotsById.set(workspaceId, snapshot);
  hydrateStateFromWorkspaceSnapshot(state, snapshot);
  return buildWorkspaceSummary(snapshot);
}

/** A new workspace with the open one's folders and files (their current text), opened. */
export function duplicateVirtualWorkspace(state: VirtualWorkspaceState, name: string): VirtualWorkspaceSummary {
  const source = serializeActiveWorkspaceSnapshot(state);
  state.workspaceSnapshotsById.set(state.activeWorkspaceId, source);
  const snapshot: VirtualWorkspaceSnapshot = {
    ...source,
    workspaceId: createWorkspaceId(),
    name: normalizeWorkspaceName(name),
    updatedAt: new Date().toISOString(),
    folders: [...source.folders],
    collapsedFolderPaths: [...source.collapsedFolderPaths],
    files: source.files.map((file) => ({ ...file })),
  };
  state.workspaceSnapshotsById.set(snapshot.workspaceId, snapshot);
  hydrateStateFromWorkspaceSnapshot(state, snapshot);
  return buildWorkspaceSummary(snapshot);
}

// Where shared contents open: never over the user's work. An
// empty active workspace takes them; a workspace with exactly these files is
// switched to (the same link opened again); otherwise a new workspace is made.
export function openVirtualWorkspaceForSharedFiles(
  state: VirtualWorkspaceState,
  files: Array<{ path: string; source: string }>,
  baseName: string,
): { workspaceId: string; name: string; outcome: "empty-active" | "same-content" | "created" } {
  state.workspaceSnapshotsById.set(state.activeWorkspaceId, serializeActiveWorkspaceSnapshot(state));
  if (state.filesById.size === 0) {
    return { workspaceId: state.activeWorkspaceId, name: state.activeWorkspaceName, outcome: "empty-active" };
  }
  const key = (list: Array<{ path: string; source: string }>) => JSON.stringify(
    list.map((file) => [normalizeFilePath(file.path), String(file.source ?? "")]).sort((a, b) => a[0].localeCompare(b[0])),
  );
  const wanted = key(files);
  for (const snapshot of state.workspaceSnapshotsById.values()) {
    if (key(snapshot.files) !== wanted) continue;
    hydrateStateFromWorkspaceSnapshot(state, snapshot);
    return { workspaceId: snapshot.workspaceId, name: snapshot.name, outcome: "same-content" };
  }
  const created = createNamedVirtualWorkspace(state, uniqueWorkspaceName(state, baseName));
  return { workspaceId: created.workspaceId, name: created.name, outcome: "created" };
}

export function renameVirtualWorkspace(
  state: VirtualWorkspaceState,
  workspaceId: string,
  rawName: string,
): { ok: true; workspace: VirtualWorkspaceSummary } | { ok: false; reason: string } {
  const normalizedId = String(workspaceId || "").trim();
  const snapshot = state.workspaceSnapshotsById.get(normalizedId);
  if (!snapshot) return { ok: false, reason: "Workspace does not exist." };

  const name = normalizeWorkspaceNameInput(rawName);
  if (!name) return { ok: false, reason: "Workspace name is empty." };

  const lower = name.toLowerCase();
  for (const summary of listVirtualWorkspaceSummaries(state)) {
    if (summary.workspaceId === normalizedId) continue;
    if (summary.name.trim().toLowerCase() === lower) {
      return { ok: false, reason: "Workspace name already exists." };
    }
  }

  if (normalizedId === state.activeWorkspaceId) {
    state.activeWorkspaceName = name;
    const activeSnapshot = serializeActiveWorkspaceSnapshot(state);
    state.workspaceSnapshotsById.set(normalizedId, activeSnapshot);
    return { ok: true, workspace: buildWorkspaceSummary(activeSnapshot) };
  }

  const updatedSnapshot = { ...snapshot, name, updatedAt: new Date().toISOString() };
  state.workspaceSnapshotsById.set(normalizedId, updatedSnapshot);
  return { ok: true, workspace: buildWorkspaceSummary(updatedSnapshot) };
}

export function deleteVirtualWorkspace(
  state: VirtualWorkspaceState,
  workspaceId: string,
): { ok: true; removedWorkspace: VirtualWorkspaceSummary; nextWorkspaceId: string | null } | { ok: false; reason: string } {
  const normalizedId = String(workspaceId || "").trim();
  const snapshot = state.workspaceSnapshotsById.get(normalizedId);
  if (!snapshot) return { ok: false, reason: "Workspace does not exist." };
  if (state.workspaceSnapshotsById.size <= 1) {
    return { ok: false, reason: "At least one workspace must remain." };
  }

  const removedWorkspace = buildWorkspaceSummary(snapshot);
  state.workspaceSnapshotsById.delete(normalizedId);

  if (normalizedId !== state.activeWorkspaceId) {
    return { ok: true, removedWorkspace, nextWorkspaceId: null };
  }

  const nextSnapshot = [...state.workspaceSnapshotsById.values()]
    .slice()
    .sort((a, b) => {
      const nameCompare = a.name.localeCompare(b.name);
      if (nameCompare !== 0) return nameCompare;
      return a.workspaceId.localeCompare(b.workspaceId);
    })[0];
  if (!nextSnapshot) {
    state.workspaceSnapshotsById.set(normalizedId, snapshot);
    return { ok: false, reason: "Workspace selection failed." };
  }

  hydrateStateFromWorkspaceSnapshot(state, nextSnapshot);
  return { ok: true, removedWorkspace, nextWorkspaceId: nextSnapshot.workspaceId };
}

export function switchVirtualWorkspace(
  state: VirtualWorkspaceState,
  workspaceId: string,
): VirtualWorkspaceSummary | null {
  state.workspaceSnapshotsById.set(state.activeWorkspaceId, serializeActiveWorkspaceSnapshot(state));
  const snapshot = state.workspaceSnapshotsById.get(String(workspaceId || "").trim());
  if (!snapshot) return null;
  hydrateStateFromWorkspaceSnapshot(state, snapshot);
  return buildWorkspaceSummary(snapshot);
}

export function listVirtualWorkspaceFolders(state: VirtualWorkspaceState): string[] {
  return [...state.folders].sort((a, b) => a.localeCompare(b));
}

export function listVirtualWorkspaceFiles(state: VirtualWorkspaceState): VirtualWorkspaceFile[] {
  return [...state.filesById.values()].sort((a, b) => a.path.localeCompare(b.path));
}

export function getVirtualFileById(state: VirtualWorkspaceState, fileId: string): VirtualWorkspaceFile | null {
  return state.filesById.get(fileId) || null;
}

export function getVirtualFileByPath(state: VirtualWorkspaceState, path: string): VirtualWorkspaceFile | null {
  const normalized = normalizeFilePath(path);
  const fileId = state.fileIdByPath.get(normalized);
  if (!fileId) return null;
  return state.filesById.get(fileId) || null;
}

export function selectVirtualWorkspaceFolder(state: VirtualWorkspaceState, path: string): string {
  const normalized = normalizeFolderPath(path);
  state.selectedFolderPath = state.folders.has(normalized) ? normalized : state.rootPath;
  return state.selectedFolderPath;
}

export function toggleVirtualWorkspaceFolderCollapsed(state: VirtualWorkspaceState, path: string): boolean {
  const normalized = normalizeFolderPath(path);
  if (normalized === state.rootPath) return false;
  if (!state.folders.has(normalized)) return false;
  if (state.collapsedFolderPaths.has(normalized)) {
    state.collapsedFolderPaths.delete(normalized);
    return false;
  }
  state.collapsedFolderPaths.add(normalized);
  return true;
}

export function createVirtualFolder(
  state: VirtualWorkspaceState,
  parentPath: string,
  rawFolderName: string,
): { ok: true; folderPath: string } | { ok: false; reason: string } {
  const name = normalizeSegment(rawFolderName);
  if (!name) return { ok: false, reason: "Folder name is empty." };
  const parent = normalizeFolderPath(parentPath || state.selectedFolderPath || state.rootPath);
  if (!state.folders.has(parent)) return { ok: false, reason: "Parent folder does not exist." };
  const folderPath = normalizeFolderPath(`${parent}/${name}`);
  if (state.folders.has(folderPath)) return { ok: false, reason: "Folder already exists." };
  ensureFolderAncestors(state, folderPath);
  state.selectedFolderPath = folderPath;
  return { ok: true, folderPath };
}

export function renameVirtualFolder(
  state: VirtualWorkspaceState,
  folderPath: string,
  rawFolderName: string,
): { ok: true; folderPath: string; previousFolderPath: string; fileRemaps: VirtualWorkspaceFileRemap[] } | { ok: false; reason: string } {
  const source = normalizeFolderPath(folderPath);
  if (source === state.rootPath) return { ok: false, reason: "Workspace root cannot be renamed." };
  if (!state.folders.has(source)) return { ok: false, reason: "Folder does not exist." };
  const parent = folderParentPath(source);
  if (!parent) return { ok: false, reason: "Folder parent is invalid." };
  const name = normalizeSegment(rawFolderName);
  if (!name) return { ok: false, reason: "Folder name is empty." };
  const target = resolveUniqueFolderPath(state, parent, name, "rename", source);
  const fileRemaps = remapFolderTree(state, source, target);
  state.selectedFolderPath = target;
  return { ok: true, folderPath: target, previousFolderPath: source, fileRemaps };
}

export function moveVirtualFolder(
  state: VirtualWorkspaceState,
  folderPath: string,
  targetParentPath: string,
): { ok: true; folderPath: string; previousFolderPath: string; fileRemaps: VirtualWorkspaceFileRemap[] } | { ok: false; reason: string } {
  const source = normalizeFolderPath(folderPath);
  if (source === state.rootPath) return { ok: false, reason: "Workspace root cannot be moved." };
  if (!state.folders.has(source)) return { ok: false, reason: "Folder does not exist." };
  const targetParent = normalizeFolderPath(targetParentPath || state.rootPath);
  if (!state.folders.has(targetParent)) return { ok: false, reason: "Target folder does not exist." };
  if (isFolderPathWithin(targetParent, source)) return { ok: false, reason: "Cannot move folder into itself." };
  const name = getVirtualFolderDisplayName(source);
  const target = resolveUniqueFolderPath(state, targetParent, name, "move", source);
  const fileRemaps = remapFolderTree(state, source, target);
  state.selectedFolderPath = target;
  return { ok: true, folderPath: target, previousFolderPath: source, fileRemaps };
}

export function copyVirtualFolder(
  state: VirtualWorkspaceState,
  folderPath: string,
  targetParentPath: string,
): { ok: true; folderPath: string; files: VirtualWorkspaceFile[] } | { ok: false; reason: string } {
  const source = normalizeFolderPath(folderPath);
  if (!state.folders.has(source)) return { ok: false, reason: "Folder does not exist." };
  const targetParent = normalizeFolderPath(targetParentPath || state.rootPath);
  if (!state.folders.has(targetParent)) return { ok: false, reason: "Target folder does not exist." };

  const folderName = getVirtualFolderDisplayName(source);
  const rootTarget = resolveUniqueFolderPath(state, targetParent, folderName, "copy");
  const sourceFolders = [...state.folders].filter((folder) => isFolderPathWithin(folder, source)).sort((a, b) => a.length - b.length);
  const sourceFiles = [...state.filesById.values()].filter((file) => isFilePathWithin(file.path, source));

  for (const folder of sourceFolders) {
    const mapped = withPathPrefix(folder, source, rootTarget);
    ensureFolderAncestors(state, mapped);
  }

  const createdFiles: VirtualWorkspaceFile[] = [];
  for (const file of sourceFiles) {
    const mappedPath = withPathPrefix(file.path, source, rootTarget);
    const created = createFileRecord(state, mappedPath, file.source);
    createdFiles.push(created);
  }
  state.selectedFolderPath = rootTarget;
  return { ok: true, folderPath: rootTarget, files: createdFiles };
}

export function deleteVirtualFolder(
  state: VirtualWorkspaceState,
  folderPath: string,
): { ok: true; removedFileIds: string[] } | { ok: false; reason: string } {
  const source = normalizeFolderPath(folderPath);
  if (source === state.rootPath) return { ok: false, reason: "Workspace root cannot be deleted." };
  if (!state.folders.has(source)) return { ok: false, reason: "Folder does not exist." };

  const removedFileIds: string[] = [];
  for (const file of [...state.filesById.values()]) {
    if (!isFilePathWithin(file.path, source)) continue;
    state.filesById.delete(file.fileId);
    state.fileIdByPath.delete(file.path);
    removedFileIds.push(file.fileId);
  }
  if (removedFileIds.length) state.sourceRevision += 1;

  for (const folder of [...state.folders]) {
    if (isFolderPathWithin(folder, source)) {
      state.folders.delete(folder);
    }
  }
  for (const folder of [...state.collapsedFolderPaths]) {
    if (isFolderPathWithin(folder, source)) {
      state.collapsedFolderPaths.delete(folder);
    }
  }

  const fallback = folderParentPath(source) || state.rootPath;
  if (isFolderPathWithin(state.selectedFolderPath, source) || !state.folders.has(state.selectedFolderPath)) {
    state.selectedFolderPath = state.folders.has(fallback) ? fallback : state.rootPath;
  }

  return { ok: true, removedFileIds };
}

export function createVirtualFile(
  state: VirtualWorkspaceState,
  parentPath: string,
  rawFileName: string,
  initialSource = "",
): { ok: true; file: VirtualWorkspaceFile } | { ok: false; reason: string } {
  const rawName = String(rawFileName || "").trim();
  const baseName = normalizeSegment(rawName);
  if (!baseName) return { ok: false, reason: "File name is empty." };
  const parent = normalizeFolderPath(parentPath || state.selectedFolderPath || state.rootPath);
  if (!state.folders.has(parent)) return { ok: false, reason: "Parent folder does not exist." };
  const fullPath = resolveUniqueFilePath(state, parent, baseName, "create");
  const file = createFileRecord(state, fullPath, initialSource);
  return { ok: true, file };
}

/**
 * Creates files that name each other, such as a template's .shader and the .hlsl
 * files it includes. `build` gives the group's files for a main file name (the main
 * file first). When a name is taken, the main name takes the first `_N` suffix at
 * which every file of the group is free, so the includes between them stay right.
 */
export function createVirtualFileGroup(
  state: VirtualWorkspaceState,
  parentPath: string,
  rawMainName: string,
  build: (mainName: string) => ReadonlyArray<{ fileName: string; source: string }>,
): { ok: true; files: VirtualWorkspaceFile[] } | { ok: false; reason: string } {
  const baseName = normalizeSegment(String(rawMainName || "").trim());
  if (!baseName) return { ok: false, reason: "File name is empty." };
  const parent = normalizeFolderPath(parentPath || state.selectedFolderPath || state.rootPath);
  if (!state.folders.has(parent)) return { ok: false, reason: "Parent folder does not exist." };
  const { stem, ext } = splitFilename(baseName);
  for (let i = 0; i <= 9999; i += 1) {
    const group = build(i === 0 ? `${stem || "untitled"}${ext}` : `${stem || "untitled"}_${i}${ext}`)
      .map((file) => ({ path: normalizeFilePath(`${parent}/${normalizeSegment(file.fileName)}`), source: file.source }));
    if (group.some((file) => fileExistsAtPath(state, file.path))) continue;
    return { ok: true, files: group.map((file) => createFileRecord(state, file.path, file.source)) };
  }
  return { ok: false, reason: "No free file name." };
}

export function renameVirtualFile(
  state: VirtualWorkspaceState,
  fileId: string,
  rawFileName: string,
): { ok: true; file: VirtualWorkspaceFile; previousFileId: string; previousPath: string } | { ok: false; reason: string } {
  const file = state.filesById.get(fileId);
  if (!file) return { ok: false, reason: "File does not exist." };
  const parent = fileParentPath(file.path);
  return setVirtualFilePath(state, file, resolveUniqueFilePath(state, parent, rawFileName, "rename", file.fileId));
}

export function moveVirtualFile(
  state: VirtualWorkspaceState,
  fileId: string,
  targetParentPath: string,
): { ok: true; file: VirtualWorkspaceFile; previousFileId: string; previousPath: string } | { ok: false; reason: string } {
  const file = state.filesById.get(fileId);
  if (!file) return { ok: false, reason: "File does not exist." };
  const targetParent = normalizeFolderPath(targetParentPath || state.rootPath);
  if (!state.folders.has(targetParent)) return { ok: false, reason: "Target folder does not exist." };
  const filename = getVirtualFileDisplayName(file.path);
  return setVirtualFilePath(state, file, resolveUniqueFilePath(state, targetParent, filename, "move", file.fileId));
}

/** Puts a file back at a path (undo of a move or rename), making the path's
 *  folders. When another file took the path meanwhile, this one gets a numbered name. */
export function relocateVirtualFile(
  state: VirtualWorkspaceState,
  fileId: string,
  targetPath: string,
): { ok: true; file: VirtualWorkspaceFile; previousFileId: string; previousPath: string } | { ok: false; reason: string } {
  const file = state.filesById.get(fileId);
  if (!file) return { ok: false, reason: "File does not exist." };
  const parent = fileParentPath(targetPath);
  ensureFolderAncestors(state, parent);
  return setVirtualFilePath(
    state,
    file,
    resolveUniqueFilePath(state, parent, getVirtualFileDisplayName(targetPath), "move", file.fileId),
  );
}

/** The folder counterpart of relocateVirtualFile. */
export function relocateVirtualFolder(
  state: VirtualWorkspaceState,
  folderPath: string,
  targetPath: string,
): { ok: true; folderPath: string; fileRemaps: VirtualWorkspaceFileRemap[] } | { ok: false; reason: string } {
  const source = normalizeFolderPath(folderPath);
  if (source === state.rootPath || !state.folders.has(source)) return { ok: false, reason: "Folder does not exist." };
  const parent = folderParentPath(targetPath) || state.rootPath;
  if (isFolderPathWithin(parent, source)) return { ok: false, reason: "Cannot move folder into itself." };
  ensureFolderAncestors(state, parent);
  const target = resolveUniqueFolderPath(state, parent, getVirtualFolderDisplayName(targetPath), "move", source);
  const fileRemaps = remapFolderTree(state, source, target);
  return { ok: true, folderPath: target, fileRemaps };
}

/** Makes a folder and the folders above it (restoring a deleted folder). */
export function ensureVirtualFolder(state: VirtualWorkspaceState, folderPath: string): void {
  ensureFolderAncestors(state, folderPath);
}

export function copyVirtualFile(
  state: VirtualWorkspaceState,
  fileId: string,
  targetParentPath: string,
): { ok: true; file: VirtualWorkspaceFile } | { ok: false; reason: string } {
  const source = state.filesById.get(fileId);
  if (!source) return { ok: false, reason: "File does not exist." };
  const targetParent = normalizeFolderPath(targetParentPath || state.rootPath);
  if (!state.folders.has(targetParent)) return { ok: false, reason: "Target folder does not exist." };
  const filename = getVirtualFileDisplayName(source.path);
  const targetPath = resolveUniqueFilePath(state, targetParent, filename, "copy");
  const file = createFileRecord(state, targetPath, source.source);
  return { ok: true, file };
}

export function deleteVirtualFile(
  state: VirtualWorkspaceState,
  fileId: string,
): { ok: true; fileId: string } | { ok: false; reason: string } {
  const file = state.filesById.get(fileId);
  if (!file) return { ok: false, reason: "File does not exist." };
  state.filesById.delete(fileId);
  state.fileIdByPath.delete(file.path);
  state.sourceRevision += 1;
  return { ok: true, fileId };
}

export function updateVirtualFileSource(state: VirtualWorkspaceState, fileId: string, source: string): void {
  const file = state.filesById.get(fileId);
  const next = String(source || "");
  if (!file || file.source === next) return;
  file.source = next;
  state.sourceRevision += 1;
}

/** The name an entry is saved under: only the characters the workspace keeps,
 *  and for a file the default extension when none was typed. The explorer's
 *  inline input shows it and checks it against the siblings before saving. */
export function resolveVirtualEntryName(kind: "file" | "folder", rawName: string): string {
  const normalized = normalizeSegment(rawName);
  if (kind === "folder" || !normalized) return normalized;
  // The same steps as resolveUniqueFilePath: no extension or an unsupported one gets .hlsl.
  const { stem, ext } = splitFilename(normalized);
  return normalizeFilePath(`${VIRTUAL_WORKSPACE_ROOT_PATH}/${stem || "untitled"}${ext || ".hlsl"}`).split("/").pop() || normalized;
}

export function getVirtualFileDisplayName(path: string): string {
  const normalized = normalizeFilePath(path);
  const index = normalized.lastIndexOf("/");
  return index >= 0 ? normalized.slice(index + 1) : normalized;
}

export function getVirtualFileParentPath(path: string): string {
  return fileParentPath(path);
}

export function getVirtualFolderDisplayName(path: string): string {
  const normalized = normalizeFolderPath(path);
  if (normalized === VIRTUAL_WORKSPACE_ROOT_PATH) return VIRTUAL_WORKSPACE_ROOT_PATH;
  const index = normalized.lastIndexOf("/");
  return index >= 0 ? normalized.slice(index + 1) : normalized;
}

export function listVirtualWorkspaceSupportedExtensions(): string[] {
  return [...VIRTUAL_WORKSPACE_ALLOWED_EXTENSIONS].sort((a, b) => a.localeCompare(b));
}
