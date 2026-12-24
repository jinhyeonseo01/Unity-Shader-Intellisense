import type { RuntimeState } from "./runtime-state-types";
import type { LoadFilePayloadFn, TextFn } from "./controller-types";

export type HighlightAnalysisBusyUiOptions = {
  statusText?: string;
};

export type HighlightPreprocessAnalysisDeps = {
  text: TextFn;
  setStatus: (state: RuntimeState, text: string) => void;
  flushPendingDocumentUpdate: (state: RuntimeState, fileId: string) => Promise<void>;
  loadFilePayload: LoadFilePayloadFn;
  refreshSemanticTokensForActiveModel: (state: RuntimeState) => void;
  registerShaderLanguages: (
    monaco: RuntimeState["monaco"],
    catalog: RuntimeState["catalog"],
    options: { dimInactiveSemanticTokens: boolean },
  ) => void;
  syncUi: () => void;
};
