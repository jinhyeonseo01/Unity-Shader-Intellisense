import type { MonacoModel } from "./runtime-state-types";
import { definitionAt, referencesAt } from "./index-v6-bridge";
import { traceRuntime } from "../runtime-trace";
import type { ViewerLocation } from "../types";
import { getModelFileId } from "./model-registry";
import type {
  DefinitionNavigationSource,
  RuntimeState,
} from "./runtime-state";

// Definitions and references from the new analysis core: the Index v6 for
// package files, the v6 workspace worker for workspace files.
export function createStrictNavigationController(
  state: RuntimeState,
  deps: {
    editorDocument: {
      navigateToEntry: (
        entry: { fileId: string; line: number; col: number },
        options?: { trackHistory?: boolean; clearForward?: boolean },
      ) => Promise<void>;
    };
  },
) {
  async function resolveDefinitionLocationsAtPosition(
    model: MonacoModel,
    fileId: string,
    position: { lineNumber: number; column: number },
    options?: { source?: DefinitionNavigationSource },
  ): Promise<ViewerLocation[]> {
    const locations = await definitionAt(fileId, String(model?.getValue?.() ?? ""), position.lineNumber, position.column);
    traceRuntime("monaco", "definition-resolved", {
      source: options?.source || "provider-definition",
      fileId,
      line: position.lineNumber,
      col: position.column,
      count: locations.length,
    });
    return locations;
  }

  async function resolveReferenceLocationsAtPosition(
    model: MonacoModel,
    fileId: string,
    position: { lineNumber: number; column: number },
  ): Promise<ViewerLocation[]> {
    const locations = await referencesAt(fileId, String(model?.getValue?.() ?? ""), position.lineNumber, position.column);
    traceRuntime("monaco", "references-resolved", {
      fileId,
      line: position.lineNumber,
      col: position.column,
      count: locations.length,
    });
    return locations;
  }

  async function maybeNavigateToLocation(
    locations: ViewerLocation[],
    options?: { trackHistory?: boolean },
  ): Promise<void> {
    if (locations.length === 0) {
      traceRuntime("monaco", "definition-no-target");
      return;
    }
    const first = locations[0];
    traceRuntime("monaco", "definition-navigate", {
      targetFileId: first.fileId,
      line: first.range.start.line,
      col: first.range.start.col,
      score: first.score || 0,
      trackHistory: options?.trackHistory === true,
    });
    await deps.editorDocument.navigateToEntry(
      {
        fileId: first.fileId,
        line: Math.max(1, Math.floor(Number(first.range.start.line || 1))),
        col: Math.max(1, Math.floor(Number(first.range.start.col || 1))),
      },
      { trackHistory: options?.trackHistory === true, clearForward: true },
    );
  }

  async function runGoToDefinitionFromEditor(source: DefinitionNavigationSource): Promise<void> {
    traceRuntime("monaco", "go-to-definition-start", { source });
    const model = state.editor.getModel();
    const position = state.editor.getPosition();
    if (!model || !position) {
      return;
    }
    let fileId = "";
    try {
      fileId = getModelFileId(state, model);
    } catch {
      return;
    }
    try {
      const locations = await resolveDefinitionLocationsAtPosition(model, fileId, position, { source });
      await maybeNavigateToLocation(locations, { trackHistory: true });
    } catch (error) {
      console.warn("[shader-ide] go-to-definition failed", { source, fileId, error });
    }
  }

  return {
    resolveDefinitionLocationsAtPosition,
    resolveReferenceLocationsAtPosition,
    maybeNavigateToLocation,
    runGoToDefinitionFromEditor,
  };
}

export type StrictNavigationController = ReturnType<typeof createStrictNavigationController>;
