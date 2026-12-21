import type { FileLocation, ReferenceTarget } from "@clerin/shader-engine/language-service/language-service";
import { rankHosts, type HostPass } from "@clerin/shader-engine/unit/host-bridge";
import type { PassId } from "@clerin/shader-engine/unit/unity-pass-unit";
import { WorkspaceAnalyzer } from "@clerin/shader-engine/unit/workspace-analyzer";
import { diskProjectHost, ProjectFiles } from "../project/project-files";
import type { ProjectMaterialParams, ProjectMaterialResult, ProjectShaderMaterials, UnityProject } from "../protocol";
import { unitKey, type ProjectIndex } from "./project-index";
import { autoInclude, type AutoIncludeQuery, type IncludeSuggestion } from "./auto-include";
import { referenceUnits, visitReferenceProfiles } from "./reference-profiles";
import { projectRename, type ProjectRenameQuery, type RenameFile } from "./project-rename";
import { materialChain, shaderMaterials } from "./project-materials";
import { shaderNameQuery, type ShaderNameQuery, type ShaderNameResult } from "./shader-name-query";

export type IndexQuery =
  | AutoIncludeQuery
  | ProjectRenameQuery
  | ShaderNameQuery
  | ({ kind: "material" } & Pick<ProjectMaterialParams, "guid" | "fileId">)
  | { kind: "shaderMaterials"; shaderGuid: string }
  | { kind: "symbols"; name: string }
  | { kind: "hosts"; fileId: string }
  | { kind: "references"; target: ReferenceTarget; includeDeclaration: boolean };

type IndexedSymbol = FileLocation & { name: string; kind: string };
export type IndexedHost = { shader: string; pass: PassId };

export type IndexQueryResult =
  | ShaderNameResult
  | { kind: "material"; material: ProjectMaterialResult }
  | { kind: "shaderMaterials"; found: ProjectShaderMaterials }
  | { kind: "autoInclude"; suggestions: IncludeSuggestion[] }
  | { kind: "rename"; files: RenameFile[] | null }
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
  const unreadable = index.unreadableFiles.length > 0;
  const units = referenceUnits(index, [target.fileId]).sort((a, b) =>
    Number(b.files.has(target.fileId)) - Number(a.files.has(target.fileId)));
  const checkedUnits = await visitReferenceProfiles(project, analyzer, units, false, current, ({ services }) => {
    const result = services.unit.result;
    for (const loc of services.confirmedReferences(target, includeDeclaration)) {
      const file = result.files.get(loc.fileId);
      if (!file || loc.fileId.startsWith("<unity>/")) continue;
      const at = file.positionOf(loc.start);
      const length = Math.min(loc.end - loc.start, file.lineText(at.line).length - at.col + 1);
      if (length > 0) locations.set(JSON.stringify([loc.fileId, at.line, at.col]), { fileId: loc.fileId, ...at, length });
    }
  });
  return { kind: "references", locations: [...locations.values()], checkedUnits, totalUnits: units.length,
    incomplete: unreadable || checkedUnits < units.length };
}

export async function searchIndex(index: ProjectIndex, project: UnityProject, platform: NodeJS.Platform, query: IndexQuery,
  current: () => boolean,
): Promise<IndexQueryResult> {
  if (query.kind === "hosts") return indexedHosts(index, query.fileId, current);
  if (query.kind === "symbols") return workspaceSymbols(index, query.name, current);
  if (query.kind === "autoInclude") return { kind: "autoInclude", suggestions: await autoInclude(index, project, platform, query, current) };
  if (query.kind === "rename") return { kind: "rename", files: await projectRename(index, project, platform, query, current) };
  if (query.kind === "shaderName") return shaderNameQuery(index, project, platform, query, current);
  if (query.kind === "material") return { kind: "material", material: materialChain(index.materials, query.guid, query.fileId) };
  if (query.kind === "shaderMaterials") return { kind: "shaderMaterials", found: shaderMaterials(index.materials, query.shaderGuid) };
  return projectReferences(index, project, platform, query, current);
}
