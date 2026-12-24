import {
  isVirtualFileId,
  listVirtualWorkspaceFiles,
  persistVirtualWorkspaceState,
  updateVirtualFileSource,
} from "../state/virtual-workspace-state";
import { getLiveModelForFile } from "./model-registry";
import type { RuntimeState } from "./runtime-state-types";

// An edit reaches the workspace 160 ms after the last
// keystroke (editor-document-controller `debounceUpdateDocument`). Anything
// that reads, replaces or leaves the workspace first takes the editor text of
// every open workspace file, synchronously, so no edit is lost to that delay:
// switching, creating or deleting a workspace, ZIP export, the share link, and
// leaving the page. The debounced update still runs (and finds nothing new).
export function commitPendingWorkspaceEdits(state: RuntimeState): number {
  let changed = 0;
  for (const file of listVirtualWorkspaceFiles(state.virtualWorkspace)) {
    if (!isVirtualFileId(file.fileId)) continue;
    const model = getLiveModelForFile(state, file.fileId);
    if (!model) continue;
    const text = String(model.getValue?.() ?? "");
    if (text === file.source) continue;
    updateVirtualFileSource(state.virtualWorkspace, file.fileId, text);
    changed += 1;
  }
  if (changed > 0) persistVirtualWorkspaceState(state.virtualWorkspace);
  return changed;
}
