import type { ViewerWorkbenchPageId } from "./workbench-state";
import type { WorkbenchSessionSnapshotV1 } from "./session-storage";
import { parseWorkbenchSessionSnapshotValue } from "./workbench-session";
import {
  parseReferenceGraphSettingsValue,
  type ReferenceGraphSettings,
} from "@clerin/shader-include-graph/graph-settings";

type EditorWorkbenchPageId = Extract<ViewerWorkbenchPageId, "code" | "edit">;

export type WorkbenchRecentHistorySnapshotV1 = {
  schemaVersion: "1";
  editorPageSnapshots: Partial<Record<EditorWorkbenchPageId, WorkbenchSessionSnapshotV1<EditorWorkbenchPageId>>>;
  graphSelectedFileId: string | null;
  graphSettings: ReferenceGraphSettings | null;
  activeHelpDocId: string | null;
  indexQuery: string;
  indexKindFilter: string;
  updatedAt: string;
};

const WORKBENCH_RECENT_HISTORY_STORAGE_KEY_PREFIX = "shader-ide.workbench-recent-history.v1";

function safeLocalStorageGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeLocalStorageSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore browser storage failures; runtime state still works for the current page.
  }
}

function safeLocalStorageRemove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore browser storage failures; runtime state still works for the current page.
  }
}

export function toWorkbenchRecentHistoryStorageKey(versionDir: string): string {
  return `${WORKBENCH_RECENT_HISTORY_STORAGE_KEY_PREFIX}:${String(versionDir || "")}`;
}

export function buildWorkbenchRecentHistorySnapshot(input: {
  editorPageSnapshots?: Partial<Record<EditorWorkbenchPageId, WorkbenchSessionSnapshotV1<EditorWorkbenchPageId> | null | undefined>>;
  graphSelectedFileId?: string | null;
  graphSettings?: ReferenceGraphSettings | null;
  activeHelpDocId?: string | null;
  indexQuery?: string | null;
  indexKindFilter?: string | null;
}): WorkbenchRecentHistorySnapshotV1 {
  const editorPageSnapshots: WorkbenchRecentHistorySnapshotV1["editorPageSnapshots"] = {};
  const codeSnapshot = input.editorPageSnapshots?.code || null;
  const editSnapshot = input.editorPageSnapshots?.edit || null;
  if (codeSnapshot) {
    editorPageSnapshots.code = codeSnapshot;
  }
  if (editSnapshot) {
    editorPageSnapshots.edit = editSnapshot;
  }
  return {
    schemaVersion: "1",
    editorPageSnapshots,
    graphSelectedFileId: typeof input.graphSelectedFileId === "string" ? input.graphSelectedFileId : null,
    graphSettings: input.graphSettings
      ? parseReferenceGraphSettingsValue(input.graphSettings)
      : null,
    activeHelpDocId: typeof input.activeHelpDocId === "string" ? input.activeHelpDocId : null,
    indexQuery: typeof input.indexQuery === "string" ? input.indexQuery : "",
    indexKindFilter: typeof input.indexKindFilter === "string" && input.indexKindFilter.trim()
      ? input.indexKindFilter
      : "all",
    updatedAt: new Date().toISOString(),
  };
}

export function readWorkbenchRecentHistorySnapshotRaw(versionDir: string): string | null {
  return safeLocalStorageGet(toWorkbenchRecentHistoryStorageKey(versionDir));
}

export function parseWorkbenchRecentHistorySnapshot(raw: string): WorkbenchRecentHistorySnapshotV1 | null {
  try {
    const parsed = JSON.parse(raw) as Partial<WorkbenchRecentHistorySnapshotV1> | null;
    if (!parsed || parsed.schemaVersion !== "1") return null;
    const rawEditorSnapshots =
      parsed.editorPageSnapshots && typeof parsed.editorPageSnapshots === "object"
        ? parsed.editorPageSnapshots
        : {};
    const codeSnapshot = rawEditorSnapshots.code == null
      ? null
      : parseWorkbenchSessionSnapshotValue(rawEditorSnapshots.code, "code");
    const editSnapshot = rawEditorSnapshots.edit == null
      ? null
      : parseWorkbenchSessionSnapshotValue(rawEditorSnapshots.edit, "edit");
    if (rawEditorSnapshots.code != null && !codeSnapshot) return null;
    if (rawEditorSnapshots.edit != null && !editSnapshot) return null;
    const graphSettings = parsed.graphSettings == null
      ? null
      : parseReferenceGraphSettingsValue(parsed.graphSettings);
    if (parsed.graphSettings != null && !graphSettings) return null;
    return buildWorkbenchRecentHistorySnapshot({
      editorPageSnapshots: {
        code: codeSnapshot || undefined,
        edit: editSnapshot || undefined,
      },
      graphSelectedFileId: typeof parsed.graphSelectedFileId === "string" ? parsed.graphSelectedFileId : null,
      graphSettings,
      activeHelpDocId: typeof parsed.activeHelpDocId === "string" ? parsed.activeHelpDocId : null,
      indexQuery: typeof parsed.indexQuery === "string" ? parsed.indexQuery : "",
      indexKindFilter: typeof parsed.indexKindFilter === "string" ? parsed.indexKindFilter : "all",
    });
  } catch {
    return null;
  }
}

export function persistWorkbenchRecentHistorySnapshot(
  versionDir: string,
  snapshot: WorkbenchRecentHistorySnapshotV1,
): void {
  safeLocalStorageSet(
    toWorkbenchRecentHistoryStorageKey(versionDir),
    JSON.stringify(snapshot),
  );
}

export function clearWorkbenchRecentHistorySnapshot(versionDir: string): void {
  safeLocalStorageRemove(toWorkbenchRecentHistoryStorageKey(versionDir));
}
