import { setImmediate } from "node:timers/promises";
import type { ReferenceTarget } from "@clerin/shader-engine/language-service/language-service";
import type { FileLocation } from "@clerin/shader-engine/language-service/locations";
import { renameLocationKey } from "@clerin/shader-engine/language-service/rename";
import { graphFunctionProblems, graphsUsing, type GraphFunctionProblem } from "./graph-links";
import { isShaderFile } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import { rankHosts, type HostPass } from "@clerin/shader-engine/unit/host-bridge";
import { isWholeFileProgram } from "@clerin/shader-engine/unit/file-kind";
import { WorkspaceAnalyzer } from "@clerin/shader-engine/unit/workspace-analyzer";
import { diskProjectHost, ProjectFiles } from "../project/project-files";
import type { ProjectMaterialParams, ProjectMaterialResult, ProjectShaderMaterials, ProjectShaderMaterialsParams, UnityProject } from "../protocol";
import { unitKey, type IndexedHost, type ProjectIndex } from "./project-index";
import { autoInclude, includeSetOf, type AutoIncludeQuery, type IncludeSet, type IncludeSuggestion } from "./auto-include";
import { MAX_SEARCH_ANALYSES, ReferenceScope, UnitProfiles } from "./reference-profiles";
import { projectRename, type ProjectRename, type ProjectRenameQuery } from "./project-rename";
import { propertyShaders } from "./project-properties";
import { materialChain, shaderMaterials } from "./project-materials";
import { checkVariants, type VariantQuery, type VariantResult } from "./variant-check";
import { keywordRename, type KeywordRename, type KeywordRenameQuery } from "./keyword-rename";
import { nameUsesQuery, type NameUsesQuery, type NameUsesResult } from "./name-uses";
import { csharpNameQuery, type CSharpNameQuery, type CSharpNameResult } from "./csharp-name-query";
import { shaderNameQuery, type ShaderNameQuery, type ShaderNameResult } from "./shader-name-query";
import { symbolHelp, type SymbolHelp, type SymbolHelpQuery } from "./symbol-help";
import { symbolQuery, type SymbolQuery, type SymbolQueryResult } from "./symbol-search";

export type IndexQuery =
  | AutoIncludeQuery
  | { kind: "includeSet"; name: string }
  | ProjectRenameQuery
  | ShaderNameQuery
  | CSharpNameQuery
  | NameUsesQuery
  | KeywordRenameQuery
  | VariantQuery
  | SymbolQuery
  | SymbolHelpQuery
  | ({ kind: "material" } & Pick<ProjectMaterialParams, "guid" | "fileId">)
  | ({ kind: "shaderMaterials" } & Pick<ProjectShaderMaterialsParams, "shader">)
  | { kind: "symbols"; name: string }
  | { kind: "includes" }
  | { kind: "hosts"; fileId: string }
  | { kind: "graphFunctions"; fileId: string }
  | { kind: "references"; target: ReferenceTarget; includeDeclaration: boolean };

type IndexedSymbol = FileLocation & { name: string; kind: string };
/** The includes a file writes, whatever their conditions: the line (1-based), the path and the file it finds. */
export type IndexedIncludes = { fileId: string; includes: [line: number, literal: string, target: string | null][] };
/**
 * `possible`: other shaders with an include, in any branch, that leads to the header.
 * `graphs`: the Shader Graphs whose nodes call a function in it, or in a file that includes it.
 */
export type IndexedHosts = { candidates: IndexedHost[]; possible: string[]; graphs: string[] };

export type IndexQueryResult =
  | ShaderNameResult
  | CSharpNameResult
  | NameUsesResult
  | { kind: "keywordRename"; found: KeywordRename }
  | SymbolQueryResult
  | SymbolHelp
  | { kind: "material"; material: ProjectMaterialResult }
  | { kind: "shaderMaterials"; found: ProjectShaderMaterials }
  | { kind: "variants"; report: VariantResult | null }
  | { kind: "autoInclude"; suggestions: IncludeSuggestion[] }
  | { kind: "includeSet"; set: IncludeSet | null }
  | ({ kind: "rename" } & ProjectRename)
  | { kind: "symbols"; symbols: IndexedSymbol[]; incomplete: boolean }
  | { kind: "includes"; files: IndexedIncludes[] }
  | ({ kind: "hosts" } & IndexedHosts)
  | { kind: "graphFunctions"; problems: GraphFunctionProblem[] }
  | { kind: "references"; locations: FileLocation[]; checkedUnits: number; totalUnits: number; incomplete: boolean };

function indexedHosts(index: ProjectIndex, fileId: string, current: () => boolean): IndexQueryResult {
  const units = index.includedBy.get(fileId);
  const hosts: HostPass[] = [];
  // The first kernel of each.
  const programs = new Map<string, IndexedHost>();
  if (units?.size) {
    for (const unit of index.units) {
      if (!current()) break;
      if (!units.has(unitKey(unit.fileId, unit.pass)) || !unit.files.has(fileId)) continue;
      if (isWholeFileProgram(unit.fileId) && !programs.has(unit.fileId)) programs.set(unit.fileId, { shader: unit.fileId, pass: unit.pass });
      if (!unit.pass || !isShaderFile(unit.fileId)) continue;
      hosts.push({ shaderFileId: unit.fileId, subShaderIndex: unit.pass.subShader, passIndex: unit.pass.pass,
        passName: unit.passName, fileCount: unit.files.size - 1 });
    }
  }
  // The passes first: only a .shader has a material and keywords to preview.
  const candidates: IndexedHost[] = [
    ...rankHosts(hosts).map((host) => ({ shader: host.shaderFileId, pass: { subShader: host.subShaderIndex, pass: host.passIndex } })),
    ...[...programs.values()].sort((a, b) => (a.shader < b.shader ? -1 : 1)),
  ];
  const found = new Set(candidates.map(({ shader }) => shader));
  const readers = reaching(index, fileId);
  const possible = [...readers].filter((id) => isShaderFile(id) && !found.has(id)).sort();
  return { kind: "hosts", candidates, possible, graphs: graphsUsing(index.graphs, readers) };
}

/** The files that lead to a file by the includes they write, whatever their conditions. */
function reaching(index: ProjectIndex, fileId: string): Set<string> {
  const users = new Map<string, string[]>();
  for (const [from, includes] of index.files) for (const { targetFileId } of includes) {
    if (!targetFileId) continue;
    const known = users.get(targetFileId);
    if (known) known.push(from);
    else users.set(targetFileId, [from]);
  }
  const reached = new Set([fileId]);
  for (const id of reached) for (const user of users.get(id) ?? []) reached.add(user);
  return reached;
}

function workspaceSymbols(index: ProjectIndex, name: string, current: () => boolean): IndexQueryResult {
  const symbols = new Map<string, IndexedSymbol>();
  const query = name.trim().toLowerCase();
  for (const unit of index.units) {
    if (!current()) break;
    for (const rows of unit.files.values()) {
      for (const row of rows) {
        const { fileId, line, col, kind, name } = row;
        if (name.toLowerCase().includes(query)) symbols.set(JSON.stringify([fileId, line, col, kind, name]), row);
      }
    }
  }
  return { kind: "symbols", symbols: [...symbols.values()], incomplete: index.unreadableFiles.length > 0 };
}

async function projectReferences(index: ProjectIndex, project: UnityProject, platform: NodeJS.Platform,
  { target, includeDeclaration }: Extract<IndexQuery, { kind: "references" }>, current: () => boolean,
): Promise<IndexQueryResult> {
  const files = new ProjectFiles(project, platform);
  const host = diskProjectHost(files);
  const { inventory, sources, declarations } = index.observations;
  const text = (id: string) => sources.has(id) ? sources.get(id) : inventory.get(id);
  const analyzer = new WorkspaceAnalyzer({
    editorVersion: project.editorVersion ?? undefined,
    exists: (id) => text(id) === undefined ? host.exists(id) : text(id) !== null,
    fetchSource: async (id) => text(id) === undefined ? host.fetchSource(id) : text(id) ?? null,
    declarations: () => declarations,
    yieldAnalysis: host.yieldAnalysis,
    maxRounds: Infinity,
  });
  const locations = new Map<string, FileLocation>();
  const unreadable = index.unreadableFiles.length > 0;
  const scope = new ReferenceScope(index, [target.name], (id) => !files.readOnly(id));
  // A declaration Unity generates has no file a unit could include.
  const generated = !index.files.has(target.fileId);
  const walks = scope.units.filter((unit) => unit.open || (unit.sites.size > 0 && (generated || unit.files.has(target.fileId))))
    .map((unit) => ({
      sites: unit.sites,
      // How many of its places to confirm are left. Pasted names have none to count.
      left: unit.open || scope.pastes(unit) ? Infinity : unit.sites.size,
      profiles: new UnitProfiles(analyzer, unit.unit, scope.conditions(unit)),
    }));
  const waiting = new Map<string, typeof walks>();
  for (const walk of walks) for (const site of walk.sites) {
    const users = waiting.get(site);
    if (users) users.push(walk);
    else waiting.set(site, [walk]);
  }
  const settle = (key: string) => {
    for (const walk of waiting.get(key) ?? []) walk.left--;
    waiting.delete(key);
  };
  for (let analyses = 0; analyses < MAX_SEARCH_ANALYSES && current(); analyses++) {
    // Every unit's own variant comes before a second one of any unit, and
    // the unit with the most unconfirmed places first: what it confirms can
    // leave nothing to look for in the others.
    let next: typeof walks[number] | undefined;
    for (const walk of walks) {
      if (!walk.left || walk.profiles.exhausted) continue;
      if (!next || walk.profiles.visited < next.profiles.visited ||
        (walk.profiles.visited === next.profiles.visited && walk.left > next.left)) next = walk;
    }
    if (!next) break;
    const run = await next.profiles.next(current);
    if (!run?.legal) continue;
    const { services } = run;
    const result = services.unit.result;
    // The name of another declaration refers to that one in every variant.
    for (const { name, declToken } of services.unit.bound.symbols.values()) {
      const token = name === target.name ? result.tokens[declToken] : undefined;
      if (token && !token.expansion) settle(renameLocationKey(token));
    }
    const wanted = new Set(services.confirmedReferences(target, includeDeclaration).map(renameLocationKey));
    for (const loc of services.confirmedReferences(target, true)) {
      const file = result.files.get(loc.fileId);
      if (!file || loc.fileId.startsWith("<unity>/")) continue;
      const key = renameLocationKey(loc);
      settle(key);
      if (!wanted.has(key)) continue;
      const at = file.positionOf(loc.start);
      const length = Math.min(loc.end - loc.start, file.lineText(at.line).length - at.col + 1);
      if (length > 0) locations.set(JSON.stringify([loc.fileId, at.line, at.col]), { fileId: loc.fileId, ...at, length });
    }
  }
  for (const { file, sites } of propertyShaders(index, target)) for (const { name, start, declaration } of sites) {
    const at = file.positionOf(start);
    if (includeDeclaration || !declaration) locations.set(JSON.stringify([file.fileId, at.line, at.col]), { fileId: file.fileId, ...at, length: name.length });
  }
  const checkedUnits = walks.filter(({ left, profiles }) => !left || (profiles.finished && profiles.complete)).length;
  return { kind: "references", locations: [...locations.values()], checkedUnits, totalUnits: walks.length,
    incomplete: unreadable || checkedUnits < walks.length };
}

export async function searchIndex(index: ProjectIndex, project: UnityProject, platform: NodeJS.Platform, query: IndexQuery,
  current: () => boolean, yieldCheck: () => Promise<void> = setImmediate,
): Promise<IndexQueryResult> {
  if (query.kind === "variants") return { kind: "variants", report: await checkVariants(index, project, platform, query, current, yieldCheck) };
  if (query.kind === "hosts") return indexedHosts(index, query.fileId, current);
  if (query.kind === "graphFunctions") return { kind: "graphFunctions", problems: graphFunctionProblems(index, query.fileId) };
  if (query.kind === "includes") return { kind: "includes", files: [...index.files].map(([fileId, includes]) =>
    ({ fileId, includes: includes.map(({ line, literal, targetFileId }) => [line, literal, targetFileId]) })) };
  if (query.kind === "symbols") return workspaceSymbols(index, query.name, current);
  if (query.kind === "symbolSearch" || query.kind === "symbol") return symbolQuery(index, project, query);
  if (query.kind === "symbolHelp") return symbolHelp(index, project, query);
  if (query.kind === "includeSet") return { kind: "includeSet", set: await includeSetOf(index, project, platform, query.name, current) };
  if (query.kind === "autoInclude") return { kind: "autoInclude", suggestions: await autoInclude(index, project, platform, query, current) };
  if (query.kind === "rename") return { kind: "rename", ...await projectRename(index, project, platform, query, current) };
  if (query.kind === "shaderName") return shaderNameQuery(index, project, platform, query, current);
  if (query.kind === "csharpNames") return csharpNameQuery(index, project, query);
  if (query.kind === "keywordRename") return { kind: "keywordRename", found: await keywordRename(index, new ProjectFiles(project, platform), query, current) };
  if (query.kind === "nameUses") return nameUsesQuery(index, new ProjectFiles(project, platform), query);
  if (query.kind === "material") return { kind: "material", material: materialChain(index.materials, query.guid, query.fileId) };
  if (query.kind === "shaderMaterials") return { kind: "shaderMaterials", found: shaderMaterials(index.materials, query.shader) };
  return projectReferences(index, project, platform, query, current);
}
