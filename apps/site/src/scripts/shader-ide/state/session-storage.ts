export type ViewerTabCursor = {
  line: number;
  col: number;
};

export type WorkbenchSessionSnapshotV1<TPageId extends string = string> = {
  schemaVersion: "1";
  pageId: TPageId;
  openTabFileIds: string[];
  activeTabFileId: string | null;
  tabCursorByFileId: Record<string, ViewerTabCursor>;
  updatedAt: string;
};

const WORKBENCH_SESSION_STORAGE_KEY_PREFIX = "shader-ide.workbench-session.v1";

export function safeSessionStorageGet(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeSessionStorageSet(key: string, value: string): void {
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // Ignore storage failures in private mode or strict browser settings.
  }
}

export function safeSessionStorageRemove(key: string): void {
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Ignore storage failures in private mode or strict browser settings.
  }
}

export function toWorkbenchSessionStorageKey(versionDir: string, pageId: string): string {
  return `${WORKBENCH_SESSION_STORAGE_KEY_PREFIX}:${String(versionDir || "")}:${pageId}`;
}

export function normalizeTabCursor(line: number, col: number): ViewerTabCursor {
  return {
    line: Math.max(1, Math.floor(Number(line || 1))),
    col: Math.max(1, Math.floor(Number(col || 1))),
  };
}
