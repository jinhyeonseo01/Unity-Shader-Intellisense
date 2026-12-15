import { indexSearchEntries, isIndexUnavailable } from "./index-v6-bridge";
import { clearActivityNotice, setActivityNotice, type ActivityNotice } from "../viewer/activity";
import { collectIndexKindOptions } from "../index/symbol-index-model";
import { resetSymbolIndexQueryCache } from "../index/symbol-index-query";
import type { getViewerText } from "../i18n";
import { PROJECT_SYMBOL_HYDRATION_DELAY_FALLBACK_MS, PROJECT_SYMBOL_HYDRATION_IDLE_TIMEOUT_MS } from "./constants";
import type { RuntimeState } from "./runtime-state";
import { traceRuntime } from "../runtime-trace";

type TextFn = (
  state: RuntimeState,
  key: Parameters<typeof getViewerText>[1],
  params?: Record<string, string | number>,
) => string;

export type ProjectSymbolHydrationControllerDeps = {
  text: TextFn;
  setStatus: (state: RuntimeState, text: string) => void;
  syncProjectSymbolUiState: (state: RuntimeState) => void;
  scheduleActiveFileStatusRefresh: (state: RuntimeState, delayMs: number) => void;
};

export type ProjectSymbolHydrationController = {
  requestProjectSymbolHydration: () => Promise<void>;
  scheduleProjectSymbolHydration: () => void;
};

function applyProjectIndexEntries(
  state: RuntimeState,
  entries: RuntimeState["projectIndexEntries"],
): void {
  state.projectIndexEntries = entries;
  state.indexKindOptions = collectIndexKindOptions(entries);
  state.indexKindOptionsRenderKey = "";
  resetSymbolIndexQueryCache(state.indexQueryCache, entries);
}

// Loads the Index page's symbol rows from Index v6 once the viewer is idle.
export function createProjectSymbolHydrationController(
  state: RuntimeState,
  deps: ProjectSymbolHydrationControllerDeps,
): ProjectSymbolHydrationController {
  // A failed load shows in the toolbar with a retry (the bytes of search.json
  // show there while it loads). When the index itself is unavailable, its own
  // notice is shown and its retry loads the symbols too (bootstrap.ts).
  const failedNotice: ActivityNotice = {
    key: "status.symbol.failed.text",
    actionKey: "activity.action.retry",
    error: true,
    action: () => void requestProjectSymbolHydration(),
  };

  async function requestProjectSymbolHydration(): Promise<void> {
    if (state.projectSymbolHydrationInFlight) return;
    const isRetry = state.projectSymbolsFailed;
    const hadInstalledSymbols = state.projectSymbolsReady;
    state.projectSymbolHydrationInFlight = true;
    if (!hadInstalledSymbols) {
      state.projectSymbolsFailed = false;
    }
    clearActivityNotice(failedNotice);
    deps.syncProjectSymbolUiState(state);
    if (hadInstalledSymbols) {
      deps.setStatus(state, deps.text(state, "status.symbol.refreshing"));
    } else if (isRetry) {
      deps.setStatus(state, deps.text(state, "status.symbol.retrying"));
    }
    try {
      await installIndexV6Entries();
    } finally {
      state.projectSymbolHydrationInFlight = false;
      if (state.projectSymbolsFailed && !isIndexUnavailable()) setActivityNotice(failedNotice);
      deps.syncProjectSymbolUiState(state);
    }
  }

  // Index page entries from Index v6 (symbol search rows).
  async function installIndexV6Entries(): Promise<void> {
    const entries = await indexSearchEntries();
    if (!entries || entries.length === 0) {
      state.projectSymbolsFailed = !state.projectSymbolsReady;
      return;
    }
    applyProjectIndexEntries(state, entries.filter((entry) => state.documentState.filesById.has(entry.fileId)));
    state.projectSymbolsReady = true;
    state.projectSymbolsFailed = false;
    state.projectSymbolCount = state.projectIndexEntries.length;
    traceRuntime("bootstrap", "project-index-v6-installed", { entries: state.projectIndexEntries.length });
    deps.syncProjectSymbolUiState(state);
    deps.scheduleActiveFileStatusRefresh(state, 0);
  }

  function scheduleProjectSymbolHydration(): void {
    const requestIdle =
      "requestIdleCallback" in window
        ? (window.requestIdleCallback?.bind(window) as
            | ((callback: IdleRequestCallback, options?: IdleRequestOptions) => number)
            | undefined)
        : undefined;
    if (requestIdle) {
      requestIdle(
        () => {
          void requestProjectSymbolHydration();
        },
        { timeout: PROJECT_SYMBOL_HYDRATION_IDLE_TIMEOUT_MS },
      );
      return;
    }
    window.setTimeout(() => {
      void requestProjectSymbolHydration();
    }, PROJECT_SYMBOL_HYDRATION_DELAY_FALLBACK_MS);
  }

  return {
    requestProjectSymbolHydration,
    scheduleProjectSymbolHydration,
  };
}
