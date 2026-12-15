import { DEFINITION_NAV_COMMAND_IDS, HOVER_GO_TO_DEFINITION_COMMAND_ID } from "./constants";
import { installEditorTouchGestures } from "./editor-touch-gestures";
import { defaultEditorZoomPercent, stepEditorZoomPercent } from "./settings-editor";
import type {
  DefinitionNavigationSource,
  MonacoCommandService,
  RuntimeState,
} from "./runtime-state";

export function createMonacoEditorActions(
  state: RuntimeState,
  deps: {
    editorDocument: {
      flushPendingDocumentUpdate: (fileId: string) => Promise<void>;
      navigateHistory: (direction: "back" | "forward") => Promise<void>;
      updateNavigationButtons: () => void;
    };
    workbench: {
      isEditorEditableContext: () => boolean;
      focusFilesSearch: () => void;
      closeFileTab: (fileId: string) => Promise<void>;
    };
    strictNavigation: {
      runGoToDefinitionFromEditor: (source: DefinitionNavigationSource) => Promise<void>;
    };
    text: (
      state: RuntimeState,
      key: string,
      params?: Record<string, string | number>,
    ) => string;
    setStatus: (state: RuntimeState, text: string) => void;
    scheduleActiveFileStatusRefresh: (delayMs: number) => void;
    setEditorZoomPercent: (nextPercent: number, options: { persist: boolean }) => void;
    syncEditorZoomUi: () => void;
  },
) {
  function registerEditorCommands(): void {
    const monaco = state.monaco;
    const runEditorAction = (actionId: string, payload: unknown = null) => {
      state.editor.trigger("keyboard", actionId, payload);
    };
    const runGoToDefinition = (source: DefinitionNavigationSource) => {
      void deps.strictNavigation.runGoToDefinitionFromEditor(source);
    };
    const runSave = async () => {
      const model = state.editor.getModel();
      if (!model) return;
      const fileId = String(state.documentState.currentFileId || "");
      if (!fileId) return;
      await deps.editorDocument.flushPendingDocumentUpdate(fileId);
      deps.setStatus(state, deps.text(state, "status.session.saved", { fileId }));
      deps.scheduleActiveFileStatusRefresh(1300);
    };
    const runExport = () => {
      state.layout.exportButtonEl.click();
    };
    const runFind = () => runEditorAction("actions.find");
    const runReplace = () => {
      if (!deps.workbench.isEditorEditableContext()) return;
      runEditorAction("editor.action.startFindReplaceAction");
    };
    const runGoToLine = () => runEditorAction("editor.action.gotoLine");
    const runQuickCommand = () => runEditorAction("editor.action.quickCommand");
    const runPeekDefinition = () => runEditorAction("editor.action.peekDefinition");
    const runFindReferences = () => runEditorAction("editor.action.referenceSearch.trigger");
    const runToggleComment = () => {
      if (!deps.workbench.isEditorEditableContext()) return;
      runEditorAction("editor.action.commentLine");
    };
    const runMoveLineUp = () => {
      if (!deps.workbench.isEditorEditableContext()) return;
      runEditorAction("editor.action.moveLinesUpAction");
    };
    const runMoveLineDown = () => {
      if (!deps.workbench.isEditorEditableContext()) return;
      runEditorAction("editor.action.moveLinesDownAction");
    };
    const runCopyLineUp = () => {
      if (!deps.workbench.isEditorEditableContext()) return;
      runEditorAction("editor.action.copyLinesUpAction");
    };
    const runCopyLineDown = () => {
      if (!deps.workbench.isEditorEditableContext()) return;
      runEditorAction("editor.action.copyLinesDownAction");
    };
    const runDeleteLine = () => {
      if (!deps.workbench.isEditorEditableContext()) return;
      runEditorAction("editor.action.deleteLines");
    };
    const runZoomIn = () => deps.setEditorZoomPercent(stepEditorZoomPercent(state.codeZoomPercent, 1), { persist: true });
    const runZoomOut = () => deps.setEditorZoomPercent(stepEditorZoomPercent(state.codeZoomPercent, -1), { persist: true });
    const runZoomReset = () => deps.setEditorZoomPercent(defaultEditorZoomPercent(), { persist: true });
    const runFocusFilesSearch = () => deps.workbench.focusFilesSearch();
    const runCloseCurrentTab = () => {
      const currentFileId = state.documentState.currentFileId;
      if (!currentFileId) return;
      void deps.workbench.closeFileTab(currentFileId);
    };
    const runUndo = () => {
      if (!deps.workbench.isEditorEditableContext()) return;
      state.editor.trigger("keyboard", "undo", null);
    };
    const runRedo = () => {
      if (!deps.workbench.isEditorEditableContext()) return;
      state.editor.trigger("keyboard", "redo", null);
    };

    const installDefinitionCommandBridge = (): void => {
      const definitionCommandIds = new Set<string>(DEFINITION_NAV_COMMAND_IDS);
      // `_commandService` is private to Monaco; it is the only way to route
      // the built-in "Go to Definition" commands through the IDE's navigation.
      const commandService = (state.editor as unknown as { _commandService?: MonacoCommandService })._commandService ?? null;
      if (!commandService || typeof commandService.executeCommand !== "function") {
        return;
      }
      if (commandService.__shaderIdeDefinitionBridgeInstalled) return;
      const originalExecuteCommand = commandService.executeCommand.bind(commandService);
      commandService.executeCommand = (commandId: string, ...args: unknown[]) => {
        if (definitionCommandIds.has(String(commandId || ""))) {
          runGoToDefinition("editor-context-menu");
          return Promise.resolve(undefined);
        }
        return originalExecuteCommand(commandId, ...args);
      };
      commandService.__shaderIdeDefinitionBridgeInstalled = true;
    };
    installDefinitionCommandBridge();

    monaco.editor.registerCommand(HOVER_GO_TO_DEFINITION_COMMAND_ID, (_accessor, lineNumber: unknown, column: unknown) => {
      if (typeof lineNumber !== "number" || typeof column !== "number") return;
      state.editor.setPosition({ lineNumber, column });
      runGoToDefinition("hover-link");
    });

    installEditorTouchGestures(state, { setEditorZoomPercent: deps.setEditorZoomPercent });

    state.editor.addCommand(monaco.KeyCode.F12, () => runGoToDefinition("editor-keyboard"));
    state.editor.addCommand(monaco.KeyCode.F2, () => runGoToDefinition("editor-keyboard"));
    state.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => runGoToDefinition("editor-keyboard"));
    state.editor.addCommand(monaco.KeyMod.Alt | monaco.KeyCode.LeftArrow, () => { void deps.editorDocument.navigateHistory("back"); });
    state.editor.addCommand(monaco.KeyMod.Alt | monaco.KeyCode.RightArrow, () => { void deps.editorDocument.navigateHistory("forward"); });
    state.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyZ, () => runUndo());
    state.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyZ, () => runRedo());
    state.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyY, () => runRedo());
    state.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Space, () => { state.editor.trigger("keyboard", "editor.action.triggerSuggest", {}); });
    state.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => { void runSave(); });
    state.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyS, () => runExport());
    state.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyF, () => runFind());
    state.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyH, () => runReplace());
    state.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyG, () => runGoToLine());
    state.editor.addCommand(monaco.KeyCode.F1, () => runQuickCommand());
    state.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyP, () => runQuickCommand());
    state.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyP, () => runFocusFilesSearch());
    state.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyW, () => runCloseCurrentTab());
    state.editor.addCommand(monaco.KeyMod.Shift | monaco.KeyCode.F12, () => runFindReferences());
    state.editor.addCommand(monaco.KeyMod.Alt | monaco.KeyCode.F12, () => runPeekDefinition());
    state.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyK, () => runDeleteLine());
    state.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Equal, () => runZoomIn());
    state.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Minus, () => runZoomOut());
    state.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Digit0, () => runZoomReset());
    state.editor.addCommand(monaco.KeyMod.Alt | monaco.KeyCode.UpArrow, () => runMoveLineUp());
    state.editor.addCommand(monaco.KeyMod.Alt | monaco.KeyCode.DownArrow, () => runMoveLineDown());
    state.editor.addCommand(monaco.KeyMod.Alt | monaco.KeyMod.Shift | monaco.KeyCode.UpArrow, () => runCopyLineUp());
    state.editor.addCommand(monaco.KeyMod.Alt | monaco.KeyMod.Shift | monaco.KeyCode.DownArrow, () => runCopyLineDown());
    state.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Slash, () => runToggleComment());

    // Ctrl/Cmd+click: go to definition. Right-click (focus, cursor, keeping a
    // selection the click is inside) is Monaco's own context-menu handling.
    state.editor.onMouseDown((event) => {
      const browserEvent = event.event?.browserEvent as MouseEvent | undefined;
      const position = event.target?.position;
      const targetType = event.target?.type;
      if (targetType !== monaco.editor.MouseTargetType.CONTENT_TEXT) return;
      const hasModifier = !!browserEvent && (browserEvent.ctrlKey || browserEvent.metaKey);
      if (!hasModifier || !position) return;
      browserEvent.preventDefault();
      browserEvent.stopPropagation();
      state.editor.setPosition(position);
      runGoToDefinition("editor-mouse-modifier");
    });

    window.addEventListener("keydown", (event) => {
      const inViewerContext = state.editor.hasTextFocus() || state.root.contains(document.activeElement);
      if (!inViewerContext) return;
      // Go to definition only from the editor: elsewhere F2 belongs to the
      // explorer (rename), which this capture listener would otherwise swallow.
      const isGoDef = state.editor.hasTextFocus()
        && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && (event.key === "F12" || event.key === "F2");
      const isHistoryBack = event.altKey && !event.shiftKey && !event.ctrlKey && !event.metaKey && event.key === "ArrowLeft";
      const isHistoryForward = event.altKey && !event.shiftKey && !event.ctrlKey && !event.metaKey && event.key === "ArrowRight";
      const lower = event.key.toLowerCase();
      const isSave = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && lower === "s";
      const isExport = (event.ctrlKey || event.metaKey) && !event.altKey && event.shiftKey && lower === "s";
      const isFind = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && lower === "f";
      const isReplace = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && lower === "h";
      const isGoLine = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && lower === "g";
      const isQuickCommand = (event.ctrlKey || event.metaKey) && !event.altKey && event.shiftKey && lower === "p";
      const isFocusFiles = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && lower === "p";
      const isCloseTab = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && lower === "w";
      const isZoomReset = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && lower === "0";
      const isZoomIn = (event.ctrlKey || event.metaKey) && !event.altKey && ((event.shiftKey && lower === "=") || lower === "+" || lower === "add");
      const isZoomOut = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && (lower === "-" || lower === "_" || lower === "subtract");
      if (!isGoDef && !isHistoryBack && !isHistoryForward && !isSave && !isExport && !isFind && !isReplace && !isGoLine && !isQuickCommand && !isFocusFiles && !isCloseTab && !isZoomIn && !isZoomOut && !isZoomReset) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      if (isGoDef) runGoToDefinition("editor-keyboard");
      else if (isHistoryBack) void deps.editorDocument.navigateHistory("back");
      else if (isHistoryForward) void deps.editorDocument.navigateHistory("forward");
      else if (isSave) void runSave();
      else if (isExport) runExport();
      else if (isFind) runFind();
      else if (isReplace) runReplace();
      else if (isGoLine) runGoToLine();
      else if (isQuickCommand) runQuickCommand();
      else if (isFocusFiles) runFocusFilesSearch();
      else if (isCloseTab) runCloseCurrentTab();
      else if (isZoomIn) runZoomIn();
      else if (isZoomOut) runZoomOut();
      else if (isZoomReset) runZoomReset();
    }, true);

    state.layout.navBackEl.addEventListener("click", () => {
      void deps.editorDocument.navigateHistory("back");
    });
    state.layout.navForwardEl.addEventListener("click", () => {
      void deps.editorDocument.navigateHistory("forward");
    });
    deps.editorDocument.updateNavigationButtons();
  }

  function registerEditorMetricsSync(): void {
    const remeasure = () => {
      try {
        state.monaco.editor.remeasureFonts?.();
      } catch {
        // Ignore platform-specific font API failures.
      }
      state.editor.layout();
    };
    window.requestAnimationFrame(remeasure);
    const fontSet = document.fonts;
    if (!fontSet) return;
    if (typeof fontSet.ready?.then === "function") {
      fontSet.ready.then(() => {
        window.requestAnimationFrame(remeasure);
      }).catch(() => {});
    }
    if (typeof fontSet.addEventListener === "function") {
      const onFontEvent = () => {
        window.requestAnimationFrame(remeasure);
      };
      fontSet.addEventListener("loadingdone", onFontEvent);
      fontSet.addEventListener("loadingerror", onFontEvent);
    }
  }

  function registerEditorZoomControls(): void {
    for (const zoom of state.layout.zoomControls) {
      zoom.outEl.addEventListener("click", () => {
        deps.setEditorZoomPercent(stepEditorZoomPercent(state.codeZoomPercent, -1), { persist: true });
      });
      zoom.inEl.addEventListener("click", () => {
        deps.setEditorZoomPercent(stepEditorZoomPercent(state.codeZoomPercent, 1), { persist: true });
      });
      zoom.resetEl.addEventListener("click", () => {
        deps.setEditorZoomPercent(defaultEditorZoomPercent(), { persist: true });
      });
    }
    const editorDomNode = state.editor.getDomNode?.() as HTMLElement | null;
    const wheelTarget = editorDomNode || state.layout.editorEl;
    if (wheelTarget) {
      wheelTarget.addEventListener("wheel", (event) => {
        if (!(event.ctrlKey || event.metaKey)) return;
        if (event.deltaY === 0) return;
        event.preventDefault();
        const direction: 1 | -1 = event.deltaY < 0 ? 1 : -1;
        deps.setEditorZoomPercent(stepEditorZoomPercent(state.codeZoomPercent, direction), { persist: true });
      }, { passive: false });
    }
    deps.syncEditorZoomUi();
  }

  return {
    registerEditorCommands,
    registerEditorMetricsSync,
    registerEditorZoomControls,
  };
}
