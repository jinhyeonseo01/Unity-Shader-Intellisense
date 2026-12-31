import { DiagnosticSeverity, type Diagnostic } from "vscode-languageserver/node";
import { messageText } from "../messages";
import type { DocumentContext, ProjectAnalyses } from "../project/project-analyses";
import { isShaderHeader } from "../protocol";
import { SOURCE } from "./diagnostic-codes";
import { lspRange } from "./positions";

/** The Custom Function nodes of Shader Graphs that call a function the header does not have as they expect it. */
export async function graphFunctionDiagnostics(analyses: ProjectAnalyses, { project, files, fileId }: DocumentContext, current: () => boolean): Promise<Diagnostic[]> {
  const scope = analyses.indexScope(project.root);
  if (!scope?.signal || !isShaderHeader(fileId) || files.readOnly(fileId)) return [];
  const answer = await analyses.searchIndex(scope, { kind: "graphFunctions", fileId }, scope.signal);
  if (!current() || scope.signal.aborted || answer?.kind !== "graphFunctions") return [];
  return answer.problems.map(({ at, code, message }) =>
    ({ range: lspRange(at), severity: DiagnosticSeverity.Warning, source: SOURCE, code, message: messageText(message) }));
}
