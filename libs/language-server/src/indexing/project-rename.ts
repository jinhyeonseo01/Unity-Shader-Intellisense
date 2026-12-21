import { realpath } from "node:fs/promises";
import type { FileSpan } from "@clerin/shader-engine/language-service/language-service";
import {
  classifyRenameUnit, keepsRenameBindings, renameLocationKey, renameSpellings, validRenameName, type ProjectRenameTarget,
} from "@clerin/shader-engine/language-service/rename";
import type { Location } from "@clerin/shader-engine/preprocess/preprocessor";
import { SourceFile } from "@clerin/shader-engine/text/source-file";
import { WorkspaceAnalyzer } from "@clerin/shader-engine/unit/workspace-analyzer";
import { diskProjectHost, normalizedSource, ProjectFiles } from "../project/project-files";
import type { UnityProject } from "../protocol";
import type { ProjectIndex } from "./project-index";
import { referenceUnits, visitReferenceProfiles, type ReferenceProfile } from "./reference-profiles";

export type ProjectRenameQuery = {
  kind: "rename";
  target: ProjectRenameTarget;
  newName: string;
  openDocuments: ReadonlyMap<string, string>;
};

export type RenameFile = { fileId: string; text: string; locations: FileSpan[] };

export async function projectRename(index: ProjectIndex, project: UnityProject, platform: NodeJS.Platform,
  { target, newName, openDocuments }: ProjectRenameQuery, current: () => boolean,
): Promise<RenameFile[] | null> {
  if (!validRenameName(newName) || newName === target.name || index.unreadableFiles.length || !current()) return null;
  const files = new ProjectFiles(project, platform);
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
  const spellings = new Map<string, Location[]>();
  const inspect = (id: string, text: string) => {
    if (!spellings.has(id)) spellings.set(id, renameSpellings(new SourceFile(id, text), target.name));
  };
  for (const [id, text] of observed) {
    if (!current()) return null;
    if (text?.includes(target.name)) inspect(id, text);
  }
  // A shared call site can bind to another declaration in a unit that does
  // not include the target's definition. Search those consumers too.
  const roots = new Set([target.fileId]);
  for (const [id, sites] of spellings) if (sites.length) roots.add(id);
  const units = referenceUnits(index, roots);
  const profiles: ReferenceProfile[] = [];
  const changes = new Map<string, Location>();
  const other = new Set<string>();
  const unresolved = new Set<string>();
  const checked = await visitReferenceProfiles(project, analyzer, units, true, current, ({ services }, profile) => {
    const classified = classifyRenameUnit(services, target);
    if (!classified) return false;
    profiles.push(profile);
    for (const file of services.unit.result.files.values()) inspect(file.fileId, file.text);
    for (const location of classified.changes) changes.set(renameLocationKey(location), location);
    for (const location of classified.other) other.add(renameLocationKey(location));
    for (const location of classified.unresolved) unresolved.add(renameLocationKey(location));
  });
  if (!current() || checked !== units.length || !changes.has(renameLocationKey(target.declaration))) return null;
  if ([...changes.keys()].some((key) => other.has(key) || unresolved.has(key))) return null;
  for (const sites of spellings.values()) for (const site of sites) {
    const key = renameLocationKey(site);
    if (!changes.has(key) && !other.has(key)) return null;
  }

  const locations = new Map<string, Location[]>();
  for (const site of changes.values()) {
    const entries = locations.get(site.fileId) ?? [];
    entries.push(site);
    locations.set(site.fileId, entries);
  }
  const physical = new Set<string>();
  for (const [id, sites] of spellings) {
    if (!sites.length || !current()) continue;
    const address = files.pathOf(id);
    if (!address) return null;
    // Editing one logical alias would also alter consumers of the other.
    const canonical = await realpath(address);
    const key = platform === "win32" ? canonical.toLowerCase() : canonical;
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
