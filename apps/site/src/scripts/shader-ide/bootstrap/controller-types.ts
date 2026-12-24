// The functions that bootstrap.ts gives its controllers, and that they pass on.
import type { ViewerTextKey } from "../i18n-types";
import type { ViewerFilePayload } from "../types";
import type { RuntimeState, ViewerNavigationEntry } from "./runtime-state-types";

export type TextFn = (state: RuntimeState, key: ViewerTextKey, params?: Record<string, string | number>) => string;
export type OpenFileFn = (state: RuntimeState, fileId: string, focusLine?: number, focusCol?: number) => Promise<void>;
export type LoadFilePayloadFn = (state: RuntimeState, fileId: string) => Promise<ViewerFilePayload>;
export type NavigateToEntryFn = (
  state: RuntimeState,
  entry: ViewerNavigationEntry,
  options?: { trackHistory?: boolean; clearForward?: boolean },
) => Promise<void>;
