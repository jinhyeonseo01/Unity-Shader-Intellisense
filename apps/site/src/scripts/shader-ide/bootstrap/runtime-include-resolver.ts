import { getVirtualFileById } from "../state/virtual-workspace-state";
import { createWorkspaceIncludeResolver, type WorkspaceIncludeResolver } from "../state/workspace-include-edges";
import type { RuntimeState } from "./runtime-state-types";

/** Include resolution of the analysis worker over the files this page knows (package files and the workspace). */
export function createRuntimeIncludeResolver(state: RuntimeState): WorkspaceIncludeResolver {
  return createWorkspaceIncludeResolver({
    isPackageFile: (fileId) => state.documentState.filesById.has(fileId),
    isWorkspaceFile: (fileId) => !!getVirtualFileById(state.virtualWorkspace, fileId),
  });
}
