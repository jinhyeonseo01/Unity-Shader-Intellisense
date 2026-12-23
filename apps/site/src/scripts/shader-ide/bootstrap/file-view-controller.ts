import { formatMessage } from "@clerin/shader-engine/text/message";
import { isPackageFileId } from "@clerin/shader-engine/preprocess/include-resolver";
import { encodeSemanticTokens } from "@clerin/shader-engine/services/semantic-tokens";
import { inactiveRegionTokens, kindsOfResolvedNames } from "@clerin/shader-engine/services/file-view";
import { indexFileView, indexGlobalNameKinds, indexRowsOfAllProfiles, profileKey, resolveProfile, workerFileView } from "./index-v6-bridge";
import { fileViewMatchesSources, getLiveModelForFile, getTrackedModelFileIds, getTrackedModelVersion, toModelUri } from "./model-registry";
import type { RuntimeState, ViewerAppliedFileView } from "./runtime-state";
import type { Diagnostic } from "@clerin/shader-engine/language-service/diagnostics";
import { traceRuntime } from "../runtime-trace";

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function isCurrentFileView(state: RuntimeState, fileId: string, applied: ViewerAppliedFileView): boolean {
  return fileViewMatchesSources(state, fileId, applied) && applied.profileKey === profileKey(fileId);
}

// File views: a file's semantic tokens, inactive ranges
// and inactive spans come as one view of one profile and reach the editor together. The
// semantic tokens provider asks `semanticTokensFor`, which applies the view's
// dimming in the same tick it hands Monaco the view's tokens, so tokens and
// dimming never show two different profiles.
//
// Source: the Index v6 unit for a package file under the default
// profile (no keywords), where the index is exact; the worker's analysis for
// everything else (selected keywords, workspace files).
export function createFileViewController(state: RuntimeState) {
  const inFlight = new Map<string, Promise<ViewerAppliedFileView | null>>();


  async function load(fileId: string, docVersion: number, key: string, workspaceRevision: number): Promise<ViewerAppliedFileView | null> {
    const model = getLiveModelForFile(state, fileId);
    if (!model) return null;
    const started = performance.now();
    const profile = await resolveProfile(fileId);
    const source = profile.source;
    const view = source === "index"
      ? await indexFileView(fileId)
      : await workerFileView(fileId, isPackageFileId(fileId) ? "" : String(model.getValue?.() ?? ""), profile);
    if (!view) return null;
    const diagnostics = (view as { diagnostics?: Diagnostic[] }).diagnostics ?? [];
    // Inactive-region tokens: other profiles' index rows, then
    // names (the file's own resolved names, then the package's globals).
    const text = String(model.getValue?.() ?? "");
    const [otherProfiles, globals] = await Promise.all([indexRowsOfAllProfiles(fileId), indexGlobalNameKinds()]);
    const kindByName = new Map([...globals, ...kindsOfResolvedNames(view.tokens, text)]);
    const inactiveTokens = inactiveRegionTokens(view, { otherProfiles, text, kindByName });
    traceRuntime("monaco", "file-view-loaded", {
      fileId,
      viewSource: source, // "source" is reserved by the trace (replaced with its length)
      profileKey: key,
      tokens: view.tokens.length,
      inactiveTokens: inactiveTokens.length,
      inactiveRanges: view.inactive.length,
      inactiveSpans: view.inactiveSpans.length,
      diagnostics: diagnostics.length,
      ms: Math.round(performance.now() - started),
    });
    return { view, inactiveTokens, docVersion, workspaceRevision, profileKey: key, source, diagnostics };
  }

  /** The view of (file, its current version, the current profile): stored, in flight, or requested. */
  function ensure(fileId: string): Promise<ViewerAppliedFileView | null> {
    const stored = state.fileViewByFileId.get(fileId);
    if (stored && isCurrentFileView(state, fileId, stored)) return Promise.resolve(stored);
    const docVersion = getTrackedModelVersion(state, fileId);
    const key = profileKey(fileId);
    const workspaceRevision = state.virtualWorkspace.sourceRevision;
    const flightKey = `${fileId}|${docVersion}|${key}|${workspaceRevision}`;
    let pending = inFlight.get(flightKey);
    if (!pending) {
      pending = load(fileId, docVersion, key, workspaceRevision)
        .catch((error: unknown) => {
          console.warn("[shader-ide] file view failed", { fileId, error });
          return null;
        })
        .then((applied) => {
          inFlight.delete(flightKey);
          if (applied && isCurrentFileView(state, fileId, applied)) state.fileViewByFileId.set(fileId, applied);
          return applied;
        });
      inFlight.set(flightKey, pending);
    }
    return pending;
  }

  function clearDecorationsForFile(fileId: string): void {
    const model = getLiveModelForFile(state, fileId);
    const previous = state.inactiveBranchRangeDecorationIdsByFileId.get(fileId) || [];
    if (model && typeof model.deltaDecorations === "function" && previous.length > 0) {
      model.deltaDecorations(previous, []);
    }
    state.inactiveBranchRangeDecorationIdsByFileId.delete(fileId);
  }

  function clearAllDecorations(): void {
    const fileIds = new Set<string>([...state.inactiveBranchRangeDecorationIdsByFileId.keys(), ...getTrackedModelFileIds(state)]);
    for (const fileId of fileIds) clearDecorationsForFile(fileId);
  }

  // Dimming of a view's inactive ranges and spans (dropped macro
  // arguments); none when dimming is off.
  function applyDecorations(fileId: string, applied: ViewerAppliedFileView | null): void {
    const model = getLiveModelForFile(state, fileId);
    if (!model || typeof model.deltaDecorations !== "function") {
      state.inactiveBranchRangeDecorationIdsByFileId.delete(fileId);
      return;
    }
    const previous = state.inactiveBranchRangeDecorationIdsByFileId.get(fileId) || [];
    const lineCount = Math.max(1, Number(model.getLineCount?.() || 1));
    const stickiness = state.monaco.editor?.TrackedRangeStickiness?.NeverGrowsWhenTypingAtEdges;
    const decoration = (startLine: number, startColumn: number, endLine: number, endColumn: number) => ({
      range: new state.monaco.Range(startLine, startColumn, endLine, endColumn),
      options: { inlineClassName: "shader-ide-inactive-branch-range", stickiness },
    });
    const decorations = !state.inactiveDimmingEnabled || !applied
      ? []
      : [
        ...applied.view.inactive.map((range) => {
          const startLine = clamp(Math.floor(range.startLine), 1, lineCount);
          const endLine = clamp(Math.floor(range.endLine), startLine, lineCount);
          return decoration(startLine, 1, endLine, Math.max(1, Number(model.getLineMaxColumn?.(endLine) || 1)));
        }),
        ...applied.view.inactiveSpans.map((span) => {
          const startLine = clamp(span.startLine, 1, lineCount);
          const endLine = clamp(span.endLine, startLine, lineCount);
          return decoration(startLine, span.startCol, endLine, span.endCol);
        }),
      ];
    const nextIds = model.deltaDecorations(previous, decorations);
    if (nextIds.length > 0) state.inactiveBranchRangeDecorationIdsByFileId.set(fileId, nextIds);
    else state.inactiveBranchRangeDecorationIdsByFileId.delete(fileId);
  }

  /**
   * Semantic tokens provider entry: the encoded tokens of the file's current
   * view, after applying the same view's dimming. A view that went stale while
   * loading (edit, profile change) is followed by the newer one.
   */
  async function semanticTokensFor(fileId: string): Promise<Uint32Array> {
    let applied: ViewerAppliedFileView | null = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      applied = await ensure(fileId);
      if (!applied || isCurrentFileView(state, fileId, applied)) break;
    }
    if (!applied || !isCurrentFileView(state, fileId, applied)) return new Uint32Array();
    if (state.documentState.currentFileId === fileId) applyDecorations(fileId, applied);
    applyDiagnosticMarkers(state, fileId);
    traceRuntime("monaco", "file-view-applied", {
      fileId,
      viewSource: applied.source,
      profileKey: applied.profileKey,
      tokens: applied.view.tokens.length,
      inactiveTokens: applied.inactiveTokens.length,
      inactiveLines: applied.view.inactive.reduce((n, r) => n + r.endLine - r.startLine + 1, 0),
    });
    // Inactive-region tokens carry the `inactive` modifier; the theme grays them
    // when "dim inactive preprocessor code" is on.
    const tokens = [...applied.view.tokens, ...applied.inactiveTokens].sort((a, b) => a.line - b.line || a.col - b.col);
    return new Uint32Array(encodeSemanticTokens(tokens));
  }

  /**
   * Re-present the current file: re-apply its stored view's dimming (dimming
   * toggled), or ask the editor for new semantic tokens, which brings the new
   * view's tokens and dimming together (profile changed, file shown again).
   */
  function refreshCurrentFile(): void {
    const fileId = state.documentState.currentFileId;
    if (!fileId) {
      clearAllDecorations();
      return;
    }
    const stored = state.fileViewByFileId.get(fileId);
    if (stored && isCurrentFileView(state, fileId, stored)) {
      applyDecorations(fileId, stored);
      return;
    }
    state.semanticTokensDidChange.fire();
  }

  return {
    clearAllDecorations,
    clearDecorationsForFile,
    refreshCurrentFile,
    semanticTokensFor,
    /** The view of the file's current version and profile (shared with the editor's request). */
    viewFor: ensure,
  };
}

// Markers show only while editing a workspace (edit page, editable editor).
function diagnosticsShown(state: RuntimeState): boolean {
  return state.workbenchState.activePageId === "edit" && state.uiState.isEditable;
}

/**
 * Markers of a file from its current view: the view's
 * diagnostics, so they match the shown tokens' document version and profile.
 * Without a current view the old markers stay until the provider brings one.
 */
export function applyDiagnosticMarkers(state: RuntimeState, fileId: string): void {
  const model = getLiveModelForFile(state, fileId);
  if (!model) return;
  if (!diagnosticsShown(state)) {
    state.monaco.editor.setModelMarkers(model, "shader-ide", []);
    return;
  }
  const applied = state.fileViewByFileId.get(fileId);
  if (!applied || !isCurrentFileView(state, fileId, applied)) return;
  const severityOf = (s: string) => (s === "error" ? state.monaco.MarkerSeverity.Error : s === "warning" ? state.monaco.MarkerSeverity.Warning : state.monaco.MarkerSeverity.Info);
  state.monaco.editor.setModelMarkers(model, "shader-ide", applied.diagnostics.map((d) => ({
    severity: severityOf(d.severity), code: d.code, message: formatMessage(d.message),
    startLineNumber: d.line, startColumn: d.col, endLineNumber: d.endLine, endColumn: d.endCol,
    relatedInformation: d.related?.map((r) => ({
      resource: toModelUri(state.monaco, r.fileId), message: formatMessage(r.message),
      startLineNumber: r.line, startColumn: r.col, endLineNumber: r.endLine, endColumn: r.endCol,
    })),
  })));
}
