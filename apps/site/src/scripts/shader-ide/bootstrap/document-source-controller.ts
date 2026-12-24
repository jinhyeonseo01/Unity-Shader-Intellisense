import type { ViewerFilePayload } from "../types";
import type { ViewerDocumentSnapshot } from "../types";
import {
  getVirtualFileById,
  isVirtualFileId,
  type VirtualWorkspaceFile,
} from "../state/virtual-workspace-state";
import { traceRuntime } from "../runtime-trace";
import { indexSourceText } from "./index-v6-bridge";
import type { RuntimeState } from "./runtime-state-types";
import { getLiveModelForFile, hasTrackedModelEntry } from "./model-registry";

export type DocumentSourceController = {
  loadFilePayload: (fileId: string) => Promise<ViewerFilePayload>;
  captureStaticDocumentSnapshot: (fileId: string) => Promise<ViewerDocumentSnapshot>;
};

function resolveVirtualFilePayloadSource(
  state: RuntimeState,
  file: VirtualWorkspaceFile,
): { source: string; reason: "live-model" | "workspace-state" } {
  const liveModel = getLiveModelForFile(state, file.fileId);
  if (liveModel) {
    return {
      source: String(liveModel.getValue?.() || ""),
      reason: "live-model",
    };
  }
  return {
    source: String(file.source || ""),
    reason: "workspace-state",
  };
}

function createVirtualFilePayload(state: RuntimeState, file: VirtualWorkspaceFile): ViewerFilePayload {
  const { source, reason } = resolveVirtualFilePayloadSource(state, file);
  traceRuntime("document", "virtual-payload-source", {
    fileId: file.fileId,
    reason,
    lineCount: Math.max(1, source.split(/\r?\n/).length),
  });
  return { fileId: file.fileId, displayPath: file.path, language: file.language, source };
}

function resolveStaticSnapshotFallbackReason(state: RuntimeState, fileId: string): string | null {
  if (state.documentState.currentFileId === fileId) {
    return "current-file-no-live-model";
  }
  if (hasTrackedModelEntry(state, fileId)) {
    return "tracked-file-no-live-model";
  }
  return null;
}

export function createDocumentSourceController(state: RuntimeState): DocumentSourceController {
  async function loadFilePayload(fileId: string): Promise<ViewerFilePayload> {
    if (isVirtualFileId(fileId)) {
      const virtual = getVirtualFileById(state.virtualWorkspace, fileId);
      if (!virtual) {
        throw new Error(`Unknown virtual fileId: ${fileId}`);
      }
      const payload = createVirtualFilePayload(state, virtual);
      state.documentState.filePayloadCache.set(fileId, payload);
      return payload;
    }

    const cached = state.documentState.filePayloadCache.get(fileId);
    if (cached) return cached;
    const pending = state.filePayloadPromises.get(fileId);
    if (pending) return pending;

    const entry = state.documentState.filesById.get(fileId);
    if (!entry) {
      throw new Error(`Unknown fileId: ${fileId}`);
    }

    // Package sources come from Index v6 (plain text).
    const load = indexSourceText(fileId).then((source): ViewerFilePayload => {
      if (source === null) throw new Error(`Source not found in Index v6: ${fileId}`);
      return { fileId: entry.fileId, displayPath: entry.displayPath, language: entry.language, source };
    });
    const promise = load.then((payload) => {
      state.documentState.filePayloadCache.set(fileId, payload);
      state.filePayloadPromises.delete(fileId);
      return payload;
    });
    state.filePayloadPromises.set(fileId, promise);
    return promise;
  }

  async function captureStaticDocumentSnapshot(fileId: string): Promise<ViewerDocumentSnapshot> {
    const payload = await loadFilePayload(fileId);
    const snapshot = {
      source: String(payload.source || ""),
      version: 1,
    };
    const fallbackReason = resolveStaticSnapshotFallbackReason(state, fileId);
    if (fallbackReason) {
      traceRuntime("document", "snapshot-payload-fallback", {
        fileId,
        reason: fallbackReason,
        version: snapshot.version,
        sourceLength: snapshot.source.length,
      });
    }
    return snapshot;
  }

  return {
    loadFilePayload,
    captureStaticDocumentSnapshot,
  };
}
