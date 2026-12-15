export type TabDropPlacement = "before" | "after";

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function ensureTabFileOpen(tabFileIds: string[], fileId: string): void {
  if (!tabFileIds.includes(fileId)) {
    tabFileIds.push(fileId);
  }
}

export function reorderTabFiles(
  tabFileIds: string[],
  draggedFileId: string,
  targetFileId: string,
  placement: TabDropPlacement,
): boolean {
  const fromIndex = tabFileIds.indexOf(draggedFileId);
  const targetIndex = tabFileIds.indexOf(targetFileId);
  if (fromIndex < 0 || targetIndex < 0 || fromIndex === targetIndex) return false;

  const [dragged] = tabFileIds.splice(fromIndex, 1);
  const normalizedTargetIndex = fromIndex < targetIndex ? targetIndex - 1 : targetIndex;
  const insertIndex = placement === "after" ? normalizedTargetIndex + 1 : normalizedTargetIndex;
  tabFileIds.splice(clamp(insertIndex, 0, tabFileIds.length), 0, dragged);
  return true;
}

export function moveTabFileToEnd(tabFileIds: string[], draggedFileId: string): boolean {
  const fromIndex = tabFileIds.indexOf(draggedFileId);
  if (fromIndex < 0 || fromIndex === tabFileIds.length - 1) return false;
  const [dragged] = tabFileIds.splice(fromIndex, 1);
  tabFileIds.push(dragged);
  return true;
}
