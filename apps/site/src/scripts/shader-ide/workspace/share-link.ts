import { strFromU8, strToU8, unzlibSync, zlibSync } from "fflate";
import {
  IDE_EMBED_MODE_QUERY_PARAM,
  IDE_EMBED_END_LINE_QUERY_PARAM,
  IDE_EMBED_START_LINE_QUERY_PARAM,
  IDE_EMBED_SURFACE_QUERY_PARAM,
  normalizeIdeEmbedLineRange,
  normalizeIdeEmbedMode,
  normalizeIdeEmbedSurface,
  type IdeEmbedLineRange,
  type IdeEmbedMode,
  type IdeEmbedSurface,
} from "../../../lib/ide-page-config";
import { parseViewerWorkbenchPageId, type ViewerWorkbenchPageId } from "../state/workbench-state";
import { resolveConfiguredSiteOrigin as resolveConfiguredSiteOriginCore } from "../../shared/url/site-origin";
import {
  createVirtualFile,
  createVirtualFolder,
  getVirtualFileByPath,
  isVirtualFileId,
  listVirtualWorkspaceFiles,
  listVirtualWorkspaceFolders,
  openVirtualWorkspaceForSharedFiles,
  selectVirtualWorkspaceFolder,
  updateVirtualFileSource,
  VIRTUAL_WORKSPACE_ROOT_PATH,
  type VirtualWorkspaceState,
} from "../state/virtual-workspace-state";

export const SHARE_PAGE_QUERY_PARAM = "page";
export const SHARE_WORKSPACE_QUERY_PARAM = "svws";
export {
  IDE_EMBED_SURFACE_QUERY_PARAM,
  IDE_EMBED_MODE_QUERY_PARAM,
  IDE_EMBED_START_LINE_QUERY_PARAM,
  IDE_EMBED_END_LINE_QUERY_PARAM,
};

export type WorkspaceSharePayloadV1 = {
  v: 1;
  r: string;
  d?: string[];
  c?: string[];
  s?: string;
  t?: string[];
  a?: string;
  f: Array<[string, string]>;
};

export type ParsedDeepLinkState = {
  pageId: ViewerWorkbenchPageId | null;
  fileId: string | null;
  line: number | null;
  col: number | null;
  workspacePayload: WorkspaceSharePayloadV1 | null;
  embedSurface: IdeEmbedSurface;
  embedMode: IdeEmbedMode;
  embedLineRange: IdeEmbedLineRange | null;
};

export type WorkspaceShareEncodingResult = {
  encoded: string;
  rawBytes: number;
  compressedBytes: number;
};

export type WorkspaceShareBuildInput = {
  workspace: VirtualWorkspaceState;
  openTabFileIds: string[];
  activeTabFileId: string | null;
};

export type WorkspaceShareApplyResult = {
  restored: boolean;
  /** The workspace the shared contents went into, and how it was chosen. */
  workspaceName: string;
  workspaceOutcome: "empty-active" | "same-content" | "created" | null;
  fileCount: number;
  preferredFileId: string | null;
  openTabFileIds: string[];
  activeTabFileId: string | null;
};

function toBase64UrlFromBytes(bytes: Uint8Array): string {
  const parts: string[] = [];
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, offset + chunkSize);
    parts.push(String.fromCharCode(...chunk));
  }
  const binary = parts.join("");
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64UrlToBytes(value: string): Uint8Array | null {
  const normalized = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return bytes;
  } catch {
    return null;
  }
}

function parsePositiveInt(value: string | null | undefined): number | null {
  const parsed = Number.parseInt(String(value || "").trim(), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return null;
  return parsed;
}

function dedupeSorted(values: string[]): string[] {
  return [...new Set(values.filter((value) => value.length > 0))].sort((a, b) => a.localeCompare(b));
}

export function toWorkspaceRelativePath(path: string): string {
  const normalized = String(path || "").replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  if (!normalized || normalized === VIRTUAL_WORKSPACE_ROOT_PATH) return "";
  if (normalized.startsWith(`${VIRTUAL_WORKSPACE_ROOT_PATH}/`)) {
    return normalized.slice(VIRTUAL_WORKSPACE_ROOT_PATH.length + 1);
  }
  return normalized;
}

export function toWorkspaceAbsolutePath(relativePath: string): string {
  const normalized = String(relativePath || "").replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  if (!normalized) return VIRTUAL_WORKSPACE_ROOT_PATH;
  if (normalized === VIRTUAL_WORKSPACE_ROOT_PATH || normalized.startsWith(`${VIRTUAL_WORKSPACE_ROOT_PATH}/`)) {
    return normalized;
  }
  return `${VIRTUAL_WORKSPACE_ROOT_PATH}/${normalized}`;
}

// Encode shared workspace payload with strong compression (zlib level 9) so URL size is minimized.
export function encodeWorkspaceSharePayload(payload: WorkspaceSharePayloadV1): WorkspaceShareEncodingResult {
  const json = JSON.stringify(payload);
  const raw = strToU8(json);
  const compressed = zlibSync(raw, { level: 9 });
  return {
    encoded: toBase64UrlFromBytes(compressed),
    rawBytes: raw.length,
    compressedBytes: compressed.length,
  };
}

export function decodeWorkspaceSharePayload(encoded: string): WorkspaceSharePayloadV1 | null {
  const compressed = fromBase64UrlToBytes(encoded);
  if (!compressed || compressed.length === 0) return null;
  try {
    const raw = strFromU8(unzlibSync(compressed));
    const parsed = JSON.parse(raw) as Partial<WorkspaceSharePayloadV1>;
    if (!parsed || parsed.v !== 1 || !Array.isArray(parsed.f)) return null;
    const files: Array<[string, string]> = [];
    for (const item of parsed.f) {
      if (!Array.isArray(item) || item.length < 2) continue;
      const relativePath = String(item[0] || "").trim();
      if (!relativePath) continue;
      files.push([relativePath, String(item[1] || "")]);
    }
    if (files.length === 0) return null;
    return {
      v: 1,
      r: String(parsed.r || VIRTUAL_WORKSPACE_ROOT_PATH),
      d: Array.isArray(parsed.d) ? parsed.d.map((value) => String(value || "")).filter((value) => value.length > 0) : [],
      c: Array.isArray(parsed.c) ? parsed.c.map((value) => String(value || "")).filter((value) => value.length > 0) : [],
      s: typeof parsed.s === "string" ? parsed.s : "",
      t: Array.isArray(parsed.t) ? parsed.t.map((value) => String(value || "")).filter((value) => value.length > 0) : [],
      a: typeof parsed.a === "string" ? parsed.a : "",
      f: files,
    };
  } catch {
    return null;
  }
}

export function parseDeepLinkStateFromUrl(url: URL = new URL(window.location.href)): ParsedDeepLinkState {
  const workspaceEncoded = url.searchParams.get(SHARE_WORKSPACE_QUERY_PARAM) || "";
  return {
    pageId: parseViewerWorkbenchPageId(url.searchParams.get(SHARE_PAGE_QUERY_PARAM)),
    fileId: (url.searchParams.get("file") || "").trim() || null,
    line: parsePositiveInt(url.searchParams.get("line")),
    col: parsePositiveInt(url.searchParams.get("col")),
    workspacePayload: workspaceEncoded ? decodeWorkspaceSharePayload(workspaceEncoded) : null,
    embedSurface: normalizeIdeEmbedSurface(url.searchParams.get(IDE_EMBED_SURFACE_QUERY_PARAM)),
    embedMode: normalizeIdeEmbedMode(url.searchParams.get(IDE_EMBED_MODE_QUERY_PARAM)),
    embedLineRange: normalizeIdeEmbedLineRange(
      url.searchParams.get(IDE_EMBED_START_LINE_QUERY_PARAM),
      url.searchParams.get(IDE_EMBED_END_LINE_QUERY_PARAM),
    ),
  };
}

export function resolveConfiguredSiteOrigin(doc: Document = document, fallbackOrigin = window.location.origin): string {
  return resolveConfiguredSiteOriginCore(doc, fallbackOrigin);
}

export function buildWorkspaceSharePayload(input: WorkspaceShareBuildInput): WorkspaceSharePayloadV1 {
  const files = listVirtualWorkspaceFiles(input.workspace)
    .map((file) => [toWorkspaceRelativePath(file.path), String(file.source || "")] as [string, string])
    .filter((entry) => entry[0].length > 0);
  const folders = dedupeSorted(
    listVirtualWorkspaceFolders(input.workspace)
      .map((path) => toWorkspaceRelativePath(path))
      .filter((path) => path.length > 0),
  );
  const collapsed = dedupeSorted(
    [...input.workspace.collapsedFolderPaths]
      .map((path) => toWorkspaceRelativePath(path))
      .filter((path) => path.length > 0),
  );
  const tabPaths = dedupeSorted(
    input.openTabFileIds
      .filter((fileId) => isVirtualFileId(fileId))
      .map((path) => toWorkspaceRelativePath(path))
      .filter((path) => path.length > 0),
  );
  const activeTabPath = input.activeTabFileId && isVirtualFileId(input.activeTabFileId)
    ? toWorkspaceRelativePath(input.activeTabFileId)
    : "";
  const selectedFolderPath = toWorkspaceRelativePath(input.workspace.selectedFolderPath);

  const payload: WorkspaceSharePayloadV1 = {
    v: 1,
    r: VIRTUAL_WORKSPACE_ROOT_PATH,
    f: files,
  };
  if (folders.length > 0) payload.d = folders;
  if (collapsed.length > 0) payload.c = collapsed;
  if (selectedFolderPath) payload.s = selectedFolderPath;
  if (tabPaths.length > 0) payload.t = tabPaths;
  if (activeTabPath) payload.a = activeTabPath;
  return payload;
}

function resetVirtualWorkspaceState(workspace: VirtualWorkspaceState): void {
  workspace.rootPath = VIRTUAL_WORKSPACE_ROOT_PATH;
  workspace.selectedFolderPath = VIRTUAL_WORKSPACE_ROOT_PATH;
  workspace.folders = new Set<string>([VIRTUAL_WORKSPACE_ROOT_PATH]);
  workspace.collapsedFolderPaths = new Set<string>();
  workspace.filesById = new Map();
  workspace.fileIdByPath = new Map();
  workspace.sourceRevision += 1;
}

function ensureVirtualFolderPath(workspace: VirtualWorkspaceState, folderPath: string): boolean {
  const normalized = toWorkspaceAbsolutePath(folderPath);
  if (!normalized) return false;
  const parts = normalized.split("/");
  let cursor = workspace.rootPath;
  const start = (parts[0] || "").toLowerCase() === workspace.rootPath.toLowerCase() ? 1 : 0;
  for (let index = start; index < parts.length; index += 1) {
    const segment = parts[index];
    if (!segment) continue;
    const next = `${cursor}/${segment}`;
    if (!workspace.folders.has(next)) {
      const created = createVirtualFolder(workspace, cursor, segment);
      if (!created.ok) return false;
    }
    cursor = next;
  }
  return true;
}

export function resolveSharedWorkspaceFileId(workspace: VirtualWorkspaceState, pathOrId: string): string | null {
  const value = String(pathOrId || "").trim();
  if (!value) return null;
  if (isVirtualFileId(value)) {
    return workspace.filesById.has(value) ? value : null;
  }
  const absolute = toWorkspaceAbsolutePath(value);
  const byAbsolute = getVirtualFileByPath(workspace, absolute);
  if (byAbsolute) return byAbsolute.fileId;
  const byRaw = getVirtualFileByPath(workspace, value);
  if (byRaw) return byRaw.fileId;
  return null;
}

// Restore workspace snapshot into the mutable virtual workspace state and return
// tab/file hints so caller can sync UI/runtime caches in one place.
export function applyWorkspaceSharePayload(
  workspace: VirtualWorkspaceState,
  payload: WorkspaceSharePayloadV1,
  sharedWorkspaceBaseName: string,
): WorkspaceShareApplyResult {
  if (!payload || payload.v !== 1 || !Array.isArray(payload.f) || payload.f.length === 0) {
    return {
      restored: false,
      workspaceName: workspace.activeWorkspaceName,
      workspaceOutcome: null,
      fileCount: 0,
      preferredFileId: null,
      openTabFileIds: [],
      activeTabFileId: null,
    };
  }

  // The shared contents get their own workspace; the user's stays as it was.
  const target = openVirtualWorkspaceForSharedFiles(
    workspace,
    payload.f.map(([path, source]) => ({ path: toWorkspaceAbsolutePath(String(path || "")), source: String(source || "") })),
    sharedWorkspaceBaseName,
  );
  resetVirtualWorkspaceState(workspace);

  const folderPaths = dedupeSorted((payload.d || []).map((path) => toWorkspaceAbsolutePath(path)));
  for (const folderPath of folderPaths) {
    ensureVirtualFolderPath(workspace, folderPath);
  }

  const restoredFileIds = new Set<string>();
  for (const [relativePathRaw, source] of payload.f) {
    const relativePath = String(relativePathRaw || "").trim();
    if (!relativePath) continue;
    const absolutePath = toWorkspaceAbsolutePath(relativePath);
    const slash = absolutePath.lastIndexOf("/");
    const folderPath = slash > 0 ? absolutePath.slice(0, slash) : VIRTUAL_WORKSPACE_ROOT_PATH;
    const filename = slash > 0 ? absolutePath.slice(slash + 1) : absolutePath;
    if (!filename) continue;
    if (!ensureVirtualFolderPath(workspace, folderPath)) continue;
    const created = createVirtualFile(workspace, folderPath, filename, String(source || ""));
    if (created.ok) {
      restoredFileIds.add(created.file.fileId);
      continue;
    }
    const existing = getVirtualFileByPath(workspace, absolutePath);
    if (!existing) continue;
    updateVirtualFileSource(workspace, existing.fileId, String(source || ""));
    restoredFileIds.add(existing.fileId);
  }

  selectVirtualWorkspaceFolder(workspace, toWorkspaceAbsolutePath(payload.s || ""));

  const collapsed = new Set<string>();
  for (const relativeFolder of payload.c || []) {
    const absolute = toWorkspaceAbsolutePath(relativeFolder);
    if (absolute === VIRTUAL_WORKSPACE_ROOT_PATH) continue;
    if (workspace.folders.has(absolute)) {
      collapsed.add(absolute);
    }
  }
  workspace.collapsedFolderPaths = collapsed;

  const openTabFileIds = dedupeSorted((payload.t || [])
    .map((path) => resolveSharedWorkspaceFileId(workspace, path) || "")
    .filter((fileId) => fileId.length > 0));

  let preferredFileId = resolveSharedWorkspaceFileId(workspace, payload.a || "");
  if (!preferredFileId) {
    preferredFileId = openTabFileIds[0] || listVirtualWorkspaceFiles(workspace)[0]?.fileId || null;
  }

  if (preferredFileId && !openTabFileIds.includes(preferredFileId)) {
    openTabFileIds.push(preferredFileId);
  }

  return {
    restored: restoredFileIds.size > 0,
    workspaceName: target.name,
    workspaceOutcome: target.outcome,
    fileCount: restoredFileIds.size,
    preferredFileId,
    openTabFileIds,
    activeTabFileId: preferredFileId,
  };
}
