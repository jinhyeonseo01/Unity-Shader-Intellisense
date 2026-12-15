// Workspace save and restore (W1–W7, 2026-12-02): the user's work is never
// overwritten by a shared link, and saved state survives what the browser does.
import {
  countVirtualWorkspaceBackupsFromLoad,
  createInitialVirtualWorkspaceState,
  createVirtualFile,
  deleteVirtualWorkspace,
  flushVirtualWorkspaceSaves,
  getVirtualFileByPath,
  listVirtualWorkspaceFiles,
  listVirtualWorkspaceSummaries,
  loadVirtualWorkspaceState,
  onVirtualWorkspaceSaveResult,
  onVirtualWorkspaceStoreChanged,
  persistVirtualWorkspaceState,
  switchVirtualWorkspace,
  syncVirtualWorkspaceFromStore,
  setVirtualWorkspaceLastOpenFileId,
  updateVirtualFileSource,
  type VirtualWorkspaceState,
} from "../../../apps/site/src/scripts/shader-ide/state/virtual-workspace-state";
import {
  createMemoryWorkspaceStore,
  openWorkspaceStore,
  parseWorkspaceCollection,
  type WorkspaceStore,
  type WorkspaceStoreChange,
  type WorkspaceStoreContents,
} from "../../../apps/site/src/scripts/shader-ide/state/workspace-store";
import {
  migrateWorkspace,
  WORKSPACE_FORMAT_VERSION,
} from "../../../apps/site/src/scripts/shader-ide/state/workspace-format";
import {
  applyWorkspaceSharePayload,
  buildWorkspaceSharePayload,
} from "../../../apps/site/src/scripts/shader-ide/workspace/share-link";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function filesOf(workspace: VirtualWorkspaceState): string[] {
  return listVirtualWorkspaceFiles(workspace).map((file) => `${file.path}=${file.source}`).sort();
}

function checkSharedLinkKeepsUserWork(): void {
  const sender = createInitialVirtualWorkspaceState("fixture-sender");
  assert(createVirtualFile(sender, "Assets", "Shared.hlsl", "float shared;").ok, "sender file");
  const payload = buildWorkspaceSharePayload({ workspace: sender, openTabFileIds: [], activeTabFileId: null });

  // An empty active workspace takes the shared contents.
  const fresh = createInitialVirtualWorkspaceState("fixture-fresh");
  const intoEmpty = applyWorkspaceSharePayload(fresh, payload, "Shared");
  assert(intoEmpty.workspaceOutcome === "empty-active", `empty workspace reused, got ${intoEmpty.workspaceOutcome}`);
  assert(listVirtualWorkspaceSummaries(fresh).length === 1, "no extra workspace for an empty one");

  // The user's own work stays; the shared contents get a new workspace.
  const user = createInitialVirtualWorkspaceState("fixture-user");
  assert(createVirtualFile(user, "Assets", "Mine.hlsl", "float mine;").ok, "user file");
  const userWorkspaceId = user.activeWorkspaceId;
  const first = applyWorkspaceSharePayload(user, payload, "Shared");
  assert(first.workspaceOutcome === "created", `new workspace, got ${first.workspaceOutcome}`);
  assert(user.activeWorkspaceId !== userWorkspaceId, "shared contents open in another workspace");
  assert(filesOf(user).join() === "Assets/Shared.hlsl=float shared;", `shared files: ${filesOf(user).join()}`);
  const userSnapshot = user.workspaceSnapshotsById.get(userWorkspaceId);
  assert(userSnapshot?.files.length === 1 && userSnapshot.files[0].source === "float mine;", "user workspace kept");

  // The same link again switches to that workspace instead of adding another.
  const again = applyWorkspaceSharePayload(user, payload, "Shared");
  assert(again.workspaceOutcome === "same-content", `same link reuses, got ${again.workspaceOutcome}`);
  assert(listVirtualWorkspaceSummaries(user).length === 2, "still two workspaces");
}

// No BroadcastChannel: a real one keeps Node running.
const noChannel = () => null;

// A store that records each change and refuses commits while `failing` is set.
function createSpyStore(initial?: WorkspaceStoreContents) {
  const changes: WorkspaceStoreChange[] = [];
  const control = { failing: false };
  const memory = createMemoryWorkspaceStore(initial, { failCommit: () => control.failing });
  const store: WorkspaceStore = {
    kind: "memory",
    load: () => memory.load(),
    commit: (change) => {
      changes.push(change);
      return memory.commit(change);
    },
    listBackups: () => memory.listBackups(),
  };
  return { store, changes, control, contents: () => memory.contents() };
}

const SAVED: WorkspaceStoreContents = {
  activeWorkspaceId: "w-a",
  workspaces: [
    {
      id: "w-a", name: "A", updatedAt: "2026-12-01T00:00:00.000Z", lastOpenFileId: null,
      rootPath: "Assets", selectedFolderPath: "Assets", folders: ["Assets"], collapsedFolderPaths: [], revision: 1,
      files: [
        { path: "Assets/Common.hlsl", source: "float common;" },
        { path: "Assets/Main.hlsl", source: "#include \"Common.hlsl\"" },
      ],
    },
    {
      id: "w-b", name: "B", updatedAt: "2026-12-01T00:00:00.000Z", lastOpenFileId: null,
      rootPath: "Assets", selectedFolderPath: "Assets", folders: ["Assets"], collapsedFolderPaths: [], revision: 1,
      files: [{ path: "Assets/Other.hlsl", source: "float other;" }],
    },
  ],
};

async function save(workspace: VirtualWorkspaceState): Promise<void> {
  persistVirtualWorkspaceState(workspace);
  await flushVirtualWorkspaceSaves(workspace);
}

// Loading restores every workspace before anything else runs; an edit
// sends only that file; deleting a workspace deletes its files.
async function checkSavesSendOnlyChanges(): Promise<void> {
  const spy = createSpyStore(SAVED);
  const workspace = await loadVirtualWorkspaceState("fixture-diff", async () => spy.store, noChannel);
  assert(workspace.activeWorkspaceId === "w-a", "active workspace restored");
  assert(filesOf(workspace).length === 2, "files restored");
  assert(listVirtualWorkspaceSummaries(workspace).length === 2, "both workspaces restored");

  const main = getVirtualFileByPath(workspace, "Assets/Main.hlsl");
  assert(main, "Main.hlsl loaded");
  updateVirtualFileSource(workspace, main.fileId, "#include \"Common.hlsl\"\nfloat edited;");
  await save(workspace);
  const edit = spy.changes.at(-1)!;
  assert(edit.expectedRevisions["w-a"] === 1 && Object.keys(edit.expectedRevisions).join() === "w-a", "an edit names the revision it is based on");
  const written = edit.putFiles.map((file) => file.path).join();
  assert(written === "Assets/Main.hlsl", `edit wrote ${written}`);
  assert(edit.deleteFiles.length === 0 && edit.deleteWorkspaceIds.length === 0, "an edit deletes nothing");

  // Saving again sends at most the workspace settings (its time stamp).
  const before = spy.changes.length;
  await save(workspace);
  assert(spy.changes.slice(before).every((change) => change.putFiles.length === 0), "saving again writes no file");

  assert(deleteVirtualWorkspace(workspace, "w-b").ok, "delete B");
  await save(workspace);
  assert(spy.changes.at(-1)!.deleteWorkspaceIds.join() === "w-b", "B deleted from the store");
  const stored = spy.contents();
  const ids = stored.workspaces.map((entry) => entry.id).join();
  assert(ids === "w-a", `store keeps ${ids}`);
  const storedMain = stored.workspaces[0].files.find((file) => file.path === "Assets/Main.hlsl");
  assert(storedMain?.source.endsWith("float edited;"), "edit stored");
}

// A refused save is reported, and the next save sends what is still
// unsaved (a failed commit stores nothing, so the store is as it was).
async function checkSaveFailureIsReported(): Promise<void> {
  const results: boolean[] = [];
  const stop = onVirtualWorkspaceSaveResult((saved) => results.push(saved));
  const spy = createSpyStore(SAVED);
  const workspace = await loadVirtualWorkspaceState("fixture-save", async () => spy.store, noChannel);
  const common = getVirtualFileByPath(workspace, "Assets/Common.hlsl")!;
  updateVirtualFileSource(workspace, common.fileId, "float one;");
  await save(workspace);
  spy.control.failing = true;
  updateVirtualFileSource(workspace, common.fileId, "float two;");
  await save(workspace);
  spy.control.failing = false;
  updateVirtualFileSource(workspace, common.fileId, "float three;");
  await save(workspace);
  stop();
  assert(results.join() === "true,false,true", `listener saw ${results.join()}`);
  assert(spy.changes.at(-1)!.putFiles.some((file) => file.source === "float three;"), "the save after a failure sends the change");
  const stored = spy.contents();
  assert(stored.workspaces.length === 2, "full rewrite keeps every workspace");
  const storedCommon = stored.workspaces.find((entry) => entry.id === "w-a")!
    .files.find((file) => file.path === "Assets/Common.hlsl");
  assert(storedCommon?.source === "float three;", "latest text stored");
}

// Data that cannot be read is never written over.
async function checkUnreadableDataIsNeverOverwritten(): Promise<void> {
  assert(parseWorkspaceCollection("{not json") === null, "broken JSON is unreadable");
  assert(parseWorkspaceCollection(JSON.stringify({ version: 99, workspaces: [] })) === null, "a newer format is unreadable");
  assert(parseWorkspaceCollection(JSON.stringify({
    version: 1, rootPath: "Assets", folders: ["Assets"], files: [{ path: "Assets/Old.hlsl", source: "float old;" }],
  })) === null, "formats older than the first format step are not read");

  const results: boolean[] = [];
  const stop = onVirtualWorkspaceSaveResult((saved) => results.push(saved));
  let commits = 0;
  const broken: WorkspaceStore = {
    kind: "memory",
    load: async () => {
      throw new Error("cannot read");
    },
    commit: async () => {
      commits += 1;
    },
    listBackups: async () => [],
  };
  const workspace = await loadVirtualWorkspaceState("fixture-broken", async () => broken);
  assert(createVirtualFile(workspace, "Assets", "New.hlsl", "float n;").ok, "still editable in memory");
  await save(workspace);
  stop();
  assert(commits === 0, "nothing written over data that could not be read");
  assert(results.join() === "false", `the user is told it is not saved, got ${results.join()}`);
}

// A workspace as the site stored it in format 3 (v1.1.0), where a workspace
// file's id was `virtual:` and its path.
function format3Workspace(id: string) {
  return {
    id,
    name: "Toon",
    updatedAt: "2026-12-01T00:00:00.000Z",
    lastOpenFileId: "virtual:Assets/Toon.shader",
    rootPath: "Assets",
    selectedFolderPath: "Assets",
    folders: ["Assets"],
    collapsedFolderPaths: [],
    revision: 7,
    files: [{ path: "Assets/Toon.shader", source: "Shader \"Toon\" {}" }],
  };
}

function createMemoryLocalStorage() {
  const items = new Map<string, string>();
  return {
    items,
    get length() {
      return items.size;
    },
    key: (index: number) => [...items.keys()][index] ?? null,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      items.set(key, String(value));
    },
    removeItem: (key: string) => {
      items.delete(key);
    },
    clear: () => items.clear(),
  };
}

// Data of an older format is brought up to the current one when a store opens
// it and saved again in the current format, so the steps run only once.
async function checkOlderFormatsMigrateOnOpen(): Promise<void> {
  assert(migrateWorkspace(3, format3Workspace("w"))?.lastOpenFileId === "Assets/Toon.shader", "3 → 4: the last open file's id is its path");

  // Node has no IndexedDB, so `openWorkspaceStore` opens the localStorage store.
  const storage = createMemoryLocalStorage();
  const global = globalThis as { window?: unknown };
  global.window = { localStorage: storage };
  try {
    storage.setItem("fixture-format", JSON.stringify({
      version: 3,
      activeWorkspaceId: "w1",
      workspaces: [format3Workspace("w1"), { id: "w2", files: "not a list" }],
    }));
    const store = await openWorkspaceStore("fixture-format");
    assert(store.kind === "local-storage", `the localStorage store, got ${store.kind}`);
    const loaded = await store.load();
    assert(loaded.workspaces.length === 1 && loaded.workspaces[0].lastOpenFileId === "Assets/Toon.shader", "format 3 opens in the current format");
    assert(loaded.workspaces[0].files[0]?.source === "Shader \"Toon\" {}", "the files are kept");
    assert(loaded.backedUp === 1, `the workspace that cannot be read is reported, got ${loaded.backedUp}`);

    const saved = JSON.parse(storage.getItem("fixture-format") ?? "null");
    assert(saved?.version === WORKSPACE_FORMAT_VERSION, "saved again in the current format when opened");
    assert(saved.workspaces[0].lastOpenFileId === "Assets/Toon.shader", "what is saved is the migrated workspace");
    const backups = [...storage.items.keys()].filter((key) => key.startsWith("fixture-format:backup:"));
    assert(backups.length === 1 && storage.getItem(backups[0])?.includes("\"w2\""), "the value as it was is kept in a backup");

    const workspace = await loadVirtualWorkspaceState("fixture-format", () => openWorkspaceStore("fixture-format"), () => null);
    assert(workspace.lastOpenFileId === "Assets/Toon.shader", "the last open file opens again");
    assert(countVirtualWorkspaceBackupsFromLoad(workspace) === 0, "opening again runs no step and backs up nothing");
  } finally {
    delete global.window;
  }
}

// Two tabs on one store. `hub` stands in for BroadcastChannel between them.
async function openTwoTabs() {
  const spy = createSpyStore(SAVED);
  const tabs: Array<{ onmessage: ((event: MessageEvent) => void) | null }> = [];
  const openChannel = () => {
    const channel = {
      onmessage: null as ((event: MessageEvent) => void) | null,
      postMessage: (message: unknown) => {
        for (const other of tabs) if (other !== channel) other.onmessage?.({ data: message } as MessageEvent);
      },
    };
    tabs.push(channel);
    return channel;
  };
  const a = await loadVirtualWorkspaceState("fixture-tabs", async () => spy.store, openChannel);
  const b = await loadVirtualWorkspaceState("fixture-tabs", async () => spy.store, openChannel);
  return { spy, a, b };
}

function sourceIn(contents: WorkspaceStoreContents, workspaceId: string, path: string): string | undefined {
  return contents.workspaces.find((entry) => entry.id === workspaceId)?.files.find((file) => file.path === path)?.source;
}

// A save made from an outdated view never overwrites another tab's work.
async function checkTabsNeverOverwriteEachOther(): Promise<void> {
  // A tab is told when another one saved.
  {
    const { a, b } = await openTwoTabs();
    let told = 0;
    onVirtualWorkspaceStoreChanged(b, () => { told += 1; });
    updateVirtualFileSource(a, getVirtualFileByPath(a, "Assets/Main.hlsl")!.fileId, "float fromA;");
    await save(a);
    assert(told === 1, `the other tab is told, got ${told}`);
  }

  // Different files: the second save is refused, then both edits merge.
  {
    const { spy, a, b } = await openTwoTabs();
    let refused = 0;
    onVirtualWorkspaceStoreChanged(b, () => { refused += 1; });
    updateVirtualFileSource(a, getVirtualFileByPath(a, "Assets/Main.hlsl")!.fileId, "float mainFromA;");
    await save(a);
    refused = 0;
    updateVirtualFileSource(b, getVirtualFileByPath(b, "Assets/Common.hlsl")!.fileId, "float commonFromB;");
    await save(b);
    assert(refused === 1, "the outdated save is refused, not written");
    assert(sourceIn(spy.contents(), "w-a", "Assets/Common.hlsl") === "float common;", "store unchanged by the refused save");
    const result = await syncVirtualWorkspaceFromStore(b);
    assert(result.conflictCopies.length === 0, "different files are no conflict");
    assert(result.changedFileIds.join() === "Assets/Main.hlsl", `Main.hlsl reloads in B, got ${result.changedFileIds.join()}`);
    await save(b);
    const stored = spy.contents();
    assert(sourceIn(stored, "w-a", "Assets/Main.hlsl") === "float mainFromA;", "A's edit kept");
    assert(sourceIn(stored, "w-a", "Assets/Common.hlsl") === "float commonFromB;", "B's edit saved");
  }

  // The same file: B keeps its text in a copy; the original keeps A's.
  {
    const { spy, a, b } = await openTwoTabs();
    updateVirtualFileSource(a, getVirtualFileByPath(a, "Assets/Common.hlsl")!.fileId, "float fromA;");
    await save(a);
    updateVirtualFileSource(b, getVirtualFileByPath(b, "Assets/Common.hlsl")!.fileId, "float fromB;");
    await save(b);
    const result = await syncVirtualWorkspaceFromStore(b);
    assert(result.conflictCopies.length === 1 && result.conflictCopies[0].copyName === "A (2)", `copy made, got ${JSON.stringify(result.conflictCopies)}`);
    assert(result.changedFileIds.length === 0, "B's editors keep B's text");
    assert(b.activeWorkspaceName === "A (2)", "B continues in the copy");
    await save(b);
    const stored = spy.contents();
    const copy = stored.workspaces.find((entry) => entry.name === "A (2)");
    assert(copy && sourceIn(stored, copy.id, "Assets/Common.hlsl") === "float fromB;", "B's text saved in the copy");
    assert(sourceIn(stored, "w-a", "Assets/Common.hlsl") === "float fromA;", "A's text kept in the original");
  }

  // Tabs with different views (here the last open file) do not keep saving each other's revision:
  // after a sync, a difference in the view alone is not saved.
  {
    const { spy, a, b } = await openTwoTabs();
    let toldA = 0;
    onVirtualWorkspaceStoreChanged(a, () => { toldA += 1; });
    setVirtualWorkspaceLastOpenFileId(b, getVirtualFileByPath(b, "Assets/Common.hlsl")!.fileId);
    updateVirtualFileSource(a, getVirtualFileByPath(a, "Assets/Main.hlsl")!.fileId, "float mainFromA;");
    await save(a);
    const commitsBefore = spy.changes.length;
    await syncVirtualWorkspaceFromStore(b);
    await save(b);
    assert(spy.changes.length === commitsBefore, `a sync alone saves nothing, got ${spy.changes.length - commitsBefore} saves`);
    assert(toldA === 0, "the first tab is not told again");
    assert(b.lastOpenFileId === "Assets/Common.hlsl", `the second tab keeps its view, got ${b.lastOpenFileId}`);
    assert(getVirtualFileByPath(b, "Assets/Main.hlsl")?.source === "float mainFromA;", "the second tab has the first tab's edit");
    setVirtualWorkspaceLastOpenFileId(b, getVirtualFileByPath(b, "Assets/Main.hlsl")!.fileId);
    await save(b);
    assert(spy.changes.length === commitsBefore + 1, "a view change made afterwards is saved");
  }

  // Deleted here, edited there: the other tab's work stays.
  {
    const { spy, a, b } = await openTwoTabs();
    assert(switchVirtualWorkspace(a, "w-b"), "A opens B");
    updateVirtualFileSource(a, getVirtualFileByPath(a, "Assets/Other.hlsl")!.fileId, "float editedInA;");
    await save(a);
    assert(deleteVirtualWorkspace(b, "w-b").ok, "B deletes w-b");
    await save(b);
    await syncVirtualWorkspaceFromStore(b);
    await save(b);
    assert(sourceIn(spy.contents(), "w-b", "Assets/Other.hlsl") === "float editedInA;", "the edited workspace is not deleted");
  }
}

async function main(): Promise<void> {
  checkSharedLinkKeepsUserWork();
  await checkSavesSendOnlyChanges();
  await checkSaveFailureIsReported();
  await checkUnreadableDataIsNeverOverwritten();
  await checkOlderFormatsMigrateOnOpen();
  await checkTabsNeverOverwriteEachOther();
  process.stdout.write("[check-workspace-persistence] ok\n");
}

main().catch((error) => {
  process.stderr.write(`[check-workspace-persistence] ${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
