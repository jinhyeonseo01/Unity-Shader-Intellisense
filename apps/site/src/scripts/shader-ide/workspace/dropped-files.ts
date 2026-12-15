// Files dragged in from outside the page (desktop, file manager), and tree
// files dragged out of the explorer onto the editor or the tab strip.

/** What a drop of outside files carries. Entries keep folders walkable; a file
 *  without an entry (no File System API, or a synthetic drop) comes as a File. */
export type DroppedItems = { entries: FileSystemEntry[]; files: File[] };

export type DroppedFile = { relativePath: string; file: File };

/** Whether a drag carries files from outside the page. */
export function isExternalFileDrag(event: DragEvent): boolean {
  return !!event.dataTransfer && [...event.dataTransfer.types].includes("Files");
}

/** Must run inside the drop event: the browser empties the items after it. */
export function captureDroppedItems(dataTransfer: DataTransfer): DroppedItems {
  const entries: FileSystemEntry[] = [];
  const files: File[] = [];
  const items = [...dataTransfer.items].filter((item) => item.kind === "file");
  if (items.length === 0) return { entries, files: [...dataTransfer.files] };
  for (const item of items) {
    const entry = item.webkitGetAsEntry?.() ?? null;
    if (entry) {
      entries.push(entry);
      continue;
    }
    const file = item.getAsFile();
    if (file) files.push(file);
  }
  return { entries, files };
}

function readFileEntry(entry: FileSystemFileEntry): Promise<File> {
  return new Promise((resolve, reject) => entry.file(resolve, reject));
}

// readEntries hands out a folder's children in batches until an empty one.
async function readFolderEntries(entry: FileSystemDirectoryEntry): Promise<FileSystemEntry[]> {
  const reader = entry.createReader();
  const children: FileSystemEntry[] = [];
  for (;;) {
    // eslint-disable-next-line no-await-in-loop
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
    if (batch.length === 0) return children;
    children.push(...batch);
  }
}

/** Every file of the drop with its path below the drop (folder structure kept),
 *  and every dropped folder, empty ones included. */
export async function collectDroppedFiles(items: DroppedItems): Promise<{ files: DroppedFile[]; folders: string[] }> {
  const files: DroppedFile[] = items.files.map((file) => ({ relativePath: file.name, file }));
  const folders: string[] = [];
  const walk = async (entry: FileSystemEntry, prefix: string): Promise<void> => {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isFile) {
      files.push({ relativePath: path, file: await readFileEntry(entry as FileSystemFileEntry) });
      return;
    }
    if (!entry.isDirectory) return;
    folders.push(path);
    for (const child of await readFolderEntries(entry as FileSystemDirectoryEntry)) {
      // eslint-disable-next-line no-await-in-loop
      await walk(child, path);
    }
  };
  for (const entry of items.entries) {
    // eslint-disable-next-line no-await-in-loop
    await walk(entry, "");
  }
  return { files, folders };
}

/** The drag type of tree files on their way to the editor or the tab strip. */
export const TREE_FILES_DRAG_TYPE = "application/x-shader-ide-files";

export function isTreeFilesDrag(event: DragEvent): boolean {
  return !!event.dataTransfer && [...event.dataTransfer.types].includes(TREE_FILES_DRAG_TYPE);
}

export function readTreeFilesDrag(event: DragEvent): string[] {
  try {
    const ids: unknown = JSON.parse(event.dataTransfer?.getData(TREE_FILES_DRAG_TYPE) || "[]");
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}
