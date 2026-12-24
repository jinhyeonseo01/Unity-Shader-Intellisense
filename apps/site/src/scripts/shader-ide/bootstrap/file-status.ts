import { buildFileStatusMessage } from "../viewer/loading-status";
import type { RuntimeState } from "./runtime-state-types";

/** What the status line says of an open file. */
export function fileStatusText(state: RuntimeState, fileId: string, lineCount: number): string {
  return buildFileStatusMessage(fileId, lineCount, {
    projectSymbolsReady: state.projectSymbolsReady,
    projectSymbolsFailed: state.projectSymbolsFailed,
  }, state.locale);
}
