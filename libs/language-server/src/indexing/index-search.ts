import type { FileLocation, ReferenceTarget } from "@clerin/shader-engine/language-service/language-service";
import { parseKeywordGroups } from "@clerin/shader-engine/profile/build-profile";
import { rankHosts, type HostPass } from "@clerin/shader-engine/unit/host-bridge";
import { effectiveKeywords, readPragmaFacts, splitProfileKeywords, type PassId } from "@clerin/shader-engine/unit/unity-pass-unit";
import { WorkspaceAnalyzer } from "@clerin/shader-engine/unit/workspace-analyzer";
import { diskProjectHost, ProjectFiles } from "../project/project-files";
import { projectKeywords } from "../project/project-keywords";
import type { UnityProject } from "../protocol";
import { unitKey, type ProjectIndex, type ProjectIndexUnit } from "./project-index";
import { autoInclude, type AutoIncludeQuery, type IncludeSuggestion } from "./auto-include";

export type IndexQuery =
  | AutoIncludeQuery
  | { kind: "symbols"; name: string }
  | { kind: "hosts"; fileId: string }
  | { kind: "references"; target: ReferenceTarget; includeDeclaration: boolean };

type IndexedSymbol = FileLocation & { name: string; kind: string };
export type IndexedHost = { shader: string; pass: PassId };

export type IndexQueryResult =
  | { kind: "autoInclude"; suggestions: IncludeSuggestion[] }
  | { kind: "symbols"; symbols: IndexedSymbol[]; incomplete: boolean }
  | { kind: "hosts"; candidates: IndexedHost[] }
  | { kind: "references"; locations: FileLocation[]; checkedUnits: number; totalUnits: number; incomplete: boolean };

function indexedHosts(index: ProjectIndex, fileId: string, current: () => boolean): IndexQueryResult {
  const units = index.includedBy.get(fileId);
  const hosts: HostPass[] = [];
  if (units?.size) {
    for (const unit of index.units) {
      if (!current()) break;
      if (!unit.pass || !units.has(unitKey(unit.fileId, unit.pass)) || !unit.files.has(fileId)) continue;
      hosts.push({ shaderFileId: unit.fileId, subShaderIndex: unit.pass.subShader, passIndex: unit.pass.pass,
        passName: unit.passName, fileCount: unit.files.size - 1 });
    }
  }
  return { kind: "hosts", candidates: rankHosts(hosts).map((host) => ({
    shader: host.shaderFileId, pass: { subShader: host.subShaderIndex, pass: host.passIndex },
  })) };
}

function workspaceSymbols(index: ProjectIndex, name: string, current: () => boolean): IndexQueryResult {
  const symbols = new Map<string, IndexedSymbol>();
  const query = name.trim().toLowerCase();
  for (const unit of index.units) {
    if (!current()) break;
    for (const [fileId, file] of unit.files) {
      const add = ([, kind, name, line, col, length, , , container, spelling]: (typeof file.symbols)[number][2]) => {
        if (container !== null || !name.toLowerCase().includes(query)) return;
        const at = spelling ? { fileId: spelling[3] ?? fileId, line: spelling[0], col: spelling[1], length: spelling[2] }
          : { fileId, line, col, length };
        symbols.set(JSON.stringify([at.fileId, at.line, at.col, kind, name]), { ...at, kind, name });
      };
      for (const [, , row] of file.symbols) add(row);
      for (const { decl } of file.macroOccurrences) if (decl) add(decl[2]);
    }
  }
  return { kind: "symbols", symbols: [...symbols.values()], incomplete: index.unreadableFiles.length > 0 };
}

function candidates(index: ProjectIndex, target: ReferenceTarget): ProjectIndexUnit[] {
  const incoming = new Map<string, Set<string>>();
  const unknown = new Set(index.unmodeledIncludes);
  for (const [fileId, includes] of index.files) {
    for (const { targetFileId } of includes) {
      if (targetFileId === null || !index.files.has(targetFileId)) {
        unknown.add(fileId);
        continue;
      }
      const users = incoming.get(targetFileId) ?? new Set<string>();
      users.add(fileId);
      incoming.set(targetFileId, users);
    }
  }
  const reachable = new Set([target.fileId]);
  for (const id of reachable) for (const user of incoming.get(id) ?? []) reachable.add(user);
  for (const id of unknown) for (const user of incoming.get(id) ?? []) unknown.add(user);
  const couldReach = (unit: ProjectIndexUnit) => {
    // CG and unified ray tracing programs can receive generated includes.
    const source = index.observations.inventory.get(unit.fileId);
    if (/\.urtshader$/i.test(unit.fileId) || (unit.pass && source && /\bcgprogram\b/i.test(source))) return true;
    for (const id of unit.files.keys()) if (reachable.has(id) || unknown.has(id)) return true;
    return reachable.has(unit.fileId) || unknown.has(unit.fileId);
  };
  // An unknown edge may hide a macro include or a file absent from the base
  // snapshot. It is a candidate even if it contains none of the target's text.
  return index.units.filter(couldReach).sort((a, b) => Number(b.files.has(target.fileId)) - Number(a.files.has(target.fileId)));
}

// Bound extra work while reporting how many units were fully checked.
const MAX_SEARCH_ANALYSES = 512;
const MAX_UNIT_PROFILES = 64;

async function projectReferences(index: ProjectIndex, project: UnityProject, platform: NodeJS.Platform,
  { target, includeDeclaration }: Extract<IndexQuery, { kind: "references" }>, current: () => boolean,
): Promise<IndexQueryResult> {
  const host = diskProjectHost(new ProjectFiles(project, platform));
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
  let checkedUnits = 0;
  let analyses = 0;
  const unreadable = index.unreadableFiles.length > 0;
  const units = candidates(index, target);
  for (const unit of units) {
    if (!current() || analyses >= MAX_SEARCH_ANALYSES) break;
    const base = projectKeywords(project, unit.fileId);
    const profiles: string[][] = [];
    const seen = new Set<string>();
    const enqueue = (profile: string[]) => {
      const key = JSON.stringify([...profile].sort());
      if (seen.has(key)) return;
      seen.add(key);
      profiles.push(profile);
    };
    enqueue(base);
    let visited = 0;
    let fullyChecked = true;
    for (const keywords of profiles) {
      if (!current() || visited >= MAX_UNIT_PROFILES || analyses >= MAX_SEARCH_ANALYSES) break;
      visited++;
      analyses++;
      const run = await analyzer.analyze(unit.fileId, 1, { keywords, pass: unit.pass ?? undefined, cancelled: () => !current() });
      if (!run || !current()) {
        fullyChecked = false;
        continue;
      }
      const { services, passName } = run;
      const result = services.unit.result;
      const profile = splitProfileKeywords(keywords, passName);
      const groups = parseKeywordGroups(result.pragmas).filter(({ kind }) => kind !== "dynamic_branch");
      const exclusive = (chosen: ReadonlySet<string>) => groups.every(({ options }) =>
        options.filter((name) => chosen.has(name)).length <= 1);
      const unityProgram = unit.pass || /\.(?:raytrace|urtshader)$/i.test(unit.fileId);
      const effective = unityProgram ? effectiveKeywords(readPragmaFacts(result, undefined, profile.platform), profile.keywords) : new Set(profile.keywords);
      if (result.includes.some(({ targetFileId, skippedByGuard }) => !targetFileId || (!skippedByGuard && !result.files.has(targetFileId)))) fullyChecked = false;
      if (exclusive(effective)) {
        for (const loc of services.confirmedReferences(target, includeDeclaration)) {
          const file = result.files.get(loc.fileId);
          if (!file || loc.fileId.startsWith("<unity>/")) continue;
          const at = file.positionOf(loc.start);
          const length = Math.min(loc.end - loc.start, file.lineText(at.line).length - at.col + 1);
          if (length > 0) locations.set(JSON.stringify([loc.fileId, at.line, at.col]), { fileId: loc.fileId, ...at, length });
        }
      } else {
        fullyChecked = false;
      }
      const selected = new Set(profile.keywords);
      for (const { options } of groups) {
        const sameGroup = (keyword: string) => options.includes(keyword.split("@")[0]);
        const rest = keywords.filter((keyword) => !sameGroup(keyword));
        for (const option of options) {
          const chosen = new Set([...selected].filter((keyword) => !options.includes(keyword)));
          if (option !== "_") chosen.add(option);
          // Groups can share options. Never enable mutually exclusive options.
          if (!exclusive(chosen)) continue;
          enqueue(option === "_" ? rest : [...rest, option]);
        }
      }
    }
    if (fullyChecked && visited === profiles.length) checkedUnits++;
  }
  return { kind: "references", locations: [...locations.values()], checkedUnits, totalUnits: units.length,
    incomplete: unreadable || checkedUnits < units.length };
}

export async function searchIndex(index: ProjectIndex, project: UnityProject, platform: NodeJS.Platform, query: IndexQuery,
  current: () => boolean,
): Promise<IndexQueryResult> {
  if (query.kind === "hosts") return indexedHosts(index, query.fileId, current);
  if (query.kind === "symbols") return workspaceSymbols(index, query.name, current);
  if (query.kind === "autoInclude") return { kind: "autoInclude", suggestions: await autoInclude(index, project, platform, query, current) };
  return projectReferences(index, project, platform, query, current);
}
