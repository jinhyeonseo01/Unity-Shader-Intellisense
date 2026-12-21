// Semantic tokens: every name the analysis resolved, typed by what it names,
// in the engine's legend (`declaration`, `readonly`, ..., `inactive` for code
// the profile does not compile and `disabled` for macro names it leaves
// undefined).
import type { SemanticTokens, SemanticTokensLegend } from "vscode-languageserver/node";
import { SEMANTIC_LEGEND } from "@clerin/shader-engine/services/file-view";
import { encodeSemanticTokens } from "@clerin/shader-engine/services/semantic-tokens";
import type { DocumentContext } from "../project/project-analyses";

export const SEMANTIC_TOKENS_LEGEND: SemanticTokensLegend = {
  tokenTypes: [...SEMANTIC_LEGEND.tokenTypes],
  tokenModifiers: [...SEMANTIC_LEGEND.tokenModifiers],
};

export async function semanticTokens(context: DocumentContext, current?: () => boolean): Promise<SemanticTokens> {
  const view = await context.service.fileView(context.fileId, context.profile, current);
  return { data: view ? encodeSemanticTokens(view.tokens) : [] };
}
