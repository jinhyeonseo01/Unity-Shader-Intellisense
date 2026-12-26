// The symbol explorer's questions: a search over a project's index, and what
// one name is in all its files and in the pass the editor shows.
import type { FileLocation } from "@clerin/shader-engine/language-service/locations";
import type { IndexedDefinition } from "../indexing/symbol-search";
import type { ProjectAnalyses } from "../project/project-analyses";
import type { ProjectFiles } from "../project/project-files";
import type { DocumentPlace, IncludeProgram, SymbolDefinition, SymbolDetail, SymbolParams, SymbolSearch, SymbolSearchParams } from "../protocol";
import { fileUri } from "./positions";

const definition = (files: ProjectFiles, { fileId, line, col, length, kind, title, about, comment, code }: IndexedDefinition): SymbolDefinition =>
  ({ kind, file: fileId, uri: fileUri(files, fileId), line: line - 1, character: col - 1, length, title, about, comment, code });

export async function symbolSearch(analyses: ProjectAnalyses, { projectRoot, ...search }: SymbolSearchParams, signal: AbortSignal): Promise<SymbolSearch | null> {
  const scope = analyses.indexScope(projectRoot, true);
  if (!scope) return null;
  const found = await analyses.searchIndex(scope, { kind: "symbolSearch", search }, signal);
  if (found?.kind !== "symbolSearch") return { state: scope.status === "ready" ? "failed" : scope.status, total: 0, unfiltered: 0, places: [], kinds: [], symbols: [] };
  const { incomplete, total, unfiltered, places, kinds, symbols } = found;
  return { state: scope.status === "ready" && incomplete ? "partial" : scope.status, total, unfiltered, places, kinds,
    symbols: symbols.map((symbol) => ({ ...symbol, definitions: symbol.definitions.map((each) => definition(scope.files, each)) })) };
}

export async function symbolDetail(analyses: ProjectAnalyses, { projectRoot, name, place }: SymbolParams, signal: AbortSignal, current: () => boolean): Promise<SymbolDetail | null> {
  const scope = analyses.indexScope(projectRoot, true);
  if (!scope) return null;
  const [found, shown] = await Promise.all([
    analyses.searchIndex(scope, { kind: "symbol", name }, signal),
    place ? inPass(analyses, projectRoot, name, place, current) : null,
  ]);
  const { incomplete, definitions } = found?.kind === "symbol" ? found : { incomplete: true, definitions: [] };
  const key = ({ fileId, line, col }: FileLocation) => `${fileId}|${line}|${col}`;
  const declared = new Set(shown?.declared.map(key));
  return {
    state: scope.status !== "ready" ? scope.status : found?.kind !== "symbol" ? "failed" : incomplete ? "partial" : "ready", program: shown?.program ?? null,
    definitions: definitions.map((each) => ({ ...definition(scope.files, each), inPass: declared.has(key(each)) })),
  };
}

/** Where the pass a place is shown in declares the name. */
async function inPass(analyses: ProjectAnalyses, projectRoot: string, name: string, { uri, line }: DocumentPlace, current: () => boolean): Promise<{ program: IncludeProgram; declared: FileLocation[] } | null> {
  const context = await analyses.documentContext(uri, current);
  if (!context || !current() || context.project.root !== projectRoot) return null;
  const { service, hosts, fileId, profile } = context;
  const host = await hosts.passShown(fileId, line, profile);
  // A header that no pass is known for is in none.
  if (!host || !current()) return null;
  const pass = host.pass && (await hosts.shaderPasses(host.shader)).find((choice) => choice.subShader === host.pass!.subShader && choice.pass === host.pass!.pass);
  const declared = await service.declarationsOf(fileId, line + 1, name, profile, current);
  return current() ? { program: { shader: host.shader, pass: pass ?? null }, declared } : null;
}
