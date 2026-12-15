import type { ViewerFileEntry, ViewerFilePayload, ViewerManifest } from "../types";

export type ViewerDocumentState = {
  manifest: ViewerManifest;
  filesById: Map<string, ViewerFileEntry>;
  filePayloadCache: Map<string, ViewerFilePayload>;
  fileLoadPromises: Map<string, Promise<ViewerFilePayload>>;
  currentFileId: string | null;
  sessionStoragePrefix: string;
};

export function createDocumentState(manifest: ViewerManifest): ViewerDocumentState {
  return {
    manifest,
    filesById: new Map(manifest.files.map((file) => [file.fileId, file])),
    filePayloadCache: new Map(),
    fileLoadPromises: new Map(),
    currentFileId: null,
    sessionStoragePrefix: `shader-ide:${manifest.versionDir}:`,
  };
}

