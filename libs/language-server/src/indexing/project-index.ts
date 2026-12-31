import { collectStaticIncludes, hasUnmodeledIncludes, type StaticInclude } from "@clerin/shader-engine/index/static-includes";
import { collectUnitDeclarations, type UnitDeclaration } from "@clerin/shader-engine/index/unit-index";
import type { LanguageServiceHost } from "@clerin/shader-engine/language-service/language-service";
import { createIncludeResolver } from "@clerin/shader-engine/preprocess/include-resolver";
import type { PreprocessResult } from "@clerin/shader-engine/preprocess/preprocessor";
import { macroDeclarationTable, scanMacroDeclarations, scanMacroDeclarationsCooperatively, type MacroDeclarationTable } from "@clerin/shader-engine/profile/macro-declarations";
import { isShaderFile, parseShaderLab } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import type { SourceFile } from "@clerin/shader-engine/text/source-file";
import { wholeFilePasses } from "@clerin/shader-engine/unit/file-unit";
import type { PassId } from "@clerin/shader-engine/unit/unity-pass-unit";
import { WorkspaceAnalyzer } from "@clerin/shader-engine/unit/workspace-analyzer";
import { normalizedSource } from "../project/project-files";
import { isShaderHeader } from "../protocol";
import { indexGraphs, isGraphFile, type GraphLinks } from "./graph-links";
import { indexMaterials, type MaterialIndex } from "./project-materials";
import { indexShaderLinks, type ShaderLinks } from "./shader-links";

export type ProjectIndexUnit = {
  fileId: string;
  pass: PassId | null;
  passName: string | null;
  /** The profile tokens it was analyzed under. */
  keywords: string[];
  files: ReadonlyMap<string, readonly UnitDeclaration[]>;
  includes: PreprocessResult["includes"];
  dependencies: ReadonlySet<string>;
};

type ReverseUnits = ReadonlyMap<string, ReadonlySet<string>>;

type Observations = {
  inventory: ReadonlyMap<string, string | null>;
  /** The text of each; of a Shader Graph its `stamp`. */
  assets: ReadonlyMap<string, string | null>;
  sources: ReadonlyMap<string, string | null>;
  candidates: ReadonlyMap<string, boolean>;
  declarations: MacroDeclarationTable;
};

/** One project's rows. The logical file ids and symbol ids are local to this snapshot. */
export type ProjectIndex = {
  projectRoot: string;
  files: ReadonlyMap<string, readonly StaticInclude[]>;
  unmodeledIncludes: ReadonlySet<string>;
  units: readonly ProjectIndexUnit[];
  unreadableFiles: readonly string[];
  includedBy: ReverseUnits;
  triedBy: ReverseUnits;
  names: ShaderLinks;
  materials: MaterialIndex;
  graphs: GraphLinks;
  observations: Observations;
};

type IndexInput = {
  projectRoot: string;
  fileIds: readonly string[];
  assetIds?: readonly string[];
  openAssets?: ReadonlyMap<string, string>;
  openDocuments: ReadonlyMap<string, string>;
  host: Pick<LanguageServiceHost, "exists" | "fetchSource" | "yieldAnalysis">;
  /** Another string when the file is another one; null when there is none. Without it the graphs are left out. */
  stamp?: (fileId: string) => Promise<string | null>;
  editorVersion?: string;
  keywordsFor: (file: SourceFile) => string[];
  current: () => boolean;
  previous?: ProjectIndex | null;
  progress?: (done: number, total: number) => void;
};

/** `pass`: null for a program without passes. */
export type IndexedHost = { shader: string; pass: PassId | null };

export function unitKey(fileId: string, pass: PassId | null): string {
  return JSON.stringify([fileId, pass?.subShader ?? null, pass?.pass ?? null]);
}

function changedEntries<T>(before: ReadonlyMap<string, T>, after: ReadonlyMap<string, T>): string[] {
  return [...new Set([...before.keys(), ...after.keys()])].filter((key) => before.get(key) !== after.get(key));
}

function reverseUnits(units: readonly ProjectIndexUnit[], inputs: (unit: ProjectIndexUnit) => Iterable<string>): ReverseUnits {
  const reversed = new Map<string, Set<string>>();
  for (const unit of units) {
    const key = unitKey(unit.fileId, unit.pass);
    for (const id of inputs(unit)) {
      const users = reversed.get(id) ?? new Set<string>();
      users.add(key);
      reversed.set(id, users);
    }
  }
  return reversed;
}

/**
 * Most passes read a header the same way. They share its rows, which keeps
 * the index small in memory and in its file.
 */
class SharedRows {
  private readonly lists = new Map<string, (readonly UnitDeclaration[])[]>();

  share(files: ReadonlyMap<string, readonly UnitDeclaration[]>): ReadonlyMap<string, readonly UnitDeclaration[]> {
    const shared = new Map<string, readonly UnitDeclaration[]>();
    for (const [fileId, rows] of files) {
      const known = this.lists.get(fileId) ?? [];
      const same = known.find((list) => list === rows || (list.length === rows.length && list.every((row, i) => sameRow(row, rows[i]))));
      if (!same) this.lists.set(fileId, [...known, rows]);
      shared.set(fileId, same ?? rows);
    }
    return shared;
  }
}

function sameRow(a: UnitDeclaration, b: UnitDeclaration): boolean {
  return a.line === b.line && a.col === b.col && a.name === b.name && a.kind === b.kind && a.title === b.title &&
    a.length === b.length && a.fileId === b.fileId;
}

/** Bound outstanding reads and preserve logical path order regardless of disk latency. */
async function readInventory(ids: readonly string[], read: (id: string) => Promise<string | null>, current: () => boolean) {
  const inputs = new Map<string, string | null>();
  const batchSize = 16;
  for (let start = 0; start < ids.length; start += batchSize) {
    if (!current()) return null;
    const batch = ids.slice(start, start + batchSize);
    const texts = await Promise.all(batch.map(read));
    for (const [i, id] of batch.entries()) inputs.set(id, texts[i]);
  }
  return current() ? inputs : null;
}

/**
 * Build a snapshot, reusing whole unit contributions whose observed inputs
 * still agree. Returns `previous` itself when every input does.
 */
export async function buildProjectIndex(input: IndexInput): Promise<ProjectIndex | null> {
  const { host, current } = input;
  const previous = input.previous?.projectRoot === input.projectRoot ? input.previous : null;
  const texts = new Map<string, string | null>();
  const existence = new Map<string, boolean>();
  const exists = (fileId: string) => {
    const cached = existence.get(fileId);
    if (cached !== undefined) return cached;
    const found = input.openDocuments.has(fileId) || host.exists(fileId);
    existence.set(fileId, found);
    return found;
  };
  const readSource = async (fileId: string): Promise<string | null> => {
    if (texts.has(fileId)) return texts.get(fileId) ?? null;
    const text = normalizedSource(input.openDocuments.get(fileId) ?? await host.fetchSource(fileId));
    texts.set(fileId, text);
    existence.set(fileId, text !== null);
    return text;
  };

  const fileIds = [...new Set([...input.fileIds, ...input.openDocuments.keys()])].sort();
  const inventory = await readInventory(fileIds, readSource, current);
  if (!inventory) return null;
  const unreadableFiles = fileIds.filter((id) => inventory.get(id) === null);
  input.progress?.(0, inventory.size - unreadableFiles.length);
  const assetIds = [...new Set([...(input.assetIds ?? []), ...input.openAssets?.keys() ?? []])].sort();
  const assets = await readInventory(assetIds, async (id) => isGraphFile(id) ? await input.stamp?.(id) ?? null :
    normalizedSource(input.openAssets?.get(id) ?? await host.fetchSource(id)), current);
  if (!assets) return null;
  const materialInputs = new Map([...inventory].filter(([id]) => isShaderFile(id)).concat([...assets].filter(([id]) => /\.(?:mat|shadergraph|(?:mat|shader|shadergraph)\.meta)$/i.test(id))));
  const materials = indexMaterials(materialInputs);
  const edited = new Set<string>();
  const dirtyUnits = new Set<string>();
  const addUsers = (users: ReverseUnits, id: string) => {
    for (const key of users.get(id) ?? []) dirtyUnits.add(key);
  };
  if (previous) {
    for (const fileId of changedEntries(previous.observations.inventory, inventory)) edited.add(fileId);
    for (const [fileId, text] of previous.observations.sources) {
      if (!current()) return null;
      if (await readSource(fileId) !== text) edited.add(fileId);
    }
    for (const fileId of edited) addUsers(previous.includedBy, fileId);
    for (const [fileId, present] of previous.observations.candidates) {
      if (exists(fileId) !== present) addUsers(previous.triedBy, fileId);
    }
    if (current() && !edited.size && !dirtyUnits.size && !changedEntries(previous.observations.assets, assets).length) {
      const readable = inventory.size - unreadableFiles.length;
      input.progress?.(readable, readable);
      return previous;
    }
  }

  if (!current()) return null;
  const analyzer = new WorkspaceAnalyzer({
    exists, fetchSource: readSource,
    declarations: () => declarations,
    editorVersion: input.editorVersion,
    yieldAnalysis: host.yieldAnalysis,
    prefixBytes: 0,
    // The snapshot has a stable source cache. Finish loading include layers
    // independently of which other units this build analyzed or reused.
    maxRounds: Infinity,
  });
  for (const [fileId, text] of input.openDocuments) analyzer.setDocument(fileId, text);
  const sources = new Map<string, SourceFile>();
  for (const fileId of fileIds) {
    if (!current()) return null;
    const file = await analyzer.sourceFile(fileId);
    if (file) sources.set(fileId, file);
  }
  const names = indexShaderLinks(inventory, assets, previous ? { names: previous.names,
    inventory: previous.observations.inventory, assets: previous.observations.assets } : null, sources, current);
  if (!names) return null;
  const graphs = await indexGraphs(assets, (id) => host.fetchSource(id),
    previous && { links: previous.graphs, assets: previous.observations.assets }, current);
  if (!graphs) return null;
  // Where a macro is declared elsewhere is looked up when a name is asked for.
  // A unit's rows hold what the unit itself declares, so units stay as they are
  // when this table changes, as it does with each edit above a declaration.
  let declarations = previous && !edited.size ? previous.observations.declarations : null;
  if (!declarations) {
    const files = [...sources.values()];
    const sites = host.yieldAnalysis
      ? await scanMacroDeclarationsCooperatively(files, host.yieldAnalysis, () => !current())
      : scanMacroDeclarations(files);
    if (!sites) return null;
    declarations = macroDeclarationTable(sites);
  }

  const oldUnits = new Map(previous?.units.map((unit) => [unitKey(unit.fileId, unit.pass), unit]));
  const units: ProjectIndexUnit[] = [];
  const hostedHeaders = new Set<string>();
  const shared = new SharedRows();
  const remember = (unit: ProjectIndexUnit, program: boolean) => {
    units.push(unit);
    if (program) for (const id of unit.files.keys()) if (isShaderHeader(id)) hostedHeaders.add(id);
  };
  // The passes of a file share one list.
  const fileKeywords = new Map<string, string[]>();
  const keywordsOf = (file: SourceFile) => {
    let keywords = fileKeywords.get(file.fileId);
    if (!keywords) fileKeywords.set(file.fileId, keywords = input.keywordsFor(file));
    return keywords;
  };
  const analyze = async (file: SourceFile, pass: PassId | null, program: boolean) => {
    if (!current()) return;
    const key = unitKey(file.fileId, pass);
    const old = oldUnits.get(key);
    if (old && !edited.has(file.fileId) && !dirtyUnits.has(key)) {
      shared.share(old.files);
      remember(old, program);
      return;
    }
    const dependencies = new Set<string>();
    const keywords = keywordsOf(file);
    const result = await analyzer.analyze(file.fileId, 1, {
      pass: pass ?? undefined, keywords, dependencies, cancelled: () => !current(),
    });
    if (!result || !current()) return;
    const { services } = result;
    const read = services.unit.result;
    const files = shared.share(collectUnitDeclarations(services));
    remember({ fileId: file.fileId, pass, passName: result.passName, keywords, files, includes: read.includes, dependencies }, program);
  };

  // A header reached by a Unity program keeps its actual bindings there.
  // Headers with no such context still contribute their standalone rows.
  let done = 0;
  const advance = () => input.progress?.(++done, sources.size);
  for (const file of sources.values()) {
    if (!current()) return null;
    if (isShaderHeader(file.fileId)) continue;
    if (done % 16 === 0 && host.yieldAnalysis) await host.yieldAnalysis();
    if (!isShaderFile(file.fileId)) {
      for (const pass of wholeFilePasses(file)) await analyze(file, pass, true);
      advance();
      continue;
    }
    for (const sub of parseShaderLab(file).subShaders) {
      for (const pass of sub.passes) {
        if (!current()) return null;
        if (pass.program) await analyze(file, { subShader: sub.index, pass: pass.index }, true);
      }
    }
    advance();
  }
  for (const file of sources.values()) {
    if (!current()) return null;
    if (!isShaderHeader(file.fileId)) continue;
    if (!hostedHeaders.has(file.fileId)) await analyze(file, null, false);
    advance();
  }
  if (!current()) return null;

  const includedBy = reverseUnits(units, (unit) => [...unit.files.keys()].filter((id) => id !== unit.fileId));
  const triedBy = reverseUnits(units, (unit) => [...unit.dependencies].filter((id) => id !== unit.fileId && !unit.files.has(id)));
  const observedSources = new Map<string, string | null>();
  const candidates = new Map([...triedBy.keys()].map((id) => [id, exists(id)]));
  const resolveInclude = createIncludeResolver({ exists });
  const files = new Map<string, StaticInclude[]>();
  const unmodeledIncludes = new Set<string>();
  for (const [i, id] of [...new Set([...sources.keys(), ...includedBy.keys()])].sort().entries()) {
    if (i % 16 === 0 && host.yieldAnalysis) await host.yieldAnalysis();
    if (!current()) return null;
    const source = sources.get(id) ?? await analyzer.sourceFile(id);
    if (!source) return null;
    observedSources.set(id, source.text);
    const includes = collectStaticIncludes(source, resolveInclude);
    files.set(id, includes);
    if (hasUnmodeledIncludes(source, includes)) unmodeledIncludes.add(id);
  }
  if (!current()) return null;
  return {
    projectRoot: input.projectRoot, files, unmodeledIncludes, units, unreadableFiles, includedBy, triedBy, names, materials, graphs,
    observations: { inventory, assets, sources: observedSources, candidates, declarations },
  };
}
