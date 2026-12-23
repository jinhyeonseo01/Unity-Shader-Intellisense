import { ChevronDown, FileBox, FileCode, Upload } from "lucide";
import {
  captureDroppedItems,
  isExternalFileDrag,
  TREE_FILES_DRAG_TYPE,
  type DroppedItems,
} from "../workspace/dropped-files";
import type { VirtualWorkspaceFile } from "../state/virtual-workspace-state";
import {
  getVirtualFileDisplayName,
  getVirtualFolderDisplayName,
  resolveVirtualEntryName,
} from "../state/virtual-workspace-state";
import {
  resolveWorkspaceSelectionGesture,
  toWorkspaceFileSelectionKey,
  toWorkspaceFolderSelectionKey,
  type VirtualWorkspaceEntryKey,
} from "../state/workspace-selection-state";
import { createLucideIcon, type IconNode } from "../../shared/ui/lucide-icon";
import type { WorkspaceFileTemplateId } from "@clerin/shader-engine/shaderlab/file-templates";
import { buildTreeItemContent, createTreeGlyph, createTreeRow, fileGlyphKind, folderGlyphKind, type TreeGlyphKind } from "./tree/tree-item";
import { bindTreeKeyboard } from "./tree/tree-keyboard";
import { buildPathTree, flattenPathTree, listPathTreeFolders, type PathTreeFolder } from "./tree/path-tree";

export type VirtualWorkspaceContextTarget =
  | { kind: "empty"; folderPath: string }
  | { kind: "folder"; folderPath: string }
  | { kind: "file"; fileId: string; filePath: string };

export type VirtualWorkspaceDragEntry =
  | { kind: "folder"; folderPath: string }
  | { kind: "file"; fileId: string; filePath: string };

/** A name being typed in the tree (VS Code style) instead of a dialog. `draft`
 *  survives re-renders so a refresh while typing keeps the text. */
export type WorkspaceInlineEdit =
  | { kind: "create-folder"; parentPath: string; draft: string }
  // initialName: the template's file name, preselected without its extension; "" for a plain file.
  | { kind: "create-file"; parentPath: string; draft: string; initialName: string; templateId: WorkspaceFileTemplateId | null }
  | { kind: "rename"; target: Exclude<VirtualWorkspaceContextTarget, { kind: "empty" }>; draft: string }
  // The open workspace's name, typed on the root row in place of its button.
  | { kind: "rename-workspace"; draft: string };

export type WorkspaceInlineEditTexts = {
  inputLabel: string;
  required: string;
  exists: (name: string) => string;
  savedAs: (name: string) => string;
  // Only an extension was added (none given, or not one the workspace keeps).
  savedAsExtension: (name: string) => string;
};

export type RenderVirtualWorkspacePanelOptions = {
  folders: string[];
  files: VirtualWorkspaceFile[];
  query: string;
  activeFileId: string | null;
  selectedFolderPath: string;
  selectedEntryKeys: ReadonlySet<VirtualWorkspaceEntryKey>;
  selectionAnchorKey: VirtualWorkspaceEntryKey | null;
  collapsedFolderPaths: Set<string>;
  listEl: HTMLElement;
  emptyEl: HTMLElement;
  onToggleFolder: (folderPath: string) => void;
  onSelectionChange: (
    selectedEntryKeys: Set<VirtualWorkspaceEntryKey>,
    selectionAnchorKey: VirtualWorkspaceEntryKey | null,
  ) => void;
  onSelectFolder: (folderPath: string) => void;
  onSelectFile: (fileId: string) => void;
  onContextMenu: (target: VirtualWorkspaceContextTarget, point: { x: number; y: number }) => void;
  // Every dragged entry goes into the folder; "copy" when the copy key was held (Ctrl, or Alt on a Mac).
  onDropEntries: (entries: VirtualWorkspaceDragEntry[], targetFolderPath: string, mode: "move" | "copy") => void;
  // Files and folders dropped from outside the page, to import into the folder.
  onDropExternal: (items: DroppedItems, targetFolderPath: string) => void;
  inlineEdit: WorkspaceInlineEdit | null;
  inlineEditTexts: WorkspaceInlineEditTexts;
  onInlineEditInput: (draft: string) => void;
  // refocus: the edit ended from the keyboard (Enter, Escape), so focus goes back
  // to the tree; a blur ended it because focus already moved elsewhere.
  onInlineEditCommit: (name: string, refocus: boolean) => void;
  onInlineEditCancel: (refocus: boolean) => void;
  // The open workspace, drawn on the root row; the button opens the workspace menu.
  // validateName: why a typed name cannot be used (empty, taken), or null.
  workspace: {
    name: string;
    label: string;
    onOpenMenu: (anchorEl: HTMLElement) => void;
    validateName: (name: string) => string | null;
  };
  // Drag image text when several entries are dragged, e.g. "{count} items".
  dragCountLabel: string;
  // Shown under the root row while the workspace holds nothing.
  emptyGuide: WorkspaceEmptyGuide;
};

export type WorkspaceEmptyGuide = {
  title: string;
  hint: string;
  newShaderLabel: string;
  newTemplateLabel: string;
  importZipLabel: string;
  onNewShader: () => void;
  /** Opens the template list under the button (its bottom-left corner). */
  onNewTemplate: (point: { x: number; y: number }) => void;
  onImportZip: () => void;
};

// What to do in an empty workspace: start a shader, load a ZIP, or copy one in
// from the package sources (and dropping files works too).
function createEmptyGuide(guide: WorkspaceEmptyGuide): HTMLElement {
  const element = document.createElement("div");
  element.className = "shader-ide-tree-empty-guide";
  element.setAttribute("role", "note");
  const title = document.createElement("p");
  title.className = "shader-ide-tree-empty-guide-title";
  title.textContent = guide.title;
  const actions = document.createElement("div");
  actions.className = "shader-ide-tree-empty-guide-actions";
  const addButton = (label: string, icon: IconNode, onClick: (button: HTMLButtonElement) => void): void => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "shader-ide-tree-empty-guide-button";
    const text = document.createElement("span");
    text.textContent = label;
    button.append(createLucideIcon(icon, "shader-ide-tree-empty-guide-icon"), text);
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      onClick(button);
    });
    actions.appendChild(button);
  };
  addButton(guide.newShaderLabel, FileCode as IconNode, guide.onNewShader);
  addButton(guide.newTemplateLabel, FileBox as IconNode, (button) => {
    const rect = button.getBoundingClientRect();
    guide.onNewTemplate({ x: rect.left, y: rect.bottom });
  });
  addButton(guide.importZipLabel, Upload as IconNode, guide.onImportZip);
  const hint = document.createElement("p");
  hint.className = "shader-ide-tree-empty-guide-hint";
  hint.textContent = guide.hint;
  element.append(title, actions, hint);
  return element;
}

function normalize(value: string): string {
  return String(value || "").trim().toLowerCase();
}

function folderDepth(path: string): number {
  const parts = String(path || "").split("/").filter((item) => item.length > 0);
  return Math.max(0, parts.length - 1);
}

function parentPath(path: string): string | null {
  const normalized = String(path || "");
  const index = normalized.lastIndexOf("/");
  if (index <= 0) return null;
  return normalized.slice(0, index);
}

function isFolderDescendantOrSelf(path: string, rootPath: string): boolean {
  return path === rootPath || path.startsWith(`${rootPath}/`);
}

function createWorkspaceButton(workspace: RenderVirtualWorkspacePanelOptions["workspace"]): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "shader-ide-tree-workspace";
  // Found again after a re-render, so closing the menu returns focus here.
  button.dataset.workspaceSwitcher = "";
  button.setAttribute("aria-haspopup", "menu");
  button.setAttribute("aria-label", `${workspace.name}, ${workspace.label}`);
  button.title = workspace.label;
  const name = document.createElement("span");
  name.className = "shader-ide-tree-workspace-name";
  name.textContent = workspace.name;
  button.append(name, createLucideIcon(ChevronDown as IconNode, "shader-ide-tree-workspace-chevron"));
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    workspace.onOpenMenu(button);
  });
  for (const type of ["dblclick", "contextmenu"] as const) {
    button.addEventListener(type, (event) => event.stopPropagation());
  }
  return button;
}

// The entries being dragged out of the tree. Module state, so a re-render
// during the drag (a sync from another tab) does not drop it.
let activeTreeDrag: { listEl: HTMLElement; entries: VirtualWorkspaceDragEntry[]; keys: Set<VirtualWorkspaceEntryKey> } | null = null;

const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || "");

/** VS Code's copy-on-drop key: Ctrl, or Alt (Option) on a Mac. */
function isCopyDrop(event: DragEvent): boolean {
  return IS_MAC ? event.altKey : event.ctrlKey;
}

function entryPath(entry: VirtualWorkspaceDragEntry): string {
  return entry.kind === "file" ? entry.filePath : entry.folderPath;
}

/** Whether the dragged entries can go into the folder. A folder never goes into
 *  itself or below itself. A move needs at least one entry that is not already
 *  there; a copy into the same folder makes a copy next to the original. */
function canDropTreeEntries(
  entries: readonly VirtualWorkspaceDragEntry[],
  targetFolderPath: string,
  mode: "move" | "copy",
  rootPath: string,
): boolean {
  if (entries.length === 0) return false;
  for (const entry of entries) {
    if (entry.kind === "folder" && isFolderDescendantOrSelf(targetFolderPath, entry.folderPath)) return false;
  }
  if (mode === "copy") return true;
  return entries.some((entry) => (parentPath(entryPath(entry)) || rootPath) !== targetFolderPath);
}

// Hovering a collapsed folder during a drag opens it (VS Code waits 500 ms).
const DRAG_EXPAND_DELAY_MS = 500;
let dragExpandTimer: { folder: string; handle: number } | null = null;

function clearDragExpand(): void {
  if (!dragExpandTimer) return;
  window.clearTimeout(dragExpandTimer.handle);
  dragExpandTimer = null;
}

// Near the top or bottom edge the tree scrolls, faster the closer the pointer.
// dragover repeats while the pointer rests, so each event scrolls one step.
const DRAG_SCROLL_EDGE_PX = 28;
const DRAG_SCROLL_MAX_STEP_PX = 14;

function scrollContainerOf(el: HTMLElement): HTMLElement | null {
  for (let node: HTMLElement | null = el; node; node = node.parentElement) {
    const overflowY = window.getComputedStyle(node).overflowY;
    if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight) return node;
  }
  return null;
}

function scrollTreeAtEdge(listEl: HTMLElement, clientY: number): void {
  const scroller = scrollContainerOf(listEl);
  if (!scroller) return;
  const rect = scroller.getBoundingClientRect();
  const fromTop = clientY - rect.top;
  const fromBottom = rect.bottom - clientY;
  const step = (distance: number): number =>
    Math.ceil(DRAG_SCROLL_MAX_STEP_PX * (1 - Math.max(0, distance) / DRAG_SCROLL_EDGE_PX));
  if (fromTop < DRAG_SCROLL_EDGE_PX) scroller.scrollTop -= step(fromTop);
  else if (fromBottom < DRAG_SCROLL_EDGE_PX) scroller.scrollTop += step(fromBottom);
}

function showDragCountImage(event: DragEvent, count: number, label: string, listEl: HTMLElement): void {
  if (!event.dataTransfer) return;
  const ghost = document.createElement("div");
  ghost.className = "shader-ide-tree-drag-image";
  ghost.textContent = label.replace("{count}", String(count));
  // Inside the viewer root, where its style applies.
  (listEl.closest<HTMLElement>(".shader-code-viewer-root--ide") || document.body).appendChild(ghost);
  event.dataTransfer.setDragImage(ghost, -12, -8);
  // The browser copies the image at dragstart.
  window.setTimeout(() => ghost.remove(), 0);
}

// Detaches the previous render's inline editor so the blur of an input that a
// re-render removes does not commit or cancel the edit.
const inlineEditorDisposers = new WeakMap<HTMLElement, () => void>();
let inlineMessageSerial = 0;

type InlineEditorArgs = {
  entryKind: "file" | "folder";
  // null: no icon (the workspace name on the root row).
  iconKind: TreeGlyphKind | null;
  draft: string;
  // The text the input starts with; until the first keystroke it is selected without its extension.
  initialDraft: string;
  // The entry's current name when renaming; null when creating.
  currentName: string | null;
  siblingNames: ReadonlySet<string>;
  // In place of the file/folder name rules (the workspace name has its own).
  validate?: (raw: string) => InlineValidation;
  texts: WorkspaceInlineEditTexts;
  onInput: (draft: string) => void;
  onCommit: (name: string, refocus: boolean) => void;
  onCancel: (refocus: boolean) => void;
};

type InlineValidation = { ok: boolean; unchanged?: boolean; message?: string; tone?: "error" | "info" };

function createInlineEditor(args: InlineEditorArgs): { element: HTMLElement; focus: () => void; dispose: () => void } {
  const element = document.createElement("div");
  element.className = "shader-ide-item shader-ide-tree-item is-editing";
  const content = document.createElement("span");
  content.className = "shader-ide-tree-item-content";
  if (args.iconKind) content.appendChild(createTreeGlyph(args.iconKind));
  const input = document.createElement("input");
  input.type = "text";
  input.className = "shader-ide-tree-input";
  input.value = args.draft;
  input.spellcheck = false;
  input.autocomplete = "off";
  input.setAttribute("aria-label", args.texts.inputLabel);
  content.appendChild(input);
  element.appendChild(content);
  const message = document.createElement("div");
  message.className = "shader-ide-tree-input-message";
  inlineMessageSerial += 1;
  message.id = `shader-ide-tree-input-message-${inlineMessageSerial}`;
  message.hidden = true;
  element.appendChild(message);

  let active = true;
  // Messages wait for the first keystroke, so an empty new-name box is not an error yet.
  let touched = args.draft !== args.initialDraft;

  const validate = (raw: string): InlineValidation => {
    if (args.validate) return args.validate(raw);
    if (!raw.trim()) return { ok: false, message: args.texts.required, tone: "error" };
    const finalName = resolveVirtualEntryName(args.entryKind, raw);
    if (args.currentName !== null && finalName === args.currentName) return { ok: true, unchanged: true };
    if (args.siblingNames.has(finalName)) return { ok: false, message: args.texts.exists(finalName), tone: "error" };
    if (finalName !== raw.trim()) {
      const message = finalName.startsWith(raw.trim()) ? args.texts.savedAsExtension(finalName) : args.texts.savedAs(finalName);
      return { ok: true, message, tone: "info" };
    }
    return { ok: true };
  };

  const showValidation = (): void => {
    const result = validate(input.value);
    const visible = touched && !!result.message;
    const isError = visible && result.tone === "error";
    message.hidden = !visible;
    message.textContent = visible ? result.message ?? "" : "";
    message.classList.toggle("is-error", isError);
    element.classList.toggle("is-invalid", isError);
    input.setAttribute("aria-invalid", isError ? "true" : "false");
    if (visible) input.setAttribute("aria-describedby", message.id);
    else input.removeAttribute("aria-describedby");
  };

  const finish = (commit: boolean, refocus: boolean): void => {
    if (!active) return;
    const result = validate(input.value);
    if (commit && !result.ok) {
      touched = true;
      showValidation();
      return;
    }
    active = false;
    if (commit && !result.unchanged) args.onCommit(input.value.trim(), refocus);
    else args.onCancel(refocus);
  };

  input.addEventListener("input", () => {
    touched = true;
    args.onInput(input.value);
    showValidation();
  });
  input.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      finish(true, true);
    } else if (event.key === "Escape") {
      event.preventDefault();
      finish(false, true);
    }
    // Tree shortcuts (F2, Delete, Ctrl+C, ...) never see keys typed into the name.
    event.stopPropagation();
  });
  // Leaving the input saves a valid name and drops an invalid or empty one, as in VS Code.
  input.addEventListener("blur", () => {
    if (!active) return;
    const result = validate(input.value);
    finish(result.ok && !result.unchanged, false);
  });
  for (const type of ["click", "dblclick", "contextmenu", "pointerdown"] as const) {
    element.addEventListener(type, (event) => event.stopPropagation());
  }
  showValidation();

  return {
    element,
    focus: () => {
      input.focus({ preventScroll: true });
      input.scrollIntoView({ block: "nearest" });
      if (!touched && args.initialDraft) {
        // Like VS Code: select the name without its extension.
        const dot = args.entryKind === "file" ? input.value.lastIndexOf(".") : -1;
        input.setSelectionRange(0, dot > 0 ? dot : input.value.length);
      } else {
        input.setSelectionRange(input.value.length, input.value.length);
      }
    },
    dispose: () => {
      active = false;
    },
  };
}

export function renderVirtualWorkspacePanel(options: RenderVirtualWorkspacePanelOptions): void {
  inlineEditorDisposers.get(options.listEl)?.();
  inlineEditorDisposers.delete(options.listEl);
  const query = normalize(options.query);
  const rootPath = options.folders.find((item) => !parentPath(item)) || options.folders[0] || "Assets";
  const inQueryMode = query.length > 0;
  const pathOf = (file: VirtualWorkspaceFile) => file.path;
  // The root row is drawn even for a workspace that holds nothing yet.
  const roots = buildPathTree({ files: options.files, pathOf, folders: [rootPath, ...options.folders] })
    .filter((root) => root.path === rootPath);
  const folderByPath = new Map(listPathTreeFolders(roots).map((folder) => [folder.path, folder] as const));
  const rows = flattenPathTree(roots, {
    pathOf,
    isOpen: (folder) => folder.path === rootPath || !options.collapsedFolderPaths.has(folder.path),
    matches: inQueryMode ? (path) => path.toLowerCase().includes(query) : undefined,
  });

  const siblingNamesOf = (folderPath: string): Set<string> => {
    const folder = folderByPath.get(folderPath);
    return new Set([
      ...(folder?.folders ?? []).map((child) => getVirtualFolderDisplayName(child.path)),
      ...(folder?.files ?? []).map((file) => getVirtualFileDisplayName(file.path)),
    ]);
  };
  const inlineEdit = options.inlineEdit;
  let focusInlineEditor: (() => void) | null = null;
  const mountInlineEditor = (
    args: Pick<InlineEditorArgs, "entryKind" | "iconKind" | "initialDraft" | "currentName" | "siblingNames" | "validate">,
  ): HTMLElement => {
    const editor = createInlineEditor({
      ...args,
      draft: inlineEdit?.draft ?? "",
      texts: options.inlineEditTexts,
      onInput: options.onInlineEditInput,
      onCommit: options.onInlineEditCommit,
      onCancel: options.onInlineEditCancel,
    });
    focusInlineEditor = editor.focus;
    inlineEditorDisposers.set(options.listEl, editor.dispose);
    return editor.element;
  };
  const isRenaming = (target: Exclude<VirtualWorkspaceContextTarget, { kind: "empty" }>): boolean => {
    if (inlineEdit?.kind !== "rename") return false;
    const editing = inlineEdit.target;
    if (editing.kind === "file") return target.kind === "file" && target.fileId === editing.fileId;
    return target.kind === "folder" && target.folderPath === editing.folderPath;
  };
  const creatingIn = inlineEdit?.kind === "create-folder" || inlineEdit?.kind === "create-file"
    ? inlineEdit.parentPath
    : null;
  // The new entry's input goes right under its folder's row, above the folder's children.
  const insertCreateRow = (parentFolderPath: string, depth: number, beforeEl: Element | null): void => {
    const isFile = inlineEdit?.kind === "create-file";
    const { wrap, button } = createTreeRow({ kind: isFile ? "file" : "folder", depth, path: "" });
    button.remove();
    wrap.classList.add("is-editing");
    const initialDraft = inlineEdit?.kind === "create-file" ? inlineEdit.initialName : "";
    wrap.appendChild(mountInlineEditor({
      entryKind: isFile ? "file" : "folder",
      iconKind: isFile ? fileGlyphKind(initialDraft) : "folder-closed",
      initialDraft,
      currentName: null,
      siblingNames: siblingNamesOf(parentFolderPath),
    }));
    treeEl.insertBefore(wrap, beforeEl);
  };

  // A re-render (a click selects, a sync redraws) replaces the rows; the row
  // that had focus gets it back, so keys like F2 still reach the tree.
  const focusedEntryKey = options.listEl.contains(document.activeElement)
    ? (document.activeElement as HTMLElement).closest<HTMLElement>("[data-entry-key]")?.dataset.entryKey ?? null
    : null;
  options.listEl.innerHTML = "";
  // The root row carries the workspace switcher and the empty guide its
  // buttons: both sit outside the tree, which holds treeitems only. The list
  // stays the scroller and the drop area.
  options.listEl.removeAttribute("role");
  const treeEl = document.createElement("div");
  treeEl.className = "shader-ide-tree-body";
  treeEl.setAttribute("role", "tree");
  treeEl.setAttribute("aria-label", options.workspace.name);
  const appendRow = (wrap: HTMLElement, isRootRow: boolean) => {
    if (isRootRow) options.listEl.append(wrap, treeEl);
    else treeEl.appendChild(wrap);
  };
  options.listEl.classList.remove("is-drop-target");
  let liveSelection = new Set<VirtualWorkspaceEntryKey>(options.selectedEntryKeys);
  let liveAnchor = options.selectionAnchorKey;
  // Each entry by its selection key, to drag everything that is selected.
  const dragEntryByKey = new Map<VirtualWorkspaceEntryKey, VirtualWorkspaceDragEntry>();
  const orderedEntryKeys: VirtualWorkspaceEntryKey[] = rows.map((row) => (
    row.kind === "folder" ? toWorkspaceFolderSelectionKey(row.folder.path) : toWorkspaceFileSelectionKey(row.file.fileId)
  ));

  const applySelectionClasses = (selection: ReadonlySet<VirtualWorkspaceEntryKey>) => {
    const items = options.listEl.querySelectorAll<HTMLElement>(".shader-ide-tree-item[data-entry-key]");
    for (const item of items) {
      const key = item.dataset.entryKey as VirtualWorkspaceEntryKey | undefined;
      item.classList.toggle("is-selected", !!key && selection.has(key));
    }
  };

  const selectWithGesture = (
    key: VirtualWorkspaceEntryKey,
    event: MouseEvent,
  ): { selectedEntryKeys: Set<VirtualWorkspaceEntryKey>; anchorKey: VirtualWorkspaceEntryKey | null } => {
    const next = resolveWorkspaceSelectionGesture(
      orderedEntryKeys,
      liveSelection,
      liveAnchor,
      key,
      {
        toggle: event.ctrlKey || event.metaKey,
        range: event.shiftKey,
      },
    );
    liveSelection = next.selectedEntryKeys;
    liveAnchor = next.anchorKey;
    options.onSelectionChange(next.selectedEntryKeys, next.anchorKey);
    applySelectionClasses(next.selectedEntryKeys);
    return next;
  };

  const selectSingleForContextMenu = (key: VirtualWorkspaceEntryKey): void => {
    if (liveSelection.has(key)) return;
    const next = new Set<VirtualWorkspaceEntryKey>([key]);
    liveSelection = next;
    liveAnchor = key;
    options.onSelectionChange(next, key);
    applySelectionClasses(next);
  };

  // Dragging a selected row drags the whole selection (not the root, and not
  // what a selected folder already carries); another row drags alone.
  const dragEntriesFor = (key: VirtualWorkspaceEntryKey): VirtualWorkspaceDragEntry[] => {
    const own = dragEntryByKey.get(key);
    if (!own) return [];
    if (!liveSelection.has(key) || liveSelection.size < 2) return [own];
    const picked = [...liveSelection]
      .map((selectedKey) => dragEntryByKey.get(selectedKey))
      .filter((entry): entry is VirtualWorkspaceDragEntry => !!entry);
    const folders = picked.filter((entry) => entry.kind === "folder").map((entry) => entry.folderPath);
    return picked.filter((entry) => !folders.some((folder) => entryPath(entry) !== folder && isFolderDescendantOrSelf(entryPath(entry), folder)));
  };

  const startDrag = (event: DragEvent, key: VirtualWorkspaceEntryKey): void => {
    const entries = dragEntriesFor(key);
    if (entries.length === 0) {
      event.preventDefault();
      return;
    }
    const keys = new Set<VirtualWorkspaceEntryKey>(entries.map((entry) => (
      entry.kind === "file" ? toWorkspaceFileSelectionKey(entry.fileId) : toWorkspaceFolderSelectionKey(entry.folderPath)
    )));
    activeTreeDrag = { listEl: options.listEl, entries, keys };
    for (const item of options.listEl.querySelectorAll<HTMLElement>(".shader-ide-tree-item[data-entry-key]")) {
      item.classList.toggle("is-dragging", keys.has(item.dataset.entryKey as VirtualWorkspaceEntryKey));
    }
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = "copyMove";
      event.dataTransfer.setData("text/plain", entries.map(entryPath).join("\n"));
      // The editor and the tab strip open dragged files.
      const fileIds = entries.flatMap((entry) => (entry.kind === "file" ? [entry.fileId] : []));
      if (fileIds.length > 0) event.dataTransfer.setData(TREE_FILES_DRAG_TYPE, JSON.stringify(fileIds));
      if (entries.length > 1) showDragCountImage(event, entries.length, options.dragCountLabel, options.listEl);
    }
  };

  // The folder a drop lands in: a folder row is itself, a file row its folder,
  // empty space the root (VS Code). The whole folder, its rows below included, lights up.
  const dropFolderOf = (event: DragEvent): string => {
    const rowEl = (event.target as Element | null)?.closest<HTMLElement>(".shader-ide-tree-row[data-drop-folder]");
    return rowEl?.dataset.dropFolder || rootPath;
  };
  let paintedDropFolder: string | null = null;
  const paintDropRegion = (folder: string | null): void => {
    if (folder === paintedDropFolder) return;
    paintedDropFolder = folder;
    options.listEl.classList.toggle("is-drop-target", folder === rootPath);
    for (const rowEl of options.listEl.querySelectorAll<HTMLElement>(".shader-ide-tree-row[data-drop-folder]")) {
      const rowFolder = rowEl.dataset.dropFolder || "";
      const inside = folder !== null && folder !== rootPath && isFolderDescendantOrSelf(rowFolder, folder);
      rowEl.classList.toggle("is-drop-target", inside);
    }
  };
  const endDrag = (): void => {
    activeTreeDrag = null;
    clearDragExpand();
    paintDropRegion(null);
    for (const item of options.listEl.querySelectorAll<HTMLElement>(".shader-ide-tree-item.is-dragging")) {
      item.classList.remove("is-dragging");
    }
  };

  for (const row of rows) {
    if (row.kind === "folder") {
      const folder: PathTreeFolder<VirtualWorkspaceFile> = row.folder;
      const isRootRow = folder.path === rootPath;
      const hasChildren = folder.folders.length > 0 || folder.files.length > 0;
      const canToggle = hasChildren && !isRootRow;
      const isCollapsed = !row.isOpen;
      const { wrap, button } = createTreeRow({
        kind: "folder",
        depth: row.depth,
        path: folder.path,
        open: hasChildren ? row.isOpen : null,
        onToggle: canToggle ? () => options.onToggleFolder(folder.path) : undefined,
        treeitem: !isRootRow,
      });
      if (isRootRow) wrap.classList.add("is-root");
      const folderEntryKey = toWorkspaceFolderSelectionKey(folder.path);
      wrap.dataset.dropFolder = folder.path;
      if (canToggle && isCollapsed) wrap.dataset.collapsedFolder = folder.path;
      if (!isRootRow) dragEntryByKey.set(folderEntryKey, { kind: "folder", folderPath: folder.path });
      const isSelected = options.selectedEntryKeys.has(folderEntryKey);
      button.classList.toggle("is-selected", isSelected);
      button.dataset.entryKey = folderEntryKey;
      if (!isRootRow) button.setAttribute("aria-selected", isSelected ? "true" : "false");
      const folderLabel = getVirtualFolderDisplayName(folder.path);
      const folderIconKind: TreeGlyphKind = folderGlyphKind(isRootRow, !isCollapsed);
      // Every folder shows how many files it holds, subfolders included, as in the Files panel.
      button.appendChild(buildTreeItemContent(folderLabel, folderIconKind, String(folder.fileCount)));
      if (isRenaming({ kind: "folder", folderPath: folder.path })) {
        button.remove();
        wrap.classList.add("is-editing");
        wrap.appendChild(mountInlineEditor({
          entryKind: "folder",
          iconKind: folderIconKind,
          initialDraft: folderLabel,
          currentName: folderLabel,
          siblingNames: siblingNamesOf(parentPath(folder.path) || rootPath),
        }));
        appendRow(wrap, isRootRow);
        continue;
      }
      button.addEventListener("click", (event) => {
        selectWithGesture(folderEntryKey, event);
        options.onSelectFolder(folder.path);
      });
      button.addEventListener("dblclick", () => {
        if (!canToggle) return;
        options.onToggleFolder(folder.path);
      });
      button.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        selectSingleForContextMenu(folderEntryKey);
        options.onSelectFolder(folder.path);
        options.onContextMenu({ kind: "folder", folderPath: folder.path }, { x: event.clientX, y: event.clientY });
      });

      if (!isRootRow) {
        button.draggable = true;
        button.addEventListener("dragstart", (event) => startDrag(event, folderEntryKey));
      }

      if (isRootRow && inlineEdit?.kind === "rename-workspace") {
        // The workspace name is typed where its button was.
        const workspace = options.workspace;
        const editor = mountInlineEditor({
          entryKind: "folder",
          iconKind: null,
          initialDraft: workspace.name,
          currentName: workspace.name,
          siblingNames: new Set(),
          validate: (raw) => {
            const trimmed = raw.trim().replace(/\s+/g, " ");
            if (trimmed === workspace.name) return { ok: true, unchanged: true };
            const message = workspace.validateName(raw);
            return message ? { ok: false, message, tone: "error" } : { ok: true };
          },
        });
        editor.classList.add("shader-ide-tree-workspace-edit");
        wrap.classList.add("has-workspace", "is-editing-workspace");
        wrap.appendChild(editor);
      } else if (isRootRow) {
        wrap.classList.add("has-workspace");
        wrap.appendChild(createWorkspaceButton(options.workspace));
      }
      appendRow(wrap, isRootRow);
      if (creatingIn === folder.path) {
        insertCreateRow(folder.path, row.depth + 1, null);
      }
      continue;
    }

    const { wrap, button } = createTreeRow({ kind: "file", depth: row.depth, path: row.file.path });
    const fileEntryKey = toWorkspaceFileSelectionKey(row.file.fileId);
    wrap.dataset.dropFolder = parentPath(row.file.path) || rootPath;
    dragEntryByKey.set(fileEntryKey, { kind: "file", fileId: row.file.fileId, filePath: row.file.path });
    const isSelected = options.selectedEntryKeys.has(fileEntryKey);
    button.classList.toggle("is-selected", isSelected);
    button.classList.toggle("is-active", row.file.fileId === options.activeFileId);
    button.dataset.entryKey = fileEntryKey;
    button.setAttribute("aria-selected", isSelected ? "true" : "false");
    button.appendChild(buildTreeItemContent(getVirtualFileDisplayName(row.file.path), fileGlyphKind(row.file.path)));
    if (isRenaming({ kind: "file", fileId: row.file.fileId, filePath: row.file.path })) {
      button.remove();
      wrap.classList.add("is-editing");
      wrap.appendChild(mountInlineEditor({
        entryKind: "file",
        iconKind: fileGlyphKind(row.file.path),
        initialDraft: getVirtualFileDisplayName(row.file.path),
        currentName: getVirtualFileDisplayName(row.file.path),
        siblingNames: siblingNamesOf(parentPath(row.file.path) || rootPath),
      }));
      treeEl.appendChild(wrap);
      continue;
    }
    button.addEventListener("click", (event) => {
      const selection = selectWithGesture(fileEntryKey, event);
      const hasModifiers = !!(event.ctrlKey || event.metaKey || event.shiftKey);
      if (!hasModifiers && selection.selectedEntryKeys.size === 1) {
        options.onSelectFile(row.file.fileId);
      }
    });
    button.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      selectSingleForContextMenu(fileEntryKey);
      options.onContextMenu(
        { kind: "file", fileId: row.file.fileId, filePath: row.file.path },
        { x: event.clientX, y: event.clientY },
      );
    });
    button.draggable = true;
    button.addEventListener("dragstart", (event) => startDrag(event, fileEntryKey));
    treeEl.appendChild(wrap);
  }

  options.listEl.classList.add("shader-ide-list--workspace-tree");
  bindTreeKeyboard(options.listEl, {
    setOpen: (path, open) => {
      if (options.collapsedFolderPaths.has(path) === open) options.onToggleFolder(path);
    },
  });
  options.listEl.oncontextmenu = (event) => {
    if (event.target !== options.listEl && event.target !== treeEl) return;
    event.preventDefault();
    const fallbackFolder = options.selectedFolderPath || rootPath;
    options.onContextMenu({ kind: "empty", folderPath: fallbackFolder }, { x: event.clientX, y: event.clientY });
  };
  options.listEl.ondragover = (event) => {
    const drag = activeTreeDrag;
    // Outside files are imported into any folder.
    if (!drag && !isExternalFileDrag(event)) return;
    const folder = dropFolderOf(event);
    const mode = drag && !isCopyDrop(event) ? "move" : "copy";
    const allowed = !drag || canDropTreeEntries(drag.entries, folder, mode, rootPath);
    if (allowed) event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = allowed ? mode : "none";
    paintDropRegion(allowed ? folder : null);
    const collapsedFolder = (event.target as Element | null)
      ?.closest<HTMLElement>(".shader-ide-tree-row[data-collapsed-folder]")?.dataset.collapsedFolder || null;
    if (collapsedFolder !== (dragExpandTimer?.folder ?? null)) {
      clearDragExpand();
      if (collapsedFolder) {
        const onToggleFolder = options.onToggleFolder;
        dragExpandTimer = {
          folder: collapsedFolder,
          handle: window.setTimeout(() => {
            dragExpandTimer = null;
            onToggleFolder(collapsedFolder);
          }, DRAG_EXPAND_DELAY_MS),
        };
      }
    }
    scrollTreeAtEdge(options.listEl, event.clientY);
  };
  options.listEl.ondragleave = (event) => {
    // Leaving a row for another row is not leaving the tree.
    if (event.relatedTarget instanceof Node && options.listEl.contains(event.relatedTarget)) return;
    paintDropRegion(null);
    clearDragExpand();
  };
  options.listEl.ondrop = (event) => {
    const drag = activeTreeDrag;
    if (!drag) {
      if (!isExternalFileDrag(event) || !event.dataTransfer) return;
      event.preventDefault();
      const folder = dropFolderOf(event);
      const items = captureDroppedItems(event.dataTransfer);
      endDrag();
      options.onDropExternal(items, folder);
      return;
    }
    event.preventDefault();
    const folder = dropFolderOf(event);
    const mode = isCopyDrop(event) ? "copy" : "move";
    const allowed = canDropTreeEntries(drag.entries, folder, mode, rootPath);
    endDrag();
    if (allowed) options.onDropEntries(drag.entries, folder, mode);
  };
  // Fires on the dragged row (or the list it was in) however the drag ended.
  options.listEl.ondragend = () => endDrag();
  if (activeTreeDrag?.listEl === options.listEl) {
    // Re-rendered mid-drag: mark the dragged rows again.
    for (const item of options.listEl.querySelectorAll<HTMLElement>(".shader-ide-tree-item[data-entry-key]")) {
      item.classList.toggle("is-dragging", activeTreeDrag.keys.has(item.dataset.entryKey as VirtualWorkspaceEntryKey));
    }
  }

  // No root row (the search hid it): the tree still goes in the list.
  if (!treeEl.isConnected) options.listEl.appendChild(treeEl);

  // Nothing but the root, and no name being typed: say how to fill it.
  if (!query && options.files.length === 0 && options.folders.length <= 1 && !inlineEdit) {
    options.listEl.appendChild(createEmptyGuide(options.emptyGuide));
  }

  // The search filtered out the new entry's folder: type the name at the top.
  if (creatingIn !== null && !focusInlineEditor) {
    insertCreateRow(creatingIn, folderDepth(creatingIn) + 1, treeEl.firstElementChild);
  }
  // An empty tree has no treeitems to hold: leave it out of the page.
  treeEl.hidden = !treeEl.firstElementChild;

  options.emptyEl.hidden = rows.length > 0;
  if (focusInlineEditor) {
    (focusInlineEditor as () => void)();
  } else if (focusedEntryKey) {
    options.listEl.querySelector<HTMLElement>(`[data-entry-key="${CSS.escape(focusedEntryKey)}"]`)?.focus({ preventScroll: true });
  }
}
