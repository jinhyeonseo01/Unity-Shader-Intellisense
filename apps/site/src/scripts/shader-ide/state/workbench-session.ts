import { normalizeTabCursor, type ViewerTabCursor, type WorkbenchSessionSnapshotV1 } from "./session-storage";

type CanRestoreFileId = (fileId: string) => boolean;

export function buildWorkbenchSessionSnapshot<TPageId extends string>(
  pageId: TPageId,
  openTabFileIds: string[],
  activeTabFileId: string | null,
  tabCursorByFileId: Map<string, ViewerTabCursor>,
  canRestoreFileId: CanRestoreFileId,
): WorkbenchSessionSnapshotV1<TPageId> {
  const dedupedOpenTabFileIds: string[] = [];
  const seen = new Set<string>();
  for (const fileId of openTabFileIds) {
    if (seen.has(fileId)) continue;
    if (!canRestoreFileId(fileId)) continue;
    seen.add(fileId);
    dedupedOpenTabFileIds.push(fileId);
  }

  const nextActiveTabFileId = activeTabFileId && canRestoreFileId(activeTabFileId)
    ? activeTabFileId
    : (dedupedOpenTabFileIds[0] || null);

  const serializedCursorByFileId: Record<string, ViewerTabCursor> = {};
  for (const [fileId, cursor] of tabCursorByFileId.entries()) {
    if (!canRestoreFileId(fileId)) continue;
    serializedCursorByFileId[fileId] = normalizeTabCursor(cursor.line, cursor.col);
  }

  return {
    schemaVersion: "1",
    pageId,
    openTabFileIds: dedupedOpenTabFileIds,
    activeTabFileId: nextActiveTabFileId,
    tabCursorByFileId: serializedCursorByFileId,
    updatedAt: new Date().toISOString(),
  };
}

function parseTabCursor(value: unknown): ViewerTabCursor | null {
  if (!value || typeof value !== "object") return null;
  const line = Number((value as { line?: unknown }).line);
  const col = Number((value as { col?: unknown }).col);
  if (!Number.isFinite(line) || !Number.isFinite(col)) return null;
  return normalizeTabCursor(line, col);
}

export function parseWorkbenchSessionSnapshotValue<TPageId extends string>(
  value: unknown,
  pageId: TPageId,
): WorkbenchSessionSnapshotV1<TPageId> | null {
  const parsed = value as Partial<WorkbenchSessionSnapshotV1<TPageId>> | null;
  if (!parsed || parsed.schemaVersion !== "1" || parsed.pageId !== pageId) return null;
  const openTabFileIds = Array.isArray(parsed.openTabFileIds)
    ? parsed.openTabFileIds.filter((fileId) => typeof fileId === "string")
    : [];
  const activeTabFileId = typeof parsed.activeTabFileId === "string" ? parsed.activeTabFileId : null;
  const tabCursorByFileId: Record<string, ViewerTabCursor> = {};
  if (parsed.tabCursorByFileId && typeof parsed.tabCursorByFileId === "object") {
    for (const [fileId, cursorValue] of Object.entries(parsed.tabCursorByFileId)) {
      if (typeof fileId !== "string") continue;
      const cursor = parseTabCursor(cursorValue);
      if (!cursor) continue;
      tabCursorByFileId[fileId] = cursor;
    }
  }
  return {
    schemaVersion: "1",
    pageId,
    openTabFileIds,
    activeTabFileId,
    tabCursorByFileId,
    updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : "",
  };
}

export function parseWorkbenchSessionSnapshot<TPageId extends string>(
  raw: string,
  pageId: TPageId,
): WorkbenchSessionSnapshotV1<TPageId> | null {
  try {
    return parseWorkbenchSessionSnapshotValue(JSON.parse(raw), pageId);
  } catch {
    return null;
  }
}

export function restoreWorkbenchSessionSnapshot<TPageId extends string>(
  snapshot: WorkbenchSessionSnapshotV1<TPageId>,
  canRestoreFileId: CanRestoreFileId,
): {
  openTabFileIds: string[];
  activeTabFileId: string | null;
  tabCursorByFileId: Map<string, ViewerTabCursor>;
} {
  const openTabFileIds: string[] = [];
  const seen = new Set<string>();
  for (const fileId of snapshot.openTabFileIds || []) {
    if (typeof fileId !== "string") continue;
    if (seen.has(fileId)) continue;
    if (!canRestoreFileId(fileId)) continue;
    seen.add(fileId);
    openTabFileIds.push(fileId);
  }

  const activeTabFileId = snapshot.activeTabFileId && canRestoreFileId(snapshot.activeTabFileId)
    ? snapshot.activeTabFileId
    : (openTabFileIds[0] || null);

  const tabCursorByFileId = new Map<string, ViewerTabCursor>();
  for (const [fileId, rawCursor] of Object.entries(snapshot.tabCursorByFileId || {})) {
    if (!canRestoreFileId(fileId)) continue;
    const cursor = parseTabCursor(rawCursor);
    if (!cursor) continue;
    tabCursorByFileId.set(fileId, cursor);
  }

  return {
    openTabFileIds,
    activeTabFileId,
    tabCursorByFileId,
  };
}
