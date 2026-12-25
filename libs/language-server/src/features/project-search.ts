import type { Location, Position, SymbolInformation } from "vscode-languageserver/node";
import type { ProjectAnalyses } from "../project/project-analyses";
import type { SearchScope } from "../protocol";
import { symbolKind } from "./document-symbols";
import { nameReferences } from "./name-uses";
import { enginePosition, fileUri, lspLocations, lspRange } from "./positions";

function distinct(found: Location[]): Location[] {
  const locations = new Map(found.map((loc) => [JSON.stringify([loc.uri, loc.range.start]), loc]));
  return [...locations.values()].sort((a, b) => a.uri.localeCompare(b.uri) ||
    a.range.start.line - b.range.start.line || a.range.start.character - b.range.start.character);
}

export async function projectReferences(analyses: ProjectAnalyses, uri: string, position: Position, includeDeclaration: boolean,
  signal: AbortSignal, current: () => boolean,
): Promise<{ locations: Location[]; scope?: SearchScope }> {
  const context = await analyses.documentContext(uri, current);
  if (!context || !current()) return { locations: [] };
  const { fileId, files, profile, project, service } = context;
  const local = await service.referenceSearch(fileId, enginePosition(position), profile, includeDeclaration, current);
  if (!local || !current()) return { locations: [] };
  const index = analyses.indexScope(project.root);
  // Another variable can have the name of a property in its own scope.
  const outside = !index || (local.target?.kind === "hlsl" && !local.target.property) ? []
    : await nameReferences(analyses, { scope: index, fileId }, position, includeDeclaration, signal, current);
  if (!local.target) return { locations: distinct([...lspLocations(files, local.locations), ...outside]) };
  const indexed = index?.signal ? await analyses.searchIndex(index, { kind: "references", target: local.target, includeDeclaration }, signal) : null;
  if (indexed?.kind !== "references") return {
    locations: distinct([...lspLocations(files, local.locations), ...outside]),
    scope: { kind: "references", state: !index || index.status === "ready" ? "failed" : index.status, checked: 1, total: null },
  };
  return {
    locations: distinct([...lspLocations(files, [...local.locations, ...indexed.locations]), ...outside]),
    scope: { kind: "references", state: indexed.incomplete ? "partial" : "ready", checked: indexed.checkedUnits, total: indexed.totalUnits },
  };
}

export async function workspaceSymbols(analyses: ProjectAnalyses, name: string, signal: AbortSignal):
  Promise<{ symbols: SymbolInformation[]; scope: SearchScope }> {
  const projects = analyses.indexScopes();
  const found = await Promise.all(projects.map(async (project) => ({
    project, result: project.signal ? await analyses.searchIndex(project, { kind: "symbols", name }, signal) : null,
  })));
  const symbols = new Map<string, SymbolInformation>();
  const omitted = new Set<SearchScope["state"]>();
  let checked = 0;
  for (const { project, result } of found) {
    if (result?.kind !== "symbols") {
      omitted.add(project.status === "ready" ? "failed" : project.status);
      continue;
    }
    if (result.incomplete) omitted.add("partial");
    checked++;
    for (const symbol of result.symbols) {
      const uri = fileUri(project.files, symbol.fileId);
      if (!uri) continue;
      const range = lspRange(symbol);
      const kind = symbolKind(symbol.kind);
      symbols.set(JSON.stringify([uri, range.start, symbol.name, kind]), { name: symbol.name, kind, location: { uri, range } });
    }
  }
  const state = (["recovering", "indexing", "failed", "off", "partial"] as const).find((state) => omitted.has(state)) ?? "ready";
  return { symbols: [...symbols.values()], scope: { kind: "symbols", state, checked, total: projects.length } };
}
