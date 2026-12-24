// The workspace button's menu: switch to another workspace, and make, copy,
// rename or delete one.
import { Check, CopyPlus, FileCode, FolderPlus, PencilLine, Plus, Trash2, Upload } from "lucide";
import {
  buildWorkspaceTemplateFiles,
  listWorkspaceFileTemplates,
  type WorkspaceFileTemplateId,
} from "@clerin/shader-engine/shaderlab/file-templates";
import { showContextMenu } from "../../shared/ui/context-menu";
import type { IconNode } from "../../shared/ui/lucide-icon";
import {
  createNamedVirtualWorkspace,
  createVirtualFileGroup,
  deleteVirtualWorkspace,
  duplicateVirtualWorkspace,
  isVirtualFileId,
  listVirtualWorkspaceFiles,
  listVirtualWorkspaceSummaries,
  persistVirtualWorkspaceState,
  setVirtualWorkspaceLastOpenFileId,
  switchVirtualWorkspace,
  uniqueWorkspaceName,
  type VirtualWorkspaceSummary,
} from "../state/virtual-workspace-state";
import { toWorkspaceFileSelectionKey } from "../state/workspace-selection-state";
import { confirmWorkspaceDanger, promptWorkspaceTextInput, type WorkspaceDialogApi } from "../workspace/file-prompts";
import type { OpenFileFn, TextFn } from "./controller-types";
import { commitPendingWorkspaceEdits } from "./pending-workspace-edits";
import type { RuntimeState } from "./runtime-state-types";
import type { WorkspaceRuntimeSyncController } from "./workspace-runtime-sync";

type WorkspaceSwitcherMenuActionId =
  | `switch:${string}`
  | "new-workspace"
  | "new-empty-workspace"
  | "new-starter-workspace"
  | "new-zip-workspace"
  | "duplicate-workspace"
  | "rename-workspace"
  | "delete-workspace";

// A new workspace can start with one shader to edit.
export const STARTER_TEMPLATE_ID = "shader-urp-unlit" satisfies WorkspaceFileTemplateId;

type WorkspaceSwitcherControllerDeps = {
  text: TextFn;
  dialogApi: WorkspaceDialogApi;
  setStatus: (state: RuntimeState, text: string) => void;
  openFile: OpenFileFn;
  renderFilesList: (activeFileId: string | null) => void;
  refreshWorkspaceIncludeGraph: (state: RuntimeState) => Promise<void>;
  clearEditWorkspaceRestoreState: () => void;
  sync: WorkspaceRuntimeSyncController;
  hideContextMenu: () => void;
  updateWorkspaceSelectionBadge: () => void;
  resetWorkspaceSelectionState: () => void;
  clearVirtualWorkspaceBridgeState: () => void;
  openZipPickerForNewWorkspace: () => void;
  importWorkspaceZip: (file: File) => Promise<void>;
  renameWorkspaceInline: () => void;
};

export type WorkspaceSwitcherController = {
  showWorkspaceSwitcherMenu: (anchorEl: HTMLElement) => void;
  validateWorkspaceName: (value: string, excludeWorkspaceId?: string) => string | null;
  importZipIntoNewWorkspace: (file: File) => Promise<void>;
};

export function createWorkspaceSwitcherController(
  state: RuntimeState,
  deps: WorkspaceSwitcherControllerDeps,
): WorkspaceSwitcherController {
  function suggestNextWorkspaceName(): string {
    const existingNames = new Set(
      listVirtualWorkspaceSummaries(state.virtualWorkspace)
        .map((summary) => normalizeWorkspaceNameCandidate(summary.name).toLowerCase())
        .filter((name) => !!name),
    );
    for (let index = 1; index <= 9999; index += 1) {
      const candidate = deps.text(state, "workspace.switcher.defaultName", { index });
      if (!existingNames.has(candidate.trim().toLowerCase())) {
        return candidate;
      }
    }
    return deps.text(state, "workspace.switcher.defaultName", { index: Date.now() });
  }

  function normalizeWorkspaceNameCandidate(value: string): string {
    return String(value || "").trim().replace(/\s+/g, " ");
  }

  function validateWorkspaceName(value: string, excludeWorkspaceId?: string): string | null {
    const normalized = normalizeWorkspaceNameCandidate(value);
    if (!normalized) {
      return deps.text(state, "layout.workspaceDialog.validation.required");
    }
    const lower = normalized.toLowerCase();
    const conflict = listVirtualWorkspaceSummaries(state.virtualWorkspace)
      .some((summary) => summary.workspaceId !== excludeWorkspaceId && normalizeWorkspaceNameCandidate(summary.name).toLowerCase() === lower);
    return conflict ? deps.text(state, "workspace.switcher.validation.duplicate") : null;
  }

  // "5 minutes ago", "yesterday": how long since a workspace last changed.
  function formatWorkspaceAge(updatedAt: string): string {
    const then = Date.parse(updatedAt);
    if (!Number.isFinite(then)) return "";
    const seconds = Math.round((then - Date.now()) / 1000);
    const abs = Math.abs(seconds);
    const [value, unit]: [number, Intl.RelativeTimeFormatUnit] = abs < 60 ? [0, "second"]
      : abs < 3600 ? [Math.round(seconds / 60), "minute"]
        : abs < 86_400 ? [Math.round(seconds / 3600), "hour"]
          : abs < 2_592_000 ? [Math.round(seconds / 86_400), "day"]
            : abs < 31_536_000 ? [Math.round(seconds / 2_592_000), "month"]
              : [Math.round(seconds / 31_536_000), "year"];
    return new Intl.RelativeTimeFormat(state.locale, { numeric: "auto" }).format(value, unit);
  }

  // Opened from the workspace button on the Assets row: the workspaces (the
  // open one checked, each with its file count and age, a box to search them),
  // then new (empty, with a starter shader, from a ZIP), duplicate, rename, delete.
  function showWorkspaceSwitcherMenu(anchorEl: HTMLElement): void {
    const rect = anchorEl.getBoundingClientRect();
    const summaries = listVirtualWorkspaceSummaries(state.virtualWorkspace);
    const activeWorkspaceId = state.virtualWorkspace.activeWorkspaceId;
    deps.hideContextMenu();
    showContextMenu<WorkspaceSwitcherMenuActionId>({
      menuEl: state.layout.workspaceContextMenuEl,
      search: {
        group: "workspaces",
        placeholder: deps.text(state, "layout.workspaceSwitcher.search"),
        emptyLabel: deps.text(state, "layout.workspaceSwitcher.noMatch"),
      },
      actions: [
        ...summaries.map((summary) => {
          const isActive = summary.workspaceId === activeWorkspaceId;
          const count = isActive ? state.virtualWorkspace.filesById.size : summary.fileCount;
          return {
            id: `switch:${summary.workspaceId}` as const,
            label: summary.name,
            detail: deps.text(state, count === 1 ? "workspace.switcher.detail.one" : "workspace.switcher.detail.other", {
              count,
              time: formatWorkspaceAge(summary.updatedAt),
            }),
            enabled: true,
            group: "workspaces",
            ...(isActive ? { icon: Check as IconNode } : {}),
          };
        }),
        {
          id: "new-workspace",
          label: deps.text(state, "layout.workspaceSwitcher.create.title"),
          enabled: true,
          group: "manage",
          icon: Plus as IconNode,
          submenu: [
            { id: "new-empty-workspace", label: deps.text(state, "layout.workspaceSwitcher.create.empty"), enabled: true, icon: FolderPlus as IconNode },
            { id: "new-starter-workspace", label: deps.text(state, "layout.workspaceSwitcher.create.starter"), enabled: true, icon: FileCode as IconNode },
            { id: "new-zip-workspace", label: deps.text(state, "layout.workspaceSwitcher.create.zip"), enabled: true, icon: Upload as IconNode },
          ],
        },
        {
          id: "duplicate-workspace",
          label: deps.text(state, "layout.workspaceSwitcher.duplicate.title"),
          enabled: true,
          group: "manage",
          icon: CopyPlus as IconNode,
        },
        {
          id: "rename-workspace",
          label: deps.text(state, "layout.workspaceSwitcher.rename.title"),
          enabled: true,
          group: "manage",
          icon: PencilLine as IconNode,
        },
        {
          id: "delete-workspace",
          label: deps.text(state, "layout.workspaceSwitcher.delete.title"),
          enabled: summaries.length > 1,
          danger: true,
          group: "danger",
          icon: Trash2 as IconNode,
        },
      ],
      point: { x: rect.left, y: rect.bottom + 2 },
      onAction: (actionId) => {
        if (actionId === "new-zip-workspace") {
          deps.openZipPickerForNewWorkspace();
          return;
        }
        const task = actionId === "new-empty-workspace" ? createWorkspaceFromSwitcher(null)
          : actionId === "new-starter-workspace" ? createWorkspaceFromSwitcher(STARTER_TEMPLATE_ID)
            : actionId === "duplicate-workspace" ? duplicateActiveWorkspace()
              : actionId === "rename-workspace" ? Promise.resolve(deps.renameWorkspaceInline())
                : actionId === "delete-workspace" ? deleteWorkspaceFromSwitcher()
                  : actionId.startsWith("switch:") ? switchWorkspaceById(actionId.slice("switch:".length))
                    : Promise.resolve();
        // The dialog or the re-render took focus with it: give it back to the button.
        void task.finally(() => {
          if (document.activeElement && document.activeElement !== document.body) return;
          state.layout.filesListEl.querySelector<HTMLElement>("[data-workspace-switcher]")?.focus({ preventScroll: true });
        });
      },
    });
  }

  // Leaves the open workspace for the one `change` opens (another, a new one or
  // a copy), closing the old workspace's tabs. Null: the change did not happen.
  async function enterWorkspace<T extends VirtualWorkspaceSummary | null>(change: () => T): Promise<T> {
    commitPendingWorkspaceEdits(state);
    setVirtualWorkspaceLastOpenFileId(
      state.virtualWorkspace,
      state.documentState.currentFileId && isVirtualFileId(state.documentState.currentFileId)
        ? state.documentState.currentFileId
        : null,
    );
    const previousVirtualFileIds = listVirtualWorkspaceFiles(state.virtualWorkspace).map((file) => file.fileId);
    const summary = change();
    if (!summary) return summary;
    deps.resetWorkspaceSelectionState();
    deps.clearVirtualWorkspaceBridgeState();
    deps.clearEditWorkspaceRestoreState();
    persistVirtualWorkspaceState(state.virtualWorkspace);
    await deps.refreshWorkspaceIncludeGraph(state);
    await deps.sync.syncVirtualWorkspaceRuntime({
      removedFileIds: previousVirtualFileIds,
      preferredOpenFileId: state.virtualWorkspace.lastOpenFileId,
      suppressGeneratedFallback: true,
      ignoreOpenFileFailure: true,
    });
    deps.updateWorkspaceSelectionBadge();
    return summary;
  }

  async function switchWorkspaceById(workspaceId: string): Promise<void> {
    const nextWorkspaceId = String(workspaceId || "").trim();
    if (!nextWorkspaceId || nextWorkspaceId === state.virtualWorkspace.activeWorkspaceId) return;
    const summary = await enterWorkspace(() => switchVirtualWorkspace(state.virtualWorkspace, nextWorkspaceId));
    if (summary) deps.setStatus(state, deps.text(state, "status.workspace.switch.done", { name: summary.name }));
  }

  // A new workspace, empty or with one starter shader that opens.
  async function createWorkspaceFromSwitcher(starterTemplateId: WorkspaceFileTemplateId | null): Promise<void> {
    commitPendingWorkspaceEdits(state);
    const name = await promptWorkspaceTextInput({
      title: deps.text(state, "workspace.switcher.prompt.title"),
      description: deps.text(state, "workspace.switcher.prompt.description"),
      defaultValue: suggestNextWorkspaceName(),
      submitLabel: deps.text(state, "layout.workspaceDialog.action.create"),
      cancelLabel: deps.text(state, "layout.workspaceDialog.action.cancel"),
      dialog: deps.dialogApi,
      validate: (value) => validateWorkspaceName(value),
    });
    if (name === null) return;
    const summary = await enterWorkspace(() => createNamedVirtualWorkspace(state.virtualWorkspace, name));
    const doneText = deps.text(state, "status.workspace.createWorkspace.done", { name: summary.name });
    if (!starterTemplateId) {
      deps.setStatus(state, doneText);
      return;
    }
    const template = listWorkspaceFileTemplates().find((entry) => entry.id === starterTemplateId);
    const fileName = template?.defaultFileName || "NewUnlit.shader";
    const created = createVirtualFileGroup(
      state.virtualWorkspace,
      state.virtualWorkspace.rootPath,
      fileName,
      (mainName) => buildWorkspaceTemplateFiles(mainName, starterTemplateId),
    );
    if (!created.ok) {
      deps.setStatus(state, doneText);
      return;
    }
    const main = created.files[0]!;
    const key = toWorkspaceFileSelectionKey(main.fileId);
    state.workspaceSelectedEntryKeys = new Set([key]);
    state.workspaceSelectionAnchorKey = key;
    await deps.sync.finalizeWorkspaceMutation({
      syncOptions: { preferredOpenFileId: main.fileId },
      statusText: doneText,
    });
  }

  // The open workspace's copy, named "<name> copy", opened on the same file.
  async function duplicateActiveWorkspace(): Promise<void> {
    const openFileId = state.documentState.currentFileId;
    const name = uniqueWorkspaceName(
      state.virtualWorkspace,
      deps.text(state, "workspace.switcher.duplicateName", { name: state.virtualWorkspace.activeWorkspaceName }),
    );
    const summary = await enterWorkspace(() => duplicateVirtualWorkspace(state.virtualWorkspace, name));
    if (openFileId && state.documentState.filesById.has(openFileId) && state.documentState.currentFileId !== openFileId) {
      await deps.openFile(state, openFileId);
    }
    deps.setStatus(state, deps.text(state, "status.workspace.duplicateWorkspace.done", { name: summary.name }));
  }

  // "New workspace from ZIP": named after the file, then the usual ZIP import into it.
  async function importZipIntoNewWorkspace(file: File): Promise<void> {
    const baseName = file.name.replace(/\.zip$/i, "") || suggestNextWorkspaceName();
    const name = uniqueWorkspaceName(state.virtualWorkspace, baseName);
    await enterWorkspace(() => createNamedVirtualWorkspace(state.virtualWorkspace, name));
    await deps.importWorkspaceZip(file);
  }

  async function deleteWorkspaceFromSwitcher(): Promise<void> {
    commitPendingWorkspaceEdits(state);
    const activeWorkspaceId = state.virtualWorkspace.activeWorkspaceId;
    const activeWorkspaceSummary = listVirtualWorkspaceSummaries(state.virtualWorkspace)
      .find((summary) => summary.workspaceId === activeWorkspaceId);
    if (!activeWorkspaceSummary) return;

    const confirmed = await confirmWorkspaceDanger({
      title: deps.text(state, "workspace.switcher.delete.prompt.title"),
      description: deps.text(state, "workspace.switcher.delete.prompt.description", {
        name: activeWorkspaceSummary.name,
      }),
      submitLabel: deps.text(state, "context.workspace.delete"),
      dialog: deps.dialogApi,
      texts: {
        actionCancel: deps.text(state, "layout.workspaceDialog.action.cancel"),
      },
    });
    if (!confirmed) return;

    const removedVirtualFileIds = listVirtualWorkspaceFiles(state.virtualWorkspace).map((file) => file.fileId);
    const removed = deleteVirtualWorkspace(state.virtualWorkspace, activeWorkspaceId);
    if (!removed.ok) {
      deps.setStatus(state, deps.text(state, "status.workspace.deleteWorkspace.failed", { reason: removed.reason }));
      return;
    }

    const switchedWorkspace = !!removed.nextWorkspaceId;
    if (switchedWorkspace) {
      deps.resetWorkspaceSelectionState();
      deps.clearEditWorkspaceRestoreState();
    }
    deps.clearVirtualWorkspaceBridgeState();
    persistVirtualWorkspaceState(state.virtualWorkspace);
    await deps.refreshWorkspaceIncludeGraph(state);
    if (switchedWorkspace) {
      await deps.sync.syncVirtualWorkspaceRuntime({
        removedFileIds: removedVirtualFileIds,
        preferredOpenFileId: state.virtualWorkspace.lastOpenFileId,
        suppressGeneratedFallback: true,
        ignoreOpenFileFailure: true,
      });
    }
    deps.updateWorkspaceSelectionBadge();
    deps.renderFilesList(state.documentState.currentFileId);
    deps.setStatus(
      state,
      deps.text(state, "status.workspace.deleteWorkspace.done", { name: removed.removedWorkspace.name }),
    );
  }

  return { showWorkspaceSwitcherMenu, validateWorkspaceName, importZipIntoNewWorkspace };
}
