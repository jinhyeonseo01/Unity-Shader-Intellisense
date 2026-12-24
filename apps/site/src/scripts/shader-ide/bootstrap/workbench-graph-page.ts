// The Graph page: which file is the root of the include graph, and its first drawing.
import type { ReferenceGraphManifest } from "@clerin/shader-include-graph/types";
import { SHADER_REFGRAPH_STATE_CHANGED_EVENT, dispatchShaderRefGraphSetRoot, type ShaderRefGraphStateChangedDetail } from "../graph/events";
import { listVirtualWorkspaceFiles } from "../state/virtual-workspace-state";
import { shaderStructureOf } from "./index-v6-bridge";
import type { RuntimeState } from "./runtime-state-types";
import type { WorkbenchPagesSessionController } from "./workbench-pages-session";

export type GraphPageDeps = {
  session: Pick<WorkbenchPagesSessionController, "buildWorkbenchNavigationUrl" | "isGraphPageActive" | "persistSessionSnapshot">;
  renderFilesList: (activeFileId: string | null) => void;
};

export type GraphPageController = {
  /** The file the page's element names as the root, if the viewer has it. */
  rootFileId: () => string | null;
  /** Writes the root to the page's element, which the graph reads when it is drawn first. */
  syncRootDataset: () => void;
  selectRoot: (fileId: string) => void;
  showFileInGraph: (fileId: string) => void;
  ensureMounted: () => Promise<void>;
};

export function createGraphPageController(state: RuntimeState, deps: GraphPageDeps): GraphPageController {
  function rootFileId(): string | null {
    const candidate = String(state.layout.graphRootEl.dataset.fileId || "").trim();
    return candidate && state.documentState.filesById.has(candidate) ? candidate : null;
  }

  function syncRootDataset(): void {
    state.layout.graphRootEl.dataset.viewerVersion = state.manifest.versionDir;
    const fileId = state.graphSelectedFileId
      || rootFileId()
      || state.manifest.initialFileId
      || state.manifest.files[0]?.fileId
      || "";
    if (fileId) {
      state.layout.graphRootEl.dataset.fileId = fileId;
    } else {
      delete state.layout.graphRootEl.dataset.fileId;
    }
  }

  function selectRoot(fileId: string): void {
    if (!fileId || !state.documentState.filesById.has(fileId)) return;
    state.graphSelectedFileId = fileId;
    syncRootDataset();
    deps.renderFilesList(fileId);
    deps.session.persistSessionSnapshot(undefined, { resume: true });
    dispatchShaderRefGraphSetRoot(state.layout.graphRootEl, { fileId });
  }

  // The viewer's files and include graph (Index v6, see bootstrap loadManifest) with the
  // workspace laid over them: its files, and their includes as the analysis worker resolves
  // them (`state.virtualIncludeEdgesBySource`). The graph page is read once per page load.
  function graphManifestWithWorkspace(): ReferenceGraphManifest {
    const workspaceFiles = listVirtualWorkspaceFiles(state.virtualWorkspace);
    return {
      files: [
        ...state.manifest.files,
        ...workspaceFiles.map((file) => ({
          fileId: file.fileId,
          fileKey: file.fileId,
          displayPath: file.path,
          language: file.language,
          workspace: true,
        })),
      ],
      includeGraph: [
        ...state.manifest.includeGraph,
        ...workspaceFiles.flatMap((file) => state.virtualIncludeEdgesBySource.get(file.fileId) || []),
      ],
    };
  }

  // "Show in Graph" (Shaders and workspace menus): the graph with this file as its root. From
  // another page it is a page load, as the feature navigation is, so the graph reads the
  // workspace as it is now (edits are committed on leaving the page).
  function showFileInGraph(fileId: string): void {
    if (!state.documentState.filesById.has(fileId)) return;
    if (state.workbenchState.activePageId === "graph") {
      selectRoot(fileId);
      return;
    }
    window.location.assign(deps.session.buildWorkbenchNavigationUrl("graph", { fileId }).toString());
  }

  async function ensureMounted(): Promise<void> {
    syncRootDataset();
    if (state.graphBootstrapped) return;
    if (state.graphBootstrapPromise) {
      await state.graphBootstrapPromise;
      return;
    }
    state.graphBootstrapPromise = import("../../reference-graph/reference-graph")
      .then(({ mountShaderReferenceGraphs }) => {
        // The graph moved to another file or changed its settings: mark the file, keep the session.
        state.layout.graphRootEl.addEventListener(SHADER_REFGRAPH_STATE_CHANGED_EVENT, (event: Event) => {
          const { fileId } = (event as CustomEvent<ShaderRefGraphStateChangedDetail>).detail;
          if (!deps.session.isGraphPageActive()) return;
          if (state.documentState.filesById.has(fileId)) state.graphSelectedFileId = fileId;
          deps.renderFilesList(fileId);
          deps.session.persistSessionSnapshot(undefined, { resume: true });
        });
        mountShaderReferenceGraphs([state.layout.graphRootEl], graphManifestWithWorkspace(), {
          menuEl: state.layout.workspaceContextMenuEl,
          loadShaderStructure: shaderStructureOf,
          treeListEl: state.layout.includeTreeListEl,
          findFile: () => {
            if (!state.sideViews.isShown("files")) state.sideViews.show("files");
            state.layout.filesSearchInputEl.focus();
            state.layout.filesSearchInputEl.select();
          },
        });
        state.graphBootstrapped = true;
      })
      .finally(() => {
        state.graphBootstrapPromise = null;
      });
    await state.graphBootstrapPromise;
  }

  return { rootFileId, syncRootDataset, selectRoot, showFileInGraph, ensureMounted };
}
