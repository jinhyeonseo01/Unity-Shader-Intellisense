import { realpath } from "node:fs/promises";
import type { FileSpan } from "@clerin/shader-engine/language-service/language-service";
import {
  classifyRenameUnit, dependsOnShaderStage, keepsRenameBindings, renameLocationKey, renameSpellings, validRenameName, type ProjectRenameTarget,
} from "@clerin/shader-engine/language-service/rename";
import type { Location } from "@clerin/shader-engine/preprocess/preprocessor";
import { propertyKeywords } from "@clerin/shader-engine/shaderlab/property-keywords";
import { message, type Message } from "@clerin/shader-engine/text/message";
import { SourceFile } from "@clerin/shader-engine/text/source-file";
import { WorkspaceAnalyzer } from "@clerin/shader-engine/unit/workspace-analyzer";
import { diskProjectHost, normalizedSource, ProjectFiles } from "../project/project-files";
import type { UnityProject } from "../protocol";
import { pathKey } from "../project/path-key";
import type { ProjectIndex, ProjectIndexUnit } from "./project-index";
import { outsidePropertyUse, propertyShaders, type PropertyShader } from "./project-properties";
import { MAX_SEARCH_ANALYSES, ReferenceScope, UnitProfiles } from "./reference-profiles";

export type ProjectRenameQuery = {
  kind: "rename";
  target: ProjectRenameTarget;
  newName: string;
  openDocuments: ReadonlyMap<string, string>;
};

export type RenameFile = { fileId: string; text: string; locations: FileSpan[] };
/** `files` is null where the edit is not known to be whole; `heldBy` then says what stands against it, where that is one thing. */
export type ProjectRename = { files: RenameFile[] | null; heldBy?: Message };

export async function projectRename(index: ProjectIndex, project: UnityProject, platform: NodeJS.Platform,
  query: ProjectRenameQuery, current: () => boolean,
): Promise<ProjectRename> {
  const { target, newName } = query;
  if (!validRenameName(newName) || newName === target.name || index.unreadableFiles.length || !current()) return { files: null };
  const files = new ProjectFiles(project, platform);
  const shaders = propertyShaders(index, target);
  if (target.property) {
    const taken = shaders.find(({ doc }) => doc.properties.some(({ name }) => name === newName));
    if (taken) return { files: null, heldBy: message("rename.propertyTaken", { name: newName, file: taken.file.fileId }) };
    // `[Toggle] _Rim` turns on `_RIM_ON`: the keyword's name comes from the property's.
    const drawer = shaders.flatMap(({ sites }) => sites.flatMap(({ declaration }) => declaration ?? []))
      .find((property) => propertyKeywords(property)?.keywords.join() !== propertyKeywords({ ...property, name: newName })?.keywords.join());
    if (drawer) return { files: null, heldBy: message("rename.propertyKeyword", { name: target.name, keywords: propertyKeywords(drawer)!.keywords.join(", ") }) };
    const user = await outsidePropertyUse(index, files, target.name, shaders, current);
    if (user !== null) return { files: null, heldBy: user ? message("rename.usedOutside", { name: target.name, file: user }) : message("rename.notSearched", { name: target.name }) };
  }
  return { files: await renamedFiles(index, project, files, platform, query, shaders, current) };
}

async function renamedFiles(index: ProjectIndex, project: UnityProject, files: ProjectFiles, platform: NodeJS.Platform,
  { target, newName, openDocuments }: ProjectRenameQuery, shaders: readonly PropertyShader[], current: () => boolean,
): Promise<RenameFile[] | null> {
  const host = diskProjectHost(files);
  const { inventory, sources, candidates } = index.observations;
  const observed = new Map([...inventory, ...sources]);
  for (const [id, text] of openDocuments) if (normalizedSource(text) !== observed.get(id)) return null;
  const presence = new Map(candidates);
  const read = async (id: string) => {
    if (observed.has(id)) return observed.get(id) ?? null;
    const value = normalizedSource(await host.fetchSource(id));
    observed.set(id, value);
    return value;
  };
  const exists = (id: string) => {
    if (observed.has(id)) return observed.get(id) !== null;
    if (!presence.has(id)) presence.set(id, host.exists(id));
    return presence.get(id) === true;
  };
  const analyzerFor = (overlay: ReadonlyMap<string, string>) => new WorkspaceAnalyzer({
    editorVersion: project.editorVersion ?? undefined,
    declarations: () => index.observations.declarations,
    exists,
    fetchSource: async (id) => overlay.get(id) ?? read(id),
    yieldAnalysis: host.yieldAnalysis,
    maxRounds: Infinity,
  });
  const analyzer = analyzerFor(new Map());
  const scope = new ReferenceScope(index, target.name, (id) => !files.readOnly(id));
  const { spellings } = scope;
  // Only units that can read the declaration can bind to it. A line they
  // share with other units can bind to another declaration there, so those
  // units are checked too.
  const owners = scope.units.filter((unit) => unit.open || unit.files.has(target.fileId));
  const reached = new Set(owners.flatMap((unit) => [...unit.files]));
  const shared = new Set([...spellings.keys()].filter((id) => reached.has(id)));
  const units = scope.units.filter((unit) => unit.open || unit.files.has(target.fileId) || [...unit.files].some((id) => shared.has(id)));
  const profiles: { unit: ProjectIndexUnit; keywords: string[] }[] = [];
  const changes = new Map<string, Location>();
  const other = new Set<string>();
  const unresolved = new Set<string>();
  let analyses = 0;
  for (const candidate of units) {
    const conditions = scope.conditions(candidate);
    // Left-out keywords cannot reveal another use. They can still change a
    // type, which matters once the name has more than one declaration.
    const newNames = conditions ? [...candidate.files].some((id) => observed.get(id)?.includes(newName) &&
      renameSpellings(new SourceFile(id, observed.get(id)!), newName).length) : false;
    let partial = conditions !== null;
    if (newNames || (conditions && [...conditions].some((name) => name.startsWith("SHADER_STAGE_")))) return null;
    const walk = new UnitProfiles(analyzer, candidate.unit, conditions);
    let last: Awaited<ReturnType<UnitProfiles["next"]>> = null;
    for (;;) {
      while (!walk.exhausted && analyses < MAX_SEARCH_ANALYSES) {
        analyses++;
        const run = last = await walk.next(current);
        if (!run?.legal || run.missing || !walk.enumerable || (!partial && dependsOnShaderStage(run.services))) return null;
        const classified = classifyRenameUnit(run.services, target);
        if (!classified) return null;
        profiles.push({ unit: candidate.unit, keywords: run.keywords });
        for (const file of run.services.unit.result.files.values()) {
          scope.inspect(file, target.name);
          if (owners.includes(candidate)) reached.add(file.fileId);
        }
        for (const location of classified.changes) changes.set(renameLocationKey(location), location);
        for (const location of classified.other) other.add(renameLocationKey(location));
        for (const location of classified.unresolved) unresolved.add(renameLocationKey(location));
      }
      if (!walk.finished) return null;
      if (!partial || ![...candidate.sites].some((site) => other.has(site) || unresolved.has(site))) break;
      partial = false;
      walk.includeAll();
      if (!walk.enumerable || (last && dependsOnShaderStage(last.services))) return null;
    }
  }
  if (!current() || !changes.has(renameLocationKey(target.declaration))) return null;
  if ([...changes.keys()].some((key) => other.has(key) || unresolved.has(key))) return null;
  for (const [id, sites] of spellings) for (const site of reached.has(id) ? sites : []) {
    const key = renameLocationKey(site);
    if (!changes.has(key) && !other.has(key)) return null;
  }

  const locations = new Map<string, Location[]>();
  const inShaderLab = shaders.flatMap(({ file, sites }) => sites.map(({ start, end }) => ({ fileId: file.fileId, start, end })));
  for (const site of [...changes.values(), ...inShaderLab]) {
    const entries = locations.get(site.fileId) ?? [];
    entries.push(site);
    locations.set(site.fileId, entries);
  }
  const physical = new Set<string>();
  for (const id of new Set([...spellings.keys(), ...locations.keys()])) {
    if (!current()) return null;
    const address = files.pathOf(id);
    if (!address) return null;
    // Editing one logical alias would also alter consumers of the other.
    const key = pathKey(await realpath(address), platform);
    if (physical.has(key)) return null;
    physical.add(key);
  }
  const edits: RenameFile[] = [];
  const overlay = new Map<string, string>();
  for (const [id, spans] of locations) {
    if (!current() || !await files.writableSource(id)) return null;
    const text = observed.get(id);
    if (text === undefined || text === null) return null;
    const file = new SourceFile(id, text);
    const positions: FileSpan[] = [];
    let edited = text;
    for (const { start, end } of spans.sort((a, b) => b.start - a.start)) {
      if (text.slice(start, end) !== target.name) return null;
      const at = file.positionOf(start);
      const last = file.positionOf(end);
      positions.push({ fileId: id, ...at, endLine: last.line, endCol: last.col });
      edited = edited.slice(0, start) + newName + edited.slice(end);
    }
    overlay.set(id, edited);
    edits.push({ fileId: id, text, locations: positions.reverse() });
  }

  const trial = analyzerFor(overlay);
  const editKeys = new Set(changes.keys());
  for (const { unit, keywords } of profiles) {
    if (!current()) return null;
    const options = { keywords, pass: unit.pass ?? undefined, cancelled: () => !current() };
    const baseline = (await analyzer.analyze(unit.fileId, 1, options))?.services;
    if (!baseline || !current()) return null;
    const result = baseline.unit.result;
    if (![...overlay.keys()].some((id) => result.files.has(id))) continue;
    if (result.finalMacros.has(newName) || [...result.files.values()].some((file) => renameSpellings(file, newName).length)) return null;
    const renamed = (await trial.analyze(unit.fileId, 1, options))?.services;
    if (!renamed || !keepsRenameBindings(baseline, renamed, editKeys, newName)) return null;
  }

  // Watchers cancel the request as changes arrive. Recheck disk inputs as
  // well, including sources reached only in alternate profiles.
  const ids = new Set([...await files.sourceFileIds(current, true), ...openDocuments.keys()]);
  if (ids.size !== inventory.size || [...ids].some((id) => !inventory.has(id))) return null;
  for (const [id, text] of observed) {
    if (!current() || (!openDocuments.has(id) && normalizedSource(await host.fetchSource(id)) !== text)) return null;
  }
  for (const [id, present] of presence) {
    if ((openDocuments.has(id) || host.exists(id)) !== present) return null;
  }
  return current() ? edits : null;
}
