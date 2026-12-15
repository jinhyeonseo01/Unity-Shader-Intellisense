import type { ViewerFilePayload } from "../types";
import type { RuntimeState } from "./runtime-state";
import type { HighlightTextFn } from "./highlight-preprocess-ui";

export type HighlightAnalysisBusyUiOptions = {
  statusText?: string;
};

export type HighlightPreprocessAnalysisDeps = {
  text: HighlightTextFn;
  setStatus: (state: RuntimeState, text: string) => void;
  flushPendingDocumentUpdate: (state: RuntimeState, fileId: string) => Promise<void>;
  loadFilePayload: (state: RuntimeState, fileId: string) => Promise<ViewerFilePayload>;
  refreshSemanticTokensForActiveModel: (state: RuntimeState) => void;
  registerShaderLanguages: (
    monaco: RuntimeState["monaco"],
    catalog: RuntimeState["catalog"],
    options: { dimInactiveSemanticTokens: boolean },
  ) => void;
  syncUi: () => void;
};
