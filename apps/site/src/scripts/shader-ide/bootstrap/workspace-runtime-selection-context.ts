import type { DroppedItems } from "../workspace/dropped-files";
import { getViewerContextActions, type ViewerContextActionId } from "../viewer/context-menu";
import {
  getWorkspaceContextActions as getWorkspaceContextActionsCore,
  getWorkspaceTemplateActions,
  type WorkspaceContextActionId,
} from "../workspace/context-menu";
import { hideContextMenu as hideSharedContextMenu, showContextMenu } from "../../shared/ui/context-menu";
import {
  getVirtualFileById,
  isVirtualFileId,
  listVirtualWorkspaceFiles,
  listVirtualWorkspaceFolders,
  selectVirtualWorkspaceFolder,
  toggleVirtualWorkspaceFolderCollapsed,
} from "../state/virtual-workspace-state";
import {
  normalizeWorkspaceSelectionState,
  summarizeWorkspaceSelection,
  toWorkspaceFileSelectionKey,
  toWorkspaceFolderSelectionKey,
  type VirtualWorkspaceEntryKey,
} from "../state/workspace-selection-state";
import {
  renderVirtualWorkspacePanel,
  type VirtualWorkspaceContextTarget,
  type VirtualWorkspaceDragEntry,
  type WorkspaceInlineEditTexts,
} from "../ui/virtual-workspace-panel";
import type { RuntimeState } from "./runtime-state";
import { traceRuntime } from "../runtime-trace";

type TextFn = (
  state: RuntimeState,
  key: string,
  params?: Record<string, string | number>,
) => string;

type WorkspaceRuntimeSelectionContextDeps = {
  text: TextFn;
  openFile: (state: RuntimeState, fileId: string, focusLine?: number, focusCol?: number) => Promise<void>;
  renderFilesList: (activeFileId: string | null) => void;
  isEditWorkspacePageActive: () => boolean;
  onRunWorkspaceContextAction: (actionId: WorkspaceContextActionId, target: VirtualWorkspaceContextTarget) => Promise<void>;
  onRunViewerContextAction: (actionId: ViewerContextActionId, fileId: string) => Promise<void>;
  onDropWorkspaceEntries: (entries: VirtualWorkspaceDragEntry[], targetFolderPath: string, mode: "move" | "copy") => Promise<void>;
  onImportDroppedFiles: (items: DroppedItems, targetFolderPath: string) => Promise<void>;
  onInlineEditCommit: (name: string, refocus: boolean) => Promise<void>;
  onInlineEditCancel: (refocus: boolean) => void;
  onOpenWorkspaceMenu: (anchorEl: HTMLElement) => void;
  validateWorkspaceName: (name: string) => string | null;
  onNewStarterShader: () => void;
  onImportZip: () => void;
  persistVirtualWorkspaceState: () => void;
};

export type WorkspaceRuntimeSelectionContextController = {
  hideContextMenu: () => void;
  isCurrentFileLocalizableVirtual: () => boolean;
  isEditorEditableContext: () => boolean;
  updateWorkspaceSelectionBadge: () => void;
  resolvePrimaryWorkspaceSelectionTarget: () => Exclude<VirtualWorkspaceContextTarget, { kind: "empty" }> | null;
  resolveWorkspaceSelectionTargets: () => Exclude<VirtualWorkspaceContextTarget, { kind: "empty" }>[];
  renderWorkspaceFilesPanel: (activeFileId: string | null) => void;
  showViewerFileContextMenu: (fileId: string, point: { x: number; y: number }, options: { canOpen: boolean }) => void;
};

export function createWorkspaceRuntimeSelectionContextController(
  state: RuntimeState,
  deps: WorkspaceRuntimeSelectionContextDeps,
): WorkspaceRuntimeSelectionContextController {
  function hideContextMenu(): void {
    hideSharedContextMenu(state.layout.workspaceContextMenuEl);
  }

  function isCurrentFileLocalizableVirtual(): boolean {
    const currentFileId = state.documentState.currentFileId;
    return !!currentFileId && isVirtualFileId(currentFileId);
  }

  function isEditorEditableContext(): boolean {
    return deps.isEditWorkspacePageActive() && state.uiState.isEditable && isCurrentFileLocalizableVirtual();
  }

  function normalizeRuntimeWorkspaceSelection(): void {
    const selectionState = {
      selectedEntryKeys: state.workspaceSelectedEntryKeys,
      anchorKey: state.workspaceSelectionAnchorKey,
    };
    normalizeWorkspaceSelectionState(
      state.virtualWorkspace,
      selectionState,
      state.virtualWorkspace.selectedFolderPath || state.virtualWorkspace.rootPath,
    );
    state.workspaceSelectedEntryKeys = selectionState.selectedEntryKeys;
    state.workspaceSelectionAnchorKey = selectionState.anchorKey;
  }

  function updateWorkspaceSelectionBadge(): void {
    const badge = state.layout.filesSelectionSummaryEl;
    if (!deps.isEditWorkspacePageActive()) {
      badge.hidden = true;
      badge.textContent = "";
      badge.removeAttribute("title");
      return;
    }

    normalizeRuntimeWorkspaceSelection();
    const summary = summarizeWorkspaceSelection(state.workspaceSelectedEntryKeys);
    if (summary.total <= 1) {
      badge.hidden = true;
      badge.textContent = "";
      badge.removeAttribute("title");
      return;
    }

    badge.hidden = false;
    badge.textContent = deps.text(state, "workspace.selection.count", { count: summary.total });
    const detailParts: string[] = [];
    if (summary.fileCount > 0) {
      detailParts.push(
        deps.text(
          state,
          summary.fileCount === 1 ? "workspace.selection.detail.file.one" : "workspace.selection.detail.file.other",
          { count: summary.fileCount },
        ),
      );
    }
    if (summary.folderCount > 0) {
      detailParts.push(
        deps.text(
          state,
          summary.folderCount === 1 ? "workspace.selection.detail.folder.one" : "workspace.selection.detail.folder.other",
          { count: summary.folderCount },
        ),
      );
    }
    badge.title = detailParts.join(", ");
  }

  function getWorkspaceContextActions(target: VirtualWorkspaceContextTarget) {
    return getWorkspaceContextActionsCore(state.virtualWorkspace.rootPath, target, !!state.workspaceClipboard, state.locale);
  }

  function showWorkspaceContextMenu(
    target: VirtualWorkspaceContextTarget,
    point: { x: number; y: number },
  ): void {
    if (!deps.isEditWorkspacePageActive()) return;
    showContextMenu<WorkspaceContextActionId>({
      menuEl: state.layout.workspaceContextMenuEl,
      actions: getWorkspaceContextActions(target),
      point,
      onAction: (actionId) => {
        void deps.onRunWorkspaceContextAction(actionId, target);
      },
    });
  }

  // The empty workspace's "New from Template" button: the same list as the context
  // menu's submenu, making the file in the workspace root.
  function showWorkspaceTemplateMenu(point: { x: number; y: number }): void {
    if (!deps.isEditWorkspacePageActive()) return;
    const target: VirtualWorkspaceContextTarget = { kind: "folder", folderPath: state.virtualWorkspace.rootPath };
    showContextMenu<WorkspaceContextActionId>({
      menuEl: state.layout.workspaceContextMenuEl,
      actions: getWorkspaceTemplateActions(state.locale),
      point,
      onAction: (actionId) => {
        void deps.onRunWorkspaceContextAction(actionId, target);
      },
    });
  }

  function showViewerFileContextMenu(fileId: string, point: { x: number; y: number }, options: { canOpen: boolean }): void {
    traceRuntime("workspace", "show-viewer-file-context-menu", {
      fileId,
      x: point.x,
      y: point.y,
    });
    const entry = state.documentState.filesById.get(fileId);
    if (!entry) return;
    const canLocalize = !isVirtualFileId(fileId);
    showContextMenu<ViewerContextActionId>({
      menuEl: state.layout.workspaceContextMenuEl,
      actions: getViewerContextActions(state.locale, canLocalize, { canOpen: options.canOpen }),
      point,
      onAction: (actionId) => {
        void deps.onRunViewerContextAction(actionId, fileId);
      },
    });
  }

  function resolveWorkspaceTargetFromSelectionKey(
    key: VirtualWorkspaceEntryKey,
  ): Exclude<VirtualWorkspaceContextTarget, { kind: "empty" }> | null {
    if (key.startsWith("file:")) {
      const fileId = key.slice("file:".length);
      const file = getVirtualFileById(state.virtualWorkspace, fileId);
      if (!file) return null;
      return { kind: "file", fileId, filePath: file.path };
    }
    if (key.startsWith("folder:")) {
      const folderPath = key.slice("folder:".length);
      if (!state.virtualWorkspace.folders.has(folderPath)) return null;
      return { kind: "folder", folderPath };
    }
    return null;
  }

  // Everything selected, except the root and what a selected folder already holds.
  function resolveWorkspaceSelectionTargets(): Exclude<VirtualWorkspaceContextTarget, { kind: "empty" }>[] {
    normalizeRuntimeWorkspaceSelection();
    const targets = [...state.workspaceSelectedEntryKeys]
      .map((key) => resolveWorkspaceTargetFromSelectionKey(key))
      .filter((target): target is Exclude<VirtualWorkspaceContextTarget, { kind: "empty" }> => !!target)
      .filter((target) => target.kind === "file" || target.folderPath !== state.virtualWorkspace.rootPath);
    const folders = targets.flatMap((target) => (target.kind === "folder" ? [target.folderPath] : []));
    return targets.filter((target) => {
      const path = target.kind === "file" ? target.filePath : target.folderPath;
      return !folders.some((folder) => path.startsWith(`${folder}/`));
    });
  }

  function resolvePrimaryWorkspaceSelectionTarget(): Exclude<VirtualWorkspaceContextTarget, { kind: "empty" }> | null {
    normalizeRuntimeWorkspaceSelection();
    const anchorKey = state.workspaceSelectionAnchorKey;
    if (anchorKey && state.workspaceSelectedEntryKeys.has(anchorKey)) {
      const fromAnchor = resolveWorkspaceTargetFromSelectionKey(anchorKey);
      if (fromAnchor) return fromAnchor;
    }
    for (const key of state.workspaceSelectedEntryKeys) {
      const target = resolveWorkspaceTargetFromSelectionKey(key);
      if (target) return target;
    }
    return null;
  }

  function inlineEditTexts(): WorkspaceInlineEditTexts {
    const edit = state.workspaceInlineEdit;
    const labelKey = edit?.kind === "rename"
      ? (edit.target.kind === "file" ? "prompt.workspace.renameFile" : "prompt.workspace.renameFolder")
      : edit?.kind === "rename-workspace" ? "layout.workspaceSwitcher.rename.title"
        : edit?.kind === "create-file" ? "prompt.workspace.fileName" : "prompt.workspace.folderName";
    return {
      inputLabel: deps.text(state, labelKey),
      required: deps.text(state, "workspace.inline.required"),
      exists: (name) => deps.text(state, "workspace.inline.exists", { name }),
      savedAs: (name) => deps.text(state, "workspace.inline.savedAs", { name }),
      savedAsExtension: (name) => deps.text(state, "workspace.inline.savedAsExtension", { name }),
    };
  }

  function renderWorkspaceFilesPanel(activeFileId: string | null): void {
    traceRuntime("workspace", "render-files-panel", {
      activeFileId,
      selectedFolderPath: state.virtualWorkspace.selectedFolderPath,
    });
    state.layout.filesListEl.classList.remove("shader-ide-list--docs-sitemap");
    normalizeRuntimeWorkspaceSelection();
    renderVirtualWorkspacePanel({
      folders: listVirtualWorkspaceFolders(state.virtualWorkspace),
      files: listVirtualWorkspaceFiles(state.virtualWorkspace),
      query: state.uiState.filesQuery,
      activeFileId,
      selectedFolderPath: state.virtualWorkspace.selectedFolderPath,
      selectedEntryKeys: state.workspaceSelectedEntryKeys,
      selectionAnchorKey: state.workspaceSelectionAnchorKey,
      collapsedFolderPaths: state.virtualWorkspace.collapsedFolderPaths,
      listEl: state.layout.filesListEl,
      emptyEl: state.layout.filesEmptyEl,
      onToggleFolder: (folderPath) => {
        toggleVirtualWorkspaceFolderCollapsed(state.virtualWorkspace, folderPath);
        deps.persistVirtualWorkspaceState();
        deps.renderFilesList(state.documentState.currentFileId);
      },
      onSelectionChange: (selectedEntryKeys, selectionAnchorKey) => {
        state.workspaceSelectedEntryKeys = new Set(selectedEntryKeys);
        state.workspaceSelectionAnchorKey = selectionAnchorKey;
        updateWorkspaceSelectionBadge();
      },
      onSelectFolder: (folderPath) => {
        selectVirtualWorkspaceFolder(state.virtualWorkspace, folderPath);
        state.workspaceSelectedEntryKeys = new Set<VirtualWorkspaceEntryKey>([
          ...state.workspaceSelectedEntryKeys,
          toWorkspaceFolderSelectionKey(folderPath),
        ]);
        if (!state.workspaceSelectionAnchorKey) {
          state.workspaceSelectionAnchorKey = toWorkspaceFolderSelectionKey(folderPath);
        }
        updateWorkspaceSelectionBadge();
        deps.persistVirtualWorkspaceState();
        deps.renderFilesList(state.documentState.currentFileId);
      },
      onSelectFile: (fileId) => {
        state.workspaceSelectedEntryKeys = new Set<VirtualWorkspaceEntryKey>([
          toWorkspaceFileSelectionKey(fileId),
        ]);
        state.workspaceSelectionAnchorKey = toWorkspaceFileSelectionKey(fileId);
        updateWorkspaceSelectionBadge();
        void deps.openFile(state, fileId);
      },
      onContextMenu: (target, point) => {
        showWorkspaceContextMenu(target, point);
      },
      onDropEntries: (entries, targetFolderPath, mode) => {
        void deps.onDropWorkspaceEntries(entries, targetFolderPath, mode);
      },
      onDropExternal: (items, targetFolderPath) => {
        void deps.onImportDroppedFiles(items, targetFolderPath);
      },
      dragCountLabel: deps.text(state, "workspace.drag.count"),
      emptyGuide: {
        title: deps.text(state, "workspace.empty.title"),
        hint: deps.text(state, "workspace.empty.hint", { action: deps.text(state, "context.viewer.localize-to-workspace") }),
        newShaderLabel: deps.text(state, "workspace.empty.newShader"),
        newTemplateLabel: deps.text(state, "workspace.empty.newTemplate"),
        importZipLabel: deps.text(state, "workspace.empty.importZip"),
        onNewShader: deps.onNewStarterShader,
        onNewTemplate: showWorkspaceTemplateMenu,
        onImportZip: deps.onImportZip,
      },
      inlineEdit: state.workspaceInlineEdit,
      inlineEditTexts: inlineEditTexts(),
      onInlineEditInput: (draft) => {
        if (state.workspaceInlineEdit) state.workspaceInlineEdit.draft = draft;
      },
      onInlineEditCommit: (name, refocus) => {
        void deps.onInlineEditCommit(name, refocus);
      },
      onInlineEditCancel: (refocus) => deps.onInlineEditCancel(refocus),
      workspace: {
        name: state.virtualWorkspace.activeWorkspaceName,
        label: deps.text(state, "layout.workspaceSwitcher.aria"),
        onOpenMenu: deps.onOpenWorkspaceMenu,
        validateName: deps.validateWorkspaceName,
      },
    });
    updateWorkspaceSelectionBadge();
  }

  return {
    hideContextMenu,
    isCurrentFileLocalizableVirtual,
    isEditorEditableContext,
    updateWorkspaceSelectionBadge,
    resolvePrimaryWorkspaceSelectionTarget,
    resolveWorkspaceSelectionTargets,
    renderWorkspaceFilesPanel,
    showViewerFileContextMenu,
  };
}
