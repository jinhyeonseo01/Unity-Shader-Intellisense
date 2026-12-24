import {
  buildWorkbenchRecentHistorySnapshot,
  parseWorkbenchRecentHistorySnapshot,
  persistWorkbenchRecentHistorySnapshot,
  toWorkbenchRecentHistoryStorageKey,
} from "../../../apps/site/src/scripts/shader-ide/state/recent-history-storage";
import { toWorkbenchSessionStorageKey } from "../../../apps/site/src/scripts/shader-ide/state/session-storage";
import { createWorkbenchPagesSessionController } from "../../../apps/site/src/scripts/shader-ide/bootstrap/workbench-pages-session";
import type { RuntimeState } from "../../../apps/site/src/scripts/shader-ide/bootstrap/runtime-state-types";
import type { ViewerWorkbenchPageId } from "../../../apps/site/src/scripts/shader-ide/state/workbench-state";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

class MemoryStorage {
  private readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.has(key) ? (this.values.get(key) || null) : null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }
}

function installWindowMocks(): {
  localStorage: MemoryStorage;
  sessionStorage: MemoryStorage;
} {
  const localStorage = new MemoryStorage();
  const sessionStorage = new MemoryStorage();
  const windowMock = {
    localStorage,
    sessionStorage,
    location: new URL("https://example.com/ide/"),
    history: {
      state: null,
      replaceState: (_state: unknown, _title: string, url?: string | URL | null) => {
        if (!url) return;
        windowMock.location = new URL(String(url), windowMock.location.origin);
      },
    },
  };
  (globalThis as { window: unknown }).window = windowMock;
  // The session keeps the title and the panels under the IDE in step with the address.
  (globalThis as { document: unknown }).document = { title: "", querySelectorAll: () => [] };
  return { localStorage, sessionStorage };
}

function createState(pageId: ViewerWorkbenchPageId): RuntimeState {
  return {
    root: {
      dataset: {},
    },
    manifest: {
      versionDir: "test-version",
    },
    workbenchPageRoutes: {
      code: "/ide/",
      edit: "/ide/workspaces/",
      index: "/ide/index/",
      graph: "/ide/graph/",
      docs: "/ide/docs/",
    },
    workbenchState: {
      openTabFileIds: [],
      activeTabFileId: null,
      activePageId: pageId,
    },
    documentState: {
      filesById: new Map([
        ["<A>/Main.hlsl", {}],
        ["<A>/Other.hlsl", {}],
        ["Assets/Test.hlsl", {}],
      ]),
      currentFileId: null,
    },
    tabCursorByFileId: new Map(),
    currentNav: null,
    graphSelectedFileId: null,
    activeHelpDocId: null,
    helpDocsById: new Map([
      ["workspace-files", { docId: "workspace-files" }],
    ]),
    indexQuery: "",
    indexKindFilter: "all",
    layout: {
      graphRootEl: {
        dataset: {},
      },
    },
    editor: {
      getModel: () => null,
      getPosition: () => null,
    },
  } as unknown as RuntimeState;
}

function readWindowLocation(): URL {
  return (globalThis as unknown as { window: { location: URL } }).window.location;
}

function writeWindowLocation(href: string): void {
  (globalThis as unknown as { window: { location: URL } }).window.location = new URL(href);
}

function createValidCodeRecentSnapshot() {
  return buildWorkbenchRecentHistorySnapshot({
    editorPageSnapshots: {
      code: {
        schemaVersion: "1",
        pageId: "code",
        openTabFileIds: ["<A>/Main.hlsl", "<A>/Other.hlsl"],
        activeTabFileId: "<A>/Other.hlsl",
        tabCursorByFileId: {
          "<A>/Other.hlsl": { line: 12, col: 4 },
        },
        updatedAt: "2026-03-14T00:00:00.000Z",
      },
    },
    graphSelectedFileId: "<A>/Main.hlsl",
    graphSettings: {
      down: 3,
      up: 1,
      showRedundant: false,
      groupFolders: true,
      view: "structure",
      structureSide: "up",
      direction: "TB",
      structureRedundant: true,
      structureGroupFolders: true,
    },
    activeHelpDocId: "workspace-files",
    indexQuery: "Light",
    indexKindFilter: "function",
  });
}

async function main() {
  const { localStorage, sessionStorage } = installWindowMocks();

  {
    const state = createState("code");
    const controller = createWorkbenchPagesSessionController(state);
    state.workbenchState.openTabFileIds = ["<A>/Main.hlsl"];
    state.workbenchState.activeTabFileId = "<A>/Main.hlsl";
    state.tabCursorByFileId.set("<A>/Main.hlsl", { line: 3, col: 7 });

    controller.persistSessionSnapshot(undefined, { resume: true });

    assert(
      sessionStorage.getItem(toWorkbenchSessionStorageKey("test-version", "code")) !== null,
      "persisting editor state with resume=true should write the per-page session snapshot",
    );
    assert(
      localStorage.getItem(toWorkbenchRecentHistoryStorageKey("test-version")) !== null,
      "persisting editor state with resume=true should also write the recent-history snapshot",
    );

    controller.clearRecentHistory();
    assert(
      sessionStorage.getItem(toWorkbenchSessionStorageKey("test-version", "code")) === null,
      "manual recent-history clear should remove the editor session snapshot",
    );
    assert(
      localStorage.getItem(toWorkbenchRecentHistoryStorageKey("test-version")) === null,
      "manual recent-history clear should remove the recent-history snapshot",
    );

    controller.persistSessionSnapshot();
    assert(
      sessionStorage.getItem(toWorkbenchSessionStorageKey("test-version", "code")) === null,
      "default persistence should stay suspended after manual clear until an explicit resume write occurs",
    );
    assert(
      localStorage.getItem(toWorkbenchRecentHistoryStorageKey("test-version")) === null,
      "default persistence should not recreate recent history immediately after manual clear",
    );

    controller.persistSessionSnapshot(undefined, { resume: true });
    assert(
      sessionStorage.getItem(toWorkbenchSessionStorageKey("test-version", "code")) !== null,
      "resume=true should re-enable persistence after manual clear",
    );
    assert(
      localStorage.getItem(toWorkbenchRecentHistoryStorageKey("test-version")) !== null,
      "resume=true should recreate recent history after manual clear",
    );
  }

  {
    const state = createState("code");
    const controller = createWorkbenchPagesSessionController(state);
    persistWorkbenchRecentHistorySnapshot("test-version", createValidCodeRecentSnapshot());

    assert(
      controller.restoreRecentHistoryForCurrentPage() === true,
      "valid code-page recent history should restore for the current editor surface",
    );
    assert(
      state.workbenchState.activeTabFileId === "<A>/Other.hlsl"
        && state.workbenchState.openTabFileIds.length === 2,
      "code-page restore should recover the last opened tabs and active tab",
    );
    assert(
      state.currentNav?.fileId === "<A>/Other.hlsl"
        && state.currentNav.line === 12
        && state.currentNav.col === 4,
      "code-page restore should recover the last stored cursor position as current navigation state",
    );
    assert(
      state.layout.graphRootEl.dataset.fileId === "<A>/Main.hlsl"
        && typeof state.layout.graphRootEl.dataset.rgSettings === "string",
      "code-page restore should still seed graph root and graph settings for the independent graph page",
    );
  }

  {
    const state = createState("docs");
    const controller = createWorkbenchPagesSessionController(state);
    persistWorkbenchRecentHistorySnapshot("test-version", createValidCodeRecentSnapshot());

    assert(
      controller.restoreRecentHistoryForCurrentPage() === true,
      "docs-page recent history should restore the active help document",
    );
    assert(
      state.activeHelpDocId === "workspace-files",
      "docs-page restore should recover the last active help document id",
    );
  }

  {
    const state = createState("code");
    const controller = createWorkbenchPagesSessionController(state);
    persistWorkbenchRecentHistorySnapshot("test-version", createValidCodeRecentSnapshot());

    assert(
      controller.primeRecentHistoryState() === true,
      "priming recent history should preload graph state even before current-page restore runs",
    );
    assert(
      state.graphSelectedFileId === "<A>/Main.hlsl"
        && state.layout.graphRootEl.dataset.fileId === "<A>/Main.hlsl"
        && typeof state.layout.graphRootEl.dataset.rgSettings === "string",
      "graph root and graph settings should be primed into runtime/dataset state independently of the active page",
    );
  }

  {
    const state = createState("edit");
    const controller = createWorkbenchPagesSessionController(state);
    state.workbenchState.openTabFileIds = ["<A>/Main.hlsl", "Assets/Test.hlsl"];
    state.workbenchState.activeTabFileId = "<A>/Main.hlsl";

    controller.persistSessionSnapshot(undefined, { resume: true });

    const editSessionRaw = sessionStorage.getItem(toWorkbenchSessionStorageKey("test-version", "edit"));
    assert(editSessionRaw, "edit-page persistence should still write a session snapshot");
    const editSession = JSON.parse(editSessionRaw) as {
      openTabFileIds: string[];
      activeTabFileId: string | null;
    };
    assert(
      editSession.openTabFileIds.length === 1 && editSession.openTabFileIds[0] === "Assets/Test.hlsl",
      "edit-page persistence should keep only virtual workspace tabs in restorable state",
    );
    assert(
      editSession.activeTabFileId === "Assets/Test.hlsl",
      "edit-page persistence should not keep a generated viewer file as the restored active tab",
    );

    controller.syncActiveFileQueryParam("<A>/Main.hlsl");
    assert(
      !new URL(String((globalThis as unknown as { window: { location: URL } }).window.location)).searchParams.has("file"),
      "workspaces route should not persist a generated viewer file into the URL query",
    );

    controller.syncActiveFileQueryParam("Assets/Test.hlsl");
    assert(
      new URL(String((globalThis as unknown as { window: { location: URL } }).window.location)).searchParams.get("file") === "Assets/Test.hlsl",
      "workspaces route should keep virtual workspace files addressable in the URL query",
    );
  }

  {
    const state = createState("code");
    const controller = createWorkbenchPagesSessionController(state);
    state.root.dataset.fileId = encodeURIComponent("<A>/Main.hlsl");
    state.root.dataset.initialAutoOpen = "true";
    state.root.dataset.preserveSourceRoutePath = "/ide/files/core/Main.hlsl/";
    writeWindowLocation("https://example.com/ide/files/core/Main.hlsl/");

    controller.syncActivePageRoutePath();
    assert(
      readWindowLocation().pathname === "/ide/files/core/Main.hlsl/",
      "source-file SEO routes should keep their route path during initial code-page sync",
    );

    controller.syncActiveFileQueryParam("<A>/Main.hlsl");
    assert(
      readWindowLocation().pathname === "/ide/files/core/Main.hlsl/"
        && !readWindowLocation().searchParams.has("file"),
      "source-file SEO routes should not rewrite the URL for the dataset initial file",
    );

    controller.syncActiveFileQueryParam("<A>/Other.hlsl");
    assert(
      readWindowLocation().pathname === "/ide/"
        && readWindowLocation().searchParams.get("file") === "<A>/Other.hlsl",
      "source-file SEO route preservation should stop once the user opens a different generated file",
    );
  }

  {
    const state = createState("code");
    const controller = createWorkbenchPagesSessionController(state);
    persistWorkbenchRecentHistorySnapshot("test-version", createValidCodeRecentSnapshot());
    controller.primeRecentHistoryState();
    state.workbenchState.openTabFileIds = ["<A>/Other.hlsl"];
    state.workbenchState.activeTabFileId = "<A>/Other.hlsl";

    controller.persistSessionSnapshot(undefined, { resume: true });

    const persisted = parseWorkbenchRecentHistorySnapshot(
      String(localStorage.getItem(toWorkbenchRecentHistoryStorageKey("test-version")) || ""),
    );
    assert(
      persisted?.graphSelectedFileId === "<A>/Main.hlsl"
        && persisted.graphSettings?.down === 3
        && persisted.graphSettings?.showRedundant === false,
      "persisting another page should preserve the already-primed graph root and graph settings",
    );
  }

  {
    const state = createState("code");
    const controller = createWorkbenchPagesSessionController(state);
    persistWorkbenchRecentHistorySnapshot(
      "test-version",
      buildWorkbenchRecentHistorySnapshot({
        editorPageSnapshots: {
          code: {
            schemaVersion: "1",
            pageId: "code",
            openTabFileIds: ["<Missing>/Ghost.hlsl"],
            activeTabFileId: "<Missing>/Ghost.hlsl",
            tabCursorByFileId: {},
            updatedAt: "2026-03-14T00:00:00.000Z",
          },
        },
      }),
    );
    sessionStorage.setItem(toWorkbenchSessionStorageKey("test-version", "code"), "keep-me");

    assert(
      controller.restoreRecentHistoryForCurrentPage() === false,
      "mismatched recent history should not restore into runtime state",
    );
    assert(
      localStorage.getItem(toWorkbenchRecentHistoryStorageKey("test-version")) === null,
      "mismatched recent history should evaporate the localStorage snapshot",
    );
    assert(
      sessionStorage.getItem(toWorkbenchSessionStorageKey("test-version", "code")) === null,
      "mismatched recent history should also clear persisted editor session snapshots",
    );
  }

  {
    const state = createState("code");
    const controller = createWorkbenchPagesSessionController(state);
    localStorage.setItem(
      toWorkbenchRecentHistoryStorageKey("test-version"),
      JSON.stringify({
        schemaVersion: "1",
        editorPageSnapshots: {},
        graphSelectedFileId: "<A>/Main.hlsl",
        graphSettings: {
          down: 2,
          up: 4,
          showRedundant: "yes",
          groupFolders: false,
          view: "structure",
          structureSide: "up",
          direction: "TB",
          structureRedundant: true,
          structureGroupFolders: false,
        },
        activeHelpDocId: null,
        indexQuery: "",
        indexKindFilter: "all",
        updatedAt: "2026-03-14T00:00:00.000Z",
      }),
    );

    assert(
      controller.primeRecentHistoryState() === false,
      "invalid graph settings should invalidate the whole recent-history snapshot",
    );
    assert(
      localStorage.getItem(toWorkbenchRecentHistoryStorageKey("test-version")) === null,
      "invalid graph settings should evaporate preserved recent history",
    );
  }

  {
    const state = createState("code");
    const controller = createWorkbenchPagesSessionController(state);
    sessionStorage.setItem(
      toWorkbenchSessionStorageKey("test-version", "code"),
      JSON.stringify({
        schemaVersion: "1",
        pageId: "code",
        openTabFileIds: ["<Missing>/Ghost.hlsl"],
        activeTabFileId: "<Missing>/Ghost.hlsl",
        tabCursorByFileId: {},
        updatedAt: "2026-03-14T00:00:00.000Z",
      }),
    );

    assert(
      controller.readSessionSnapshot("code") === null,
      "mismatched per-page session snapshots should be rejected",
    );
    assert(
      sessionStorage.getItem(toWorkbenchSessionStorageKey("test-version", "code")) === null,
      "mismatched per-page session snapshots should be removed from sessionStorage automatically",
    );
  }
}

void main();
