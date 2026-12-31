// All that is said of one document in the view it was analyzed in: what the
// engine finds in it, with the headers that declare what it misses, and what
// only the project's index can tell. An editor and the command line show the
// same problems because both ask here.
import type { Diagnostic } from "vscode-languageserver/node";
import type { IncludeSuggestion } from "./indexing/auto-include";
import { csharpNameDiagnostics } from "./features/csharp-names";
import { NOT_DECLARED } from "./features/diagnostic-codes";
import { documentDiagnostics, type UnresolvedSeverity } from "./features/file-view";
import { graphFunctionDiagnostics } from "./features/graph-functions";
import { shaderNameDiagnostics } from "./features/shader-names";
import { isCSharpFile } from "./project/project-files";
import type { AnalyzedView, ProjectAnalyses } from "./project/project-analyses";

/** For how many names of a view a header is looked for: each has to be tried. */
const MAX_INCLUDE_NAMES = 6;

/** The names of a view that nothing declares, with headers that would. */
async function missingIncludes(analyses: ProjectAnalyses, { context, view }: AnalyzedView, current: () => boolean): Promise<IncludeSuggestion[]> {
  const names = (view?.diagnostics ?? []).filter(({ code }) => NOT_DECLARED.has(code)).slice(0, MAX_INCLUDE_NAMES);
  return names.length ? analyses.suggestIncludes(context, { positions: names.map(({ line, col }) => ({ line, col })), completion: false }, current) : [];
}

/** `found`: the document's view; null for one that is no shader source. Null: `current` told that the answer is of no use any more. */
export async function diagnosticsOf(analyses: ProjectAnalyses, uri: string, found: AnalyzedView | null, unresolved: UnresolvedSeverity,
  current: () => boolean,
): Promise<Diagnostic[] | null> {
  const diagnostics: Diagnostic[] = [];
  if (found) {
    const includes = unresolved === "off" ? [] : await missingIncludes(analyses, found, current);
    if (!current()) return null;
    diagnostics.push(...documentDiagnostics(found.context, found.view, unresolved, includes, found.incomplete));
    if (unresolved !== "off") diagnostics.push(...await graphFunctionDiagnostics(analyses, found.context, current));
  }
  const names = unresolved === "off" ? null : analyses.nameContext(uri);
  const script = isCSharpFile(uri);
  if (names && (!script || names.scope.csharp)) {
    diagnostics.push(...await shaderNameDiagnostics(analyses, names, current));
    if (script) diagnostics.push(...await csharpNameDiagnostics(analyses, names, current));
  }
  return current() ? diagnostics : null;
}
