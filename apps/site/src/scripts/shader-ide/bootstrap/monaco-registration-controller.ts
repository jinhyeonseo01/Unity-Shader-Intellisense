import type {
  DefinitionNavigationSource,
  MonacoLike,
  RuntimeState,
} from "./runtime-state";
import type { EditorDocumentController } from "./editor-document-controller";
import type { ModelLifecycleController } from "./model-lifecycle-controller";
import { createStrictNavigationController } from "./strict-navigation-controller";
import { createMonacoProviderRegistry } from "./monaco-provider-registry";
import { createMonacoEditorActions } from "./monaco-editor-actions";

type TextFn = (
  state: RuntimeState,
  key: string,
  params?: Record<string, string | number>,
) => string;

export type MonacoRegistrationControllerDeps = {
  text: TextFn;
  setStatus: (state: RuntimeState, text: string) => void;
  editorDocument: Pick<
    EditorDocumentController,
    "flushPendingDocumentUpdate" | "navigateHistory" | "navigateToEntry" | "updateNavigationButtons"
  >;
  modelLifecycle: Pick<ModelLifecycleController, "captureLiveModelSnapshot" | "ensureModel">;
  // File views: the semantic tokens provider's only source.
  fileViews: {
    semanticTokensFor: (fileId: string) => Promise<Uint32Array>;
  };
  workbench: {
    isEditorEditableContext: () => boolean;
    focusFilesSearch: () => void;
    closeFileTab: (fileId: string) => Promise<void>;
  };
  scheduleActiveFileStatusRefresh: (delayMs: number) => void;
  setEditorZoomPercent: (nextPercent: number, options: { persist: boolean }) => void;
  syncEditorZoomUi: () => void;
};

export type MonacoRegistrationController = {
  registerProviders: () => Promise<void>;
  registerEditorCommands: () => void;
  registerEditorMetricsSync: () => void;
  registerEditorZoomControls: () => void;
};

export function createMonacoRegistrationController(
  state: RuntimeState,
  deps: MonacoRegistrationControllerDeps,
): MonacoRegistrationController {
  const strictNavigation = createStrictNavigationController(state, {
    editorDocument: deps.editorDocument,
  });

  const providers = createMonacoProviderRegistry(state, {
    modelLifecycle: deps.modelLifecycle,
    strictNavigation,
    fileViews: deps.fileViews,
  });

  const actions = createMonacoEditorActions(state, {
    editorDocument: deps.editorDocument,
    workbench: deps.workbench,
    strictNavigation,
    text: deps.text,
    setStatus: deps.setStatus,
    scheduleActiveFileStatusRefresh: deps.scheduleActiveFileStatusRefresh,
    setEditorZoomPercent: deps.setEditorZoomPercent,
    syncEditorZoomUi: deps.syncEditorZoomUi,
  });

  return {
    registerProviders: providers.registerProviders,
    registerEditorCommands: actions.registerEditorCommands,
    registerEditorMetricsSync: actions.registerEditorMetricsSync,
    registerEditorZoomControls: actions.registerEditorZoomControls,
  };
}

export type { DefinitionNavigationSource, MonacoLike };
