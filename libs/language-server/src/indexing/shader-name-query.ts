import { realpath } from "node:fs/promises";
import type { FileLocation } from "@clerin/shader-engine/language-service/language-service";
import { isShaderFile } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import type { UnityProject } from "../protocol";
import { diskProjectHost, isProjectIndexFile, normalizedSource, ProjectFiles } from "../project/project-files";
import { pathKey } from "../project/path-key";
import type { ProjectIndex } from "./project-index";
import { canResolveIndirectPass, commandNameAt, findSiteAt, nameAt, nameDefinitions, nameKey, type NameSite } from "./shader-links";

/** `unity`: names of shaders that no source file declares, which only the running editor tells. */
export type ShaderNameQuery =
  | { kind: "shaderName"; fileId: string; action: "diagnostics"; unity: readonly string[] }
  | { kind: "shaderName"; fileId: string; line: number; col: number; action: "definition" | "references" | "prepare" }
  | { kind: "shaderName"; fileId: string; line: number; col: number; action: "complete"; text: string; unity: readonly string[] }
  | { kind: "shaderName"; fileId: string; line: number; col: number; action: "rename"; newName: string; open: ReadonlyMap<string, string> };

export type NameDiagnostic = { at: FileLocation; code: "SL_USEPASS_NOT_FOUND" | "SL_FALLBACK_NOT_FOUND" | "CS_SHADER_NOT_FOUND"; value: string };
export type NameEditFile = { fileId: string; text: string; edits: { at: FileLocation; newText: string }[] };
export type ShaderNameResult = {
  kind: "shaderName";
  site?: NameSite;
  locations?: NameSite[];
  diagnostics?: NameDiagnostic[];
  names?: string[];
  edits?: NameEditFile[];
  renameable?: boolean;
};

export function hasCompletePackages(project: UnityProject): boolean {
  return !(project.packages ?? []).some((entry) => entry.path === null && entry.source !== "builtin");
}

function diagnostics(index: ProjectIndex, project: UnityProject, { fileId, unity }: Extract<ShaderNameQuery, { action: "diagnostics" }>): NameDiagnostic[] {
  const result: NameDiagnostic[] = [];
  const known = new Set(unity);
  if (!index.names.complete || !hasCompletePackages(project)) return result;
  for (const at of index.names.sites.get(fileId) ?? []) {
    // The passes of such a shader are not known.
    if (known.has(at.shader) && at.kind !== "badUsePass") continue;
    const shaders = index.names.declarations.get(nameKey({ shader: at.shader }));
    if (at.kind === "badUsePass") {
      result.push({ at, code: "SL_USEPASS_NOT_FOUND", value: at.shader });
    } else if (at.kind === "usePass" && at.pass !== undefined) {
      if (shaders?.length === 1 && (nameDefinitions(index.names, at).length || canResolveIndirectPass(index.names, at.shader, at.pass))) continue;
      if (shaders && shaders.length > 1) continue;
      result.push({ at, code: "SL_USEPASS_NOT_FOUND", value: at.shader + "/" + at.pass });
    } else if (at.shader && !shaders && (at.kind === "fallback" || at.kind === "find")) {
      result.push({ at, code: at.kind === "fallback" ? "SL_FALLBACK_NOT_FOUND" : "CS_SHADER_NOT_FOUND", value: at.shader });
    }
  }
  return result;
}

function renameSites(index: ProjectIndex, project: UnityProject, site: NameSite, newName?: string): NameSite[] | null {
  const { names } = index;
  if (!names.complete || !hasCompletePackages(project) || !site.shader || site.kind === "badUsePass") return null;
  const declarations = names.declarations.get(nameKey(site));
  const shaders = names.declarations.get(nameKey({ shader: site.shader }));
  if (declarations?.length !== 1 || shaders?.length !== 1) return null;
  const target = declarations[0];
  const old = target.pass ?? target.shader;
  if (site.pass === undefined && (names.renameBlockedShaders.has(old) ||
    (newName !== undefined && names.renameBlockedShaders.has(newName)))) return null;
  if (newName !== undefined) {
    if (!newName || newName === old || newName.trim() !== newName || /["\\\x00-\x1f\x7f]/.test(newName)) return null;
    if (site.pass !== undefined && (newName.includes("/") || names.shaders.get(target.fileId)?.generatedPasses)) return null;
    const next = nameKey(site.pass === undefined ? { shader: newName } : { shader: site.shader, pass: newName });
    if (next !== nameKey(target) && (names.declarations.has(next) || names.references.has(next))) return null;
  }
  if (site.pass !== undefined) {
    const possible = new Set([old.toUpperCase(), newName?.toUpperCase()]);
    for (const rows of names.references.values()) {
      for (const ref of rows) {
        if (ref.kind === "usePass" && ref.pass !== undefined && ref.shader !== site.shader && possible.has(ref.pass.toUpperCase()) &&
          canResolveIndirectPass(names, ref.shader, ref.pass, site.shader)) return null;
      }
    }
    // An imported Pass with the same spelling may make local UsePass binding conditional.
    const row = names.shaders.get(target.fileId);
    if (row?.generatedPasses || row?.sites.some((ref) => ref.kind === "usePass" && possible.has(ref.pass?.toUpperCase()))) return null;
  }
  return [target, ...names.references.get(nameKey(site)) ?? []];
}

async function canWrite(files: ProjectFiles, platform: NodeJS.Platform, ids: Iterable<string>, current: () => boolean): Promise<boolean> {
  const seen = new Set<string>();
  for (const id of ids) {
    const path = files.pathOf(id);
    if (!current() || !path || !await files.writableSource(id)) return false;
    const canonical = await realpath(path).catch(() => null);
    if (!canonical) return false;
    const key = pathKey(canonical, platform);
    if (seen.has(key)) return false;
    seen.add(key);
  }
  return current();
}

async function verifyInputs(index: ProjectIndex, files: ProjectFiles, open: ReadonlyMap<string, string>,
  current: () => boolean,
): Promise<boolean> {
  const relevant = (id: string) => isProjectIndexFile(id) && /\.(?:shader|cs)$/i.test(id);
  const observed = new Map([...index.observations.inventory, ...index.observations.assets].filter(([id]) => relevant(id)));
  const ids = new Set([...await files.sourceFileIds(current, true, relevant), ...[...open.keys()].filter(relevant)]);
  if (ids.size !== observed.size || [...ids].some((id) => !observed.has(id))) return false;
  const host = diskProjectHost(files);
  for (const [id, text] of observed) {
    if (!current() || (open.get(id) ?? normalizedSource(await host.fetchSource(id))) !== text) return false;
  }
  return current();
}

export async function shaderNameQuery(index: ProjectIndex, project: UnityProject, platform: NodeJS.Platform,
  query: ShaderNameQuery, current: () => boolean,
): Promise<ShaderNameResult> {
  const { names, observations } = index;
  const result: ShaderNameResult = { kind: "shaderName" };
  if (query.action === "diagnostics") return { ...result, diagnostics: diagnostics(index, project, query) };
  if (query.action === "complete") {
    const command = isShaderFile(query.fileId) ? commandNameAt(query.fileId, query.text, query.line, query.col) : undefined;
    const site = command?.site ?? findSiteAt(names, query.fileId, query.text, query.line, query.col);
    if (!site) return result;
    const typed = (command?.typed ?? site.shader).toLowerCase();
    const declared = [...names.declarations.values()].flatMap(([first, ...others]) => {
      if (command?.pass) return first.kind === "pass" ? [`${first.shader}/${first.pass!.toUpperCase()}`] : [];
      return first.kind === "shader" && !others.length ? [first.shader] : [];
    });
    // Unity tells no passes: the name is still to be written after it.
    const told = query.unity.map((name) => command?.pass ? `${name}/` : name);
    const matches = [...new Set([...declared, ...told])].filter((name) => name.toLowerCase().includes(typed));
    return { ...result, site, names: matches.sort().slice(0, 100) };
  }
  const site = nameAt(names, query.fileId, query.line, query.col);
  if (!site) return result;
  result.site = site;
  const definitions = nameDefinitions(names, site);
  if (query.action === "definition") return { ...result, locations: definitions };
  if (query.action === "references") {
    const same = definitions.length === 1 && names.declarations.get(nameKey(site))?.length === 1 &&
      names.declarations.get(nameKey({ shader: site.shader }))?.length === 1;
    return { ...result, locations: same ? [...definitions, ...names.references.get(nameKey(site)) ?? []] : [] };
  }
  const candidates = renameSites(index, project, site, query.action === "rename" ? query.newName : undefined);
  if (!candidates) return result;
  const files = new ProjectFiles(project, platform);
  if (!await canWrite(files, platform, new Set(candidates.map(({ fileId }) => fileId)), current)) return result;
  if (query.action === "prepare") return { ...result, renameable: true, locations: candidates };
  if (query.action !== "rename" || !await verifyInputs(index, files, query.open, current)) return result;
  const edits = new Map<string, NameEditFile>();
  for (const at of candidates) {
    const text = observations.inventory.get(at.fileId) ?? observations.assets.get(at.fileId);
    if (text == null) return result;
    const file = edits.get(at.fileId) ?? { fileId: at.fileId, text, edits: [] };
    file.edits.push({ at, newText: at.kind === "usePass" ? query.newName.toUpperCase() : query.newName });
    edits.set(at.fileId, file);
  }
  return { ...result, edits: [...edits.values()] };
}
