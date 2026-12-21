import { isVirtualFileId } from "../state/virtual-workspace-state";
import { traceRuntime } from "../runtime-trace";
import type { MonacoLike, RuntimeState, ViewerAppliedFileView } from "./runtime-state";
import type { MonacoModel, MonacoUri } from "./runtime-state-types";

type TrackModelOptions = {
  reason?: string;
};

export function fileViewMatchesSources(state: RuntimeState, fileId: string, applied: ViewerAppliedFileView): boolean {
  return applied.docVersion === getTrackedModelVersion(state, fileId)
    && (applied.source === "index" || applied.workspaceRevision === state.virtualWorkspace.sourceRevision);
}

function parseModelFileIdFromUri(uriLike: unknown): string | null {
  const uri = String(uriLike || "").trim();
  if (!uri) return null;
  const match = /^inmemory:\/\/shader-ide\/([^?#]+)$/.exec(uri);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}

function isKnownRuntimeFileId(state: RuntimeState, fileId: string): boolean {
  return state.documentState.filesById.has(fileId)
    || state.modelState.byFileId.has(fileId)
    || isVirtualFileId(fileId);
}

function getTrackedVersionFromState(state: RuntimeState, fileId: string): number | null {
  const version = state.modelState.versionByFileId.get(fileId);
  if (!Number.isFinite(version) || Number(version) <= 0) {
    return null;
  }
  return Math.max(1, Math.floor(Number(version)));
}

export function toModelUri(monaco: MonacoLike, fileId: string): MonacoUri {
  return monaco.Uri.parse(`inmemory://shader-ide/${encodeURIComponent(fileId)}`);
}

export function getModelDocumentVersion(model: MonacoModel): number {
  const version = Number(model?.getVersionId?.() || model?.getAlternativeVersionId?.() || 1);
  return Number.isFinite(version) && version > 0 ? Math.floor(version) : 1;
}

export function hasTrackedModelEntry(state: RuntimeState, fileId: string): boolean {
  return state.modelState.byFileId.has(fileId) || state.modelState.versionByFileId.has(fileId);
}

export function getTrackedModelVersion(state: RuntimeState, fileId: string): number {
  const model = getLiveModelForFile(state, fileId);
  if (model) {
    return getTrackedVersionFromState(state, fileId) || getModelDocumentVersion(model);
  }
  return getTrackedVersionFromState(state, fileId) || 1;
}

export function trackModelForFile(
  state: RuntimeState,
  fileId: string,
  model: MonacoModel,
  options?: TrackModelOptions,
): MonacoModel {
  const previousModel = state.modelState.byFileId.get(fileId) || null;
  const previousUri = previousModel ? String(previousModel.uri || "") : "";
  const nextUri = String(model?.uri || "");
  const nextUriMappedBefore = nextUri ? state.modelState.fileIdByUri.get(nextUri) : null;
  const changed = !previousModel || previousModel !== model || previousUri !== nextUri || nextUriMappedBefore !== fileId;
  state.modelState.byFileId.set(fileId, model);
  state.modelState.versionByFileId.set(fileId, getModelDocumentVersion(model));
  if (nextUri) {
    state.modelState.fileIdByUri.set(nextUri, fileId);
  }
  if (options?.reason && changed) {
    traceRuntime("document", "model-registry-repair", {
      fileId,
      reason: options.reason,
      previousUri: previousUri || null,
      nextUri: nextUri || null,
      version: getTrackedVersionFromState(state, fileId) || 1,
    });
  }
  return model;
}

export function resolveModelFileIdFromUri(
  state: RuntimeState,
  uriLike: unknown,
  options?: {
    model?: MonacoModel;
  },
): string | null {
  const uri = String(uriLike || "").trim();
  if (!uri) return null;
  const parsed = parseModelFileIdFromUri(uri);
  const mapped = state.modelState.fileIdByUri.get(uri);
  if (mapped && parsed && parsed !== mapped && isKnownRuntimeFileId(state, parsed)) {
    state.modelState.fileIdByUri.set(uri, parsed);
    if (options?.model) {
      trackModelForFile(state, parsed, options.model, { reason: "uri-map-corrected" });
    } else {
      traceRuntime("document", "model-registry-repair", {
        fileId: parsed,
        reason: "uri-map-corrected",
        previousFileId: mapped,
        nextUri: uri,
      });
    }
    return parsed;
  }
  if (mapped) {
    if (options?.model) {
      trackModelForFile(state, mapped, options.model);
    }
    return mapped;
  }
  if (!parsed || !isKnownRuntimeFileId(state, parsed)) {
    return null;
  }
  state.modelState.fileIdByUri.set(uri, parsed);
  if (options?.model) {
    trackModelForFile(state, parsed, options.model, { reason: "uri-lookup-recover" });
  } else {
    traceRuntime("document", "model-registry-repair", {
      fileId: parsed,
      reason: "uri-map-recover",
      nextUri: uri,
    });
  }
  return parsed;
}

export function tryGetModelFileId(state: RuntimeState, model: MonacoModel): string | null {
  return resolveModelFileIdFromUri(state, model?.uri, { model });
}

export function getModelFileId(state: RuntimeState, model: MonacoModel): string {
  const fileId = tryGetModelFileId(state, model);
  if (!fileId) {
    throw new Error(`Unmapped model uri: ${String(model?.uri || "")}`);
  }
  return fileId;
}

export function getLiveModelForFile(state: RuntimeState, fileId: string): MonacoModel | null {
  const tracked = state.modelState.byFileId.get(fileId) || null;
  const canonical = state.monaco.editor.getModel(toModelUri(state.monaco, fileId));
  if (canonical) {
    const mapped = resolveModelFileIdFromUri(state, canonical.uri, { model: canonical });
    if (canonical !== tracked || mapped !== fileId) {
      return trackModelForFile(state, fileId, canonical, {
        reason: tracked ? "canonical-replace" : "canonical-recover",
      });
    }
    state.modelState.versionByFileId.set(fileId, getModelDocumentVersion(canonical));
    return canonical;
  }
  if (!tracked) {
    return null;
  }
  if (tracked.isDisposed?.() === true) {
    state.modelState.byFileId.delete(fileId);
    state.modelState.versionByFileId.delete(fileId);
    if (previousUriMatchesFile(state, tracked, fileId)) {
      state.modelState.fileIdByUri.delete(String(tracked.uri || ""));
    }
    traceRuntime("document", "model-registry-repair", {
      fileId,
      reason: "disposed-entry-clear",
    });
    return null;
  }
  if (!resolveModelFileIdFromUri(state, tracked.uri, { model: tracked })) {
    return trackModelForFile(state, fileId, tracked, {
      reason: "tracked-uri-recover",
    });
  }
  state.modelState.versionByFileId.set(fileId, getModelDocumentVersion(tracked));
  return tracked;
}

function previousUriMatchesFile(state: RuntimeState, model: MonacoModel, fileId: string): boolean {
  const uri = String(model?.uri || "");
  return !!uri && state.modelState.fileIdByUri.get(uri) === fileId;
}

export function getTrackedModelFileIds(state: RuntimeState): string[] {
  const out = new Set<string>();
  for (const fileId of state.modelState.byFileId.keys()) {
    if (getLiveModelForFile(state, fileId)) {
      out.add(fileId);
    }
  }
  const liveModels = state.monaco.editor.getModels?.() || [];
  for (const model of liveModels) {
    const fileId = tryGetModelFileId(state, model);
    if (fileId) {
      out.add(fileId);
    }
  }
  return [...out];
}

export function disposeModelForFile(state: RuntimeState, fileId: string): MonacoModel | null {
  const model = getLiveModelForFile(state, fileId) || state.modelState.byFileId.get(fileId) || null;
  state.modelState.byFileId.delete(fileId);
  state.modelState.versionByFileId.delete(fileId);
  if (model && previousUriMatchesFile(state, model, fileId)) {
    state.modelState.fileIdByUri.delete(String(model.uri || ""));
  }
  if (model) {
    model.dispose?.();
  }
  return model;
}
