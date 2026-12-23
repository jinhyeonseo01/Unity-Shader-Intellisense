// The start page (Quick start tab), with the files of @clerin/shader-engine/data/start-files.
export const QUICK_START_TAB_ID = "__quick_start__";

export function isQuickStartTabId(fileId: string | null | undefined): boolean {
  return String(fileId || "") === QUICK_START_TAB_ID;
}
