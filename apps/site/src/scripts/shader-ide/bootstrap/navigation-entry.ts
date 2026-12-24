import type { ViewerNavigationEntry } from "./runtime-state-types";

export function normalizeNavEntry(fileId: string, line: number, col: number): ViewerNavigationEntry {
  return {
    fileId,
    line: Math.max(1, Math.floor(Number(line || 1))),
    col: Math.max(1, Math.floor(Number(col || 1))),
  };
}
