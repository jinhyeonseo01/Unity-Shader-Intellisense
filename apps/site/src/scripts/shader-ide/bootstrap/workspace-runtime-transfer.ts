import { copyTreeRelativePath } from "./tree-copy-path";
import type { ViewerFilePayload } from "../types";
import {
  applyWorkspaceSharePayload as applyWorkspaceSharePayloadCore,
  buildWorkspaceSharePayload as buildWorkspaceSharePayloadCore,
  encodeWorkspaceSharePayload,
  resolveSharedWorkspaceFileId as resolveSharedWorkspaceFileIdCore,
  toWorkspaceRelativePath,
  type WorkspaceSharePayloadV1,
} from "../workspace/share-link";
import {
  getPathExtension as getPathExtensionCore,
  normalizeZipEntryPath as normalizeZipEntryPathCore,
  toWorkspaceImportPath as toWorkspaceImportPathCore,
  toWorkspaceExportPath as toWorkspaceExportPathCore,
} from "../workspace/zip-paths";
import {
  promptWorkspaceImportExtensions as promptWorkspaceImportExtensionsCore,
  promptWorkspaceReplace,
  type PartialWorkspacePromptTexts,
  type WorkspaceDialogApi,
} from "../workspace/file-prompts";
import {
  buildWorkspaceZipBytes,
  collectWorkspaceZipCandidates,
  tryReadWorkspaceZipArchive,
} from "../workspace/zip-transfer";
import { collectDroppedFiles, type DroppedFile, type DroppedItems } from "../workspace/dropped-files";
import {
  createVirtualFolder,
  createVirtualFile,
  deleteVirtualFile,
  getVirtualFileByPath,
  getVirtualFolderDisplayName,
  getVirtualFileParentPath,
  isVirtualFileId,
  listVirtualWorkspaceFiles,
  persistVirtualWorkspaceState,
  type VirtualWorkspaceFileRemap,
  updateVirtualFileSource,
} from "../state/virtual-workspace-state";
import {
  toWorkspaceFileSelectionKey,
  toWorkspaceFolderSelectionKey,
  type VirtualWorkspaceEntryKey,
} from "../state/workspace-selection-state";
import { WORKSPACE_IMPORT_EXTENSIONS } from "./constants";
import type { RuntimeState } from "./runtime-state";
import { commitPendingWorkspaceEdits } from "./pending-workspace-edits";
import { traceRuntime } from "../runtime-trace";
import { getLiveModelForFile } from "./model-registry";
import type { WorkspaceShareSnapshot } from "./workspace-runtime-controller";
import type { ViewerContextActionId } from "../viewer/context-menu";

type TextFn = (
  state: RuntimeState,
  key: string,
  params?: Record<string, string | number>,
) => string;

type WorkspaceRuntimeTransferDeps = {
  text: TextFn;
  dialogApi: WorkspaceDialogApi;
  setStatus: (state: RuntimeState, text: string) => void;
  openFile: (state: RuntimeState, fileId: string, focusLine?: number, focusCol?: number) => Promise<void>;
  loadFilePayload: (state: RuntimeState, fileId: string) => Promise<ViewerFilePayload>;
  triggerFileDownload: (fileName: string, content: string, mimeType?: string) => void;
  activateWorkspacePageForEditing: (fileId?: string) => boolean;
  showFileInGraph: (fileId: string) => void;
  finalizeWorkspaceMutation: (
    options: {
      statusText?: string;
      syncOptions?: {
        preferredOpenFileId?: string | null;
        fileRemaps?: VirtualWorkspaceFileRemap[];
        removedFileIds?: string[];
      };
      refreshFilesListOnly?: boolean;
    },
  ) => Promise<void>;
};

export type WorkspaceRuntimeTransferController = {
  runViewerContextAction: (actionId: ViewerContextActionId, fileId: string) => Promise<void>;
  exportWorkspaceZip: () => void;
  importWorkspaceZip: (file: File) => Promise<void>;
  importDroppedFiles: (items: DroppedItems, targetFolderPath: string) => Promise<void>;
  buildWorkspaceShareSnapshot: () => WorkspaceShareSnapshot;
  resolveSharedWorkspaceFileId: (pathOrId: string) => string | null;
  applyWorkspaceSharePayload: (
    payload: WorkspaceSharePayloadV1,
  ) => { restored: boolean; preferredFileId: string | null; fileCount: number; workspaceName: string };
};

export function createWorkspaceRuntimeTransferController(
  state: RuntimeState,
  deps: WorkspaceRuntimeTransferDeps,
): WorkspaceRuntimeTransferController {
  function buildWorkspacePromptTexts(): PartialWorkspacePromptTexts {
    return {
      importExtensionTitle: deps.text(state, "layout.workspaceDialog.importExtensions.title"),
      importExtensionPrompt: (summary: string, total: number) =>
        deps.text(state, "prompt.workspace.importExtensions", { summary, entries: total }),
      actionImport: deps.text(state, "layout.workspaceDialog.action.import"),
      actionCancel: deps.text(state, "layout.workspaceDialog.action.cancel"),
      importSelectionRequired: deps.text(state, "layout.workspaceDialog.validation.importSelectionRequired"),
    };
  }

  function toLocalizedWorkspacePath(fileId: string): string {
    const normalized = String(fileId || "").trim().replace(/\\/g, "/").replace(/^\/+/, "");
    // A copy goes under its package name (Localized/com.unity.render-pipelines.universal/...,
    // Localized/BUILTIN/...): a Packages/ folder in between would only lengthen every path,
    // and <> is not a folder name people type.
    const withoutRoot = normalized
      .replace(/^Packages\//, "")
      .replace(/^<([^>]+)>\//, "$1/")
      .replace(/^<([^>]+)>$/, "$1");
    const relative = withoutRoot || "localized.hlsl";
    return `${state.virtualWorkspace.rootPath}/Localized/${relative}`;
  }

  function normalizeZipEntryPath(path: string): string {
    return normalizeZipEntryPathCore(path);
  }

  function getPathExtension(path: string): string {
    return getPathExtensionCore(path);
  }

  function toWorkspaceImportPath(entryPath: string): string | null {
    return toWorkspaceImportPathCore(state.virtualWorkspace.rootPath, entryPath);
  }

  function toWorkspaceExportPath(workspacePath: string): string {
    return toWorkspaceExportPathCore(state.virtualWorkspace.rootPath, workspacePath);
  }

  function ensureVirtualFolderPath(folderPath: string): boolean {
    let cursor = state.virtualWorkspace.rootPath;
    const relative = toWorkspaceRelativePath(folderPath);
    if (!relative) return true;
    const segments = relative.split("/").filter(Boolean);
    for (const segment of segments) {
      const next = `${cursor}/${segment}`;
      if (!state.virtualWorkspace.folders.has(next)) {
        const folderCreated = createVirtualFolder(state.virtualWorkspace, cursor, segment);
        if (!folderCreated.ok) return false;
      }
      cursor = next;
    }
    return true;
  }

  async function localizeViewerFileToWorkspace(fileId: string): Promise<void> {
    if (isVirtualFileId(fileId)) {
      const canStay = deps.activateWorkspacePageForEditing(fileId);
      if (!canStay) return;
      await deps.openFile(state, fileId);
      deps.setStatus(state, deps.text(state, "status.localize.alreadyOpened"));
      return;
    }
    const entry = state.documentState.filesById.get(fileId);
    if (!entry) {
      deps.setStatus(state, deps.text(state, "status.localize.failedNotFound"));
      return;
    }
    const payload = await deps.loadFilePayload(state, fileId);
    const localizedPath = toLocalizedWorkspacePath(fileId);
    const existing = getVirtualFileByPath(state.virtualWorkspace, localizedPath);
    if (existing) {
      const canStay = deps.activateWorkspacePageForEditing(existing.fileId);
      if (!canStay) return;
      await deps.openFile(state, existing.fileId);
      deps.setStatus(state, deps.text(state, "status.localize.alreadyExists", { path: existing.path }));
      return;
    }

    const parentPath = getVirtualFileParentPath(localizedPath);
    const filename = localizedPath.split("/").pop() || "localized.hlsl";
    const ensured = ensureVirtualFolderPath(parentPath);
    if (!ensured) {
      deps.setStatus(state, deps.text(state, "status.localize.failedEnsureFolder"));
      return;
    }
    const created = createVirtualFile(state.virtualWorkspace, parentPath, filename, String(payload.source || ""));
    if (!created.ok) {
      deps.setStatus(state, deps.text(state, "status.localize.failedReason", { reason: created.reason }));
      return;
    }
    await deps.finalizeWorkspaceMutation({
      syncOptions: { preferredOpenFileId: created.file.fileId },
      statusText: deps.text(state, "status.localize.completed", { path: created.file.path }),
    });
    const canStay = deps.activateWorkspacePageForEditing(created.file.fileId);
    if (!canStay) return;
    await deps.openFile(state, created.file.fileId);
  }

  async function exportFileById(fileId: string): Promise<void> {
    const entry = state.documentState.filesById.get(fileId);
    if (!entry) {
      deps.setStatus(state, deps.text(state, "status.export.file.failedNotFound", { fileId }));
      return;
    }
    const model = getLiveModelForFile(state, fileId);
    const content = model
      ? String(model.getValue() || "")
      : String((await deps.loadFilePayload(state, fileId)).source || "");
    const fileName = fileId.split("/").at(-1) || "shader.hlsl";
    deps.triggerFileDownload(fileName, content);
    deps.setStatus(state, deps.text(state, "status.export.file.done", { fileName }));
  }

  async function runViewerContextAction(
    actionId: ViewerContextActionId,
    fileId: string,
  ): Promise<void> {
    if (actionId === "show-in-graph") {
      deps.showFileInGraph(fileId);
      return;
    }
    if (actionId === "open-file") {
      await deps.openFile(state, fileId);
      return;
    }
    if (actionId === "copy-relative-path") {
      await copyTreeRelativePath(state, deps, fileId);
      return;
    }
    if (actionId === "export-file") {
      await exportFileById(fileId);
      return;
    }
    if (actionId === "localize-to-workspace") {
      await localizeViewerFileToWorkspace(fileId);
    }
  }

  function exportWorkspaceZip(): void {
    commitPendingWorkspaceEdits(state);
    const files = listVirtualWorkspaceFiles(state.virtualWorkspace);
    if (files.length === 0) {
      deps.setStatus(state, deps.text(state, "status.workspace.export.skipped"));
      return;
    }
    const bytes = buildWorkspaceZipBytes(files, (workspacePath) => toWorkspaceExportPath(workspacePath));
    const blobBytes = new Uint8Array(bytes.length);
    blobBytes.set(bytes);
    const blob = new Blob([blobBytes], { type: "application/zip" });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const filename = `${state.manifest.versionDir}-workspace-${stamp}.zip`;
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    // Revoked on the next tick, as triggerFileDownload does; revoking right
    // after click() can cancel the download in some browsers.
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
    deps.setStatus(state, deps.text(state, "status.workspace.export.done", { count: files.length }));
  }

  async function importWorkspaceZip(file: File): Promise<void> {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const readArchive = tryReadWorkspaceZipArchive(bytes);
    if (!readArchive.ok) {
      deps.setStatus(state, deps.text(state, "status.workspace.import.failed", {
        message: readArchive.error || deps.text(state, "status.workspace.import.invalidArchive"),
      }));
      return;
    }

    const readableCandidates = collectWorkspaceZipCandidates({
      archive: readArchive.archive || {},
      importExtensions: WORKSPACE_IMPORT_EXTENSIONS,
      normalizeZipEntryPath,
      getPathExtension,
      toWorkspaceImportPath,
    });
    if (readableCandidates.length === 0) {
      deps.setStatus(state, deps.text(state, "status.workspace.import.skippedNoReadable"));
      return;
    }

    const importExtensions = await promptWorkspaceImportExtensionsCore(
      readableCandidates,
      deps.dialogApi,
      buildWorkspacePromptTexts(),
    );
    if (!importExtensions || importExtensions.size === 0) {
      deps.setStatus(state, deps.text(state, "status.workspace.import.canceled"));
      return;
    }

    const candidates = readableCandidates.filter((candidate) => importExtensions.has(candidate.extension));

    if (candidates.length === 0) {
      deps.setStatus(state, deps.text(state, "status.workspace.import.skippedNoMatched"));
      return;
    }

    const importedIds: string[] = [];
    for (const candidate of candidates) {
      const slash = candidate.workspacePath.lastIndexOf("/");
      const folderPath = slash > 0 ? candidate.workspacePath.slice(0, slash) : state.virtualWorkspace.rootPath;
      const filename = slash > 0 ? candidate.workspacePath.slice(slash + 1) : candidate.workspacePath;
      ensureVirtualFolderPath(folderPath);
      const existing = getVirtualFileByPath(state.virtualWorkspace, candidate.workspacePath);
      if (existing) {
        updateVirtualFileSource(state.virtualWorkspace, existing.fileId, candidate.source);
        importedIds.push(existing.fileId);
        continue;
      }

      const created = createVirtualFile(state.virtualWorkspace, folderPath, filename, candidate.source);
      if (!created.ok) continue;
      importedIds.push(created.file.fileId);
    }

    if (importedIds.length === 0) {
      deps.setStatus(state, deps.text(state, "status.workspace.import.failedNoCreated"));
      return;
    }

    // Registers the new files with the viewer (file entries, tabs) before opening one.
    await deps.finalizeWorkspaceMutation({
      syncOptions: { preferredOpenFileId: importedIds[0] },
      statusText: deps.text(state, "status.workspace.import.done", {
        count: importedIds.length,
        name: file.name,
      }),
    });
  }

  // Outside files and folders dropped on the tree land in the drop folder, their
  // folder structure kept. Only the workspace's file types come in (a dropped
  // folder of other files is left out); a ZIP goes through the ZIP import.
  async function importDroppedFiles(items: DroppedItems, targetFolderPath: string): Promise<void> {
    const { files, folders } = await collectDroppedFiles(items);
    const isZip = (dropped: DroppedFile): boolean =>
      !dropped.relativePath.includes("/") && getPathExtension(dropped.relativePath) === "zip";
    const zips = files.filter(isZip);
    const others = files.filter((dropped) => !isZip(dropped));
    const readable = others.filter((dropped) => WORKSPACE_IMPORT_EXTENSIONS.has(getPathExtension(dropped.relativePath)));
    // A folder comes along when it holds something readable or was empty.
    const keptFolders = folders.filter((folder) => {
      const inside = (dropped: DroppedFile): boolean => dropped.relativePath.startsWith(`${folder}/`);
      return readable.some(inside) || !others.some(inside);
    });
    if (readable.length > 0 || keptFolders.length > 0) {
      const imported = await importDroppedIntoFolder(readable, keptFolders, targetFolderPath, others.length - readable.length);
      if (!imported) return;
    } else if (zips.length === 0) {
      deps.setStatus(state, deps.text(state, "status.workspace.drop.unsupported", { count: files.length }));
      return;
    }
    for (const zip of zips) {
      // eslint-disable-next-line no-await-in-loop
      await importWorkspaceZip(zip.file);
    }
  }

  // False when the name-clash question was cancelled.
  async function importDroppedIntoFolder(
    readable: readonly DroppedFile[],
    folders: readonly string[],
    targetFolderPath: string,
    skipped: number,
  ): Promise<boolean> {
    const destinationOf = (relativePath: string): string => `${targetFolderPath}/${relativePath}`;
    const clashes = readable.filter((dropped) => getVirtualFileByPath(state.virtualWorkspace, destinationOf(dropped.relativePath)));
    const resolution = await promptWorkspaceReplace({
      dialog: deps.dialogApi,
      names: clashes.map((dropped) => dropped.relativePath.split("/").pop() || ""),
      folderName: getVirtualFolderDisplayName(targetFolderPath),
      text: (key, params) => deps.text(state, key, params),
    });
    if (!resolution) return false;

    // The dropped top-level entries end up selected.
    const topKeys = new Set<VirtualWorkspaceEntryKey>();
    const topFolderKey = (relativePath: string): VirtualWorkspaceEntryKey =>
      toWorkspaceFolderSelectionKey(destinationOf(relativePath.split("/")[0]));
    for (const folder of folders) {
      if (ensureVirtualFolderPath(destinationOf(folder))) topKeys.add(topFolderKey(folder));
    }
    const removedFileIds: string[] = [];
    const createdIds: string[] = [];
    for (const dropped of readable) {
      const destination = destinationOf(dropped.relativePath);
      const folderPath = getVirtualFileParentPath(destination);
      if (!ensureVirtualFolderPath(folderPath)) continue;
      const existing = resolution === "replace" ? getVirtualFileByPath(state.virtualWorkspace, destination) : null;
      if (existing && deleteVirtualFile(state.virtualWorkspace, existing.fileId).ok) removedFileIds.push(existing.fileId);
      // eslint-disable-next-line no-await-in-loop
      const source = await dropped.file.text();
      const created = createVirtualFile(state.virtualWorkspace, folderPath, destination.split("/").pop() || "", source);
      if (!created.ok) continue;
      createdIds.push(created.file.fileId);
      topKeys.add(dropped.relativePath.includes("/")
        ? topFolderKey(dropped.relativePath)
        : toWorkspaceFileSelectionKey(created.file.fileId));
    }

    if (topKeys.size > 0) {
      state.workspaceSelectedEntryKeys = topKeys;
      state.workspaceSelectionAnchorKey = [...topKeys][topKeys.size - 1];
    }
    state.virtualWorkspace.collapsedFolderPaths.delete(targetFolderPath);
    const params = { count: createdIds.length, path: targetFolderPath, skipped };
    await deps.finalizeWorkspaceMutation({
      syncOptions: {
        // One dropped file opens; more stay in the tree, selected.
        preferredOpenFileId: createdIds.length === 1 ? createdIds[0] : null,
        removedFileIds,
      },
      statusText: deps.text(state, skipped > 0 ? "status.workspace.drop.importedSkipped" : "status.workspace.drop.imported", params),
    });
    return true;
  }

  function buildWorkspaceShareSnapshot(): WorkspaceShareSnapshot {
    commitPendingWorkspaceEdits(state);
    traceRuntime("workspace", "build-share-snapshot", {
      virtualFileCount: listVirtualWorkspaceFiles(state.virtualWorkspace).length,
    });
    const payload = buildWorkspaceSharePayloadCore({
      workspace: state.virtualWorkspace,
      openTabFileIds: state.workbenchState.openTabFileIds,
      activeTabFileId: state.workbenchState.activeTabFileId,
    });
    const encoded = encodeWorkspaceSharePayload(payload);
    let preferredFileId = state.documentState.currentFileId && isVirtualFileId(state.documentState.currentFileId)
      ? state.documentState.currentFileId
      : null;
    if (!preferredFileId && state.workbenchState.activeTabFileId && isVirtualFileId(state.workbenchState.activeTabFileId)) {
      preferredFileId = state.workbenchState.activeTabFileId;
    }
    if (!preferredFileId) {
      preferredFileId = listVirtualWorkspaceFiles(state.virtualWorkspace)[0]?.fileId || null;
    }
    return {
      encodedPayload: encoded.encoded,
      preferredFileId,
      fileCount: payload.f.length,
      rawBytes: encoded.rawBytes,
      compressedBytes: encoded.compressedBytes,
    };
  }

  function resolveSharedWorkspaceFileId(pathOrId: string): string | null {
    return resolveSharedWorkspaceFileIdCore(state.virtualWorkspace, pathOrId);
  }

  function applyWorkspaceSharePayload(payload: WorkspaceSharePayloadV1): {
    restored: boolean;
    preferredFileId: string | null;
    fileCount: number;
    workspaceName: string;
  } {
    traceRuntime("workspace", "apply-share-payload", {
      fileCount: payload.f.length,
      version: payload.v,
    });
    const now = new Date();
    const pad = (value: number) => String(value).padStart(2, "0");
    const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const restored = applyWorkspaceSharePayloadCore(
      state.virtualWorkspace,
      payload,
      deps.text(state, "workspace.sharedName", { date }),
    );
    state.workbenchState.openTabFileIds = [...restored.openTabFileIds];
    state.workbenchState.activeTabFileId = restored.activeTabFileId;
    state.documentState.currentFileId = restored.preferredFileId;
    state.workspaceSelectedEntryKeys = new Set([
      toWorkspaceFolderSelectionKey(state.virtualWorkspace.selectedFolderPath || state.virtualWorkspace.rootPath),
    ]);
    state.workspaceSelectionAnchorKey = toWorkspaceFolderSelectionKey(
      state.virtualWorkspace.selectedFolderPath || state.virtualWorkspace.rootPath,
    );
    persistVirtualWorkspaceState(state.virtualWorkspace);
    return {
      restored: restored.restored,
      preferredFileId: restored.preferredFileId,
      fileCount: restored.fileCount,
      workspaceName: restored.workspaceName,
    };
  }

  return {
    runViewerContextAction,
    exportWorkspaceZip,
    importWorkspaceZip,
    importDroppedFiles,
    buildWorkspaceShareSnapshot,
    resolveSharedWorkspaceFileId,
    applyWorkspaceSharePayload,
  };
}
