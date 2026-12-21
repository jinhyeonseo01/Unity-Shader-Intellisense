import { collectStaticIncludes, hasUnmodeledIncludes, type StaticInclude } from "@clerin/shader-engine/index/static-includes";
import { collectUnitFileIndex, type UnitFileIndex } from "@clerin/shader-engine/index/unit-index";
import type { LanguageServiceHost } from "@clerin/shader-engine/language-service/language-service";
import { createIncludeResolver } from "@clerin/shader-engine/preprocess/include-resolver";
import type { PreprocessResult } from "@clerin/shader-engine/preprocess/preprocessor";
import { macroDeclarationTable, scanMacroDeclarations, type MacroDeclarationTable } from "@clerin/shader-engine/profile/macro-declarations";
import { parseShaderLab } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import type { SourceFile } from "@clerin/shader-engine/text/source-file";
import type { PassId } from "@clerin/shader-engine/unit/unity-pass-unit";
import { WorkspaceAnalyzer } from "@clerin/shader-engine/unit/workspace-analyzer";
import { isShaderHeader } from "../project/project-files";
import { indexMaterials, type MaterialIndex } from "./project-materials";
import { indexShaderLinks, type ShaderLinks } from "./shader-links";

export type ProjectIndexUnit = {
  fileId: string;
  pass: PassId | null;
  passName: string | null;
  files: ReadonlyMap<string, UnitFileIndex>;
  includes: PreprocessResult["includes"];
  dependencies: ReadonlySet<string>;
  macroNames: ReadonlySet<string>;
};

type ReverseUnits = ReadonlyMap<string, ReadonlySet<string>>;

type Observations = {
  inventory: ReadonlyMap<string, string | null>;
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
  macroUsers: ReverseUnits;
  names: ShaderLinks;
  materials: MaterialIndex;
  observations: Observations;
};

type IndexInput = {
  projectRoot: string;
  fileIds: readonly string[];
  assetIds?: readonly string[];
  openAssets?: ReadonlyMap<string, string>;
  openDocuments: ReadonlyMap<string, string>;
  host: Pick<LanguageServiceHost, "exists" | "fetchSource" | "yieldAnalysis">;
  editorVersion?: string;
  keywordsFor: (fileId: string) => string[];
  current: () => boolean;
  previous?: ProjectIndex | null;
  progress?: (done: number, total: number) => void;
};

export function unitKey(fileId: string, pass: PassId | null): string {
  return JSON.stringify([fileId, pass?.subShader ?? null, pass?.pass ?? null]);
}

function changedEntries<T>(before: ReadonlyMap<string, T>, after: ReadonlyMap<string, T>,
  same: (a: T | undefined, b: T | undefined) => boolean = (a, b) => a === b,
): string[] {
  return [...new Set([...before.keys(), ...after.keys()])].filter((key) => !same(before.get(key), after.get(key)));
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

/** Build a snapshot, reusing whole unit contributions whose observed inputs still agree. */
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
    const text = (input.openDocuments.get(fileId) ?? await host.fetchSource(fileId))?.replace(/\r\n?/g, "\n") ?? null;
    texts.set(fileId, text);
    existence.set(fileId, text !== null);
    return text;
  };

  const inventory = new Map<string, string | null>();
  const unreadableFiles: string[] = [];
  const fileIds = [...new Set([...input.fileIds, ...input.openDocuments.keys()])].sort();
  for (const fileId of fileIds) {
    if (!current()) return null;
    const text = await readSource(fileId);
    inventory.set(fileId, text);
    if (text === null) unreadableFiles.push(fileId);
  }
  const assets = new Map<string, string | null>();
  const assetIds = [...new Set([...(input.assetIds ?? []), ...input.openAssets?.keys() ?? []])].sort();
  for (const fileId of assetIds) {
    if (!current()) return null;
    // A Shader Graph can be located by GUID without reading its graph data.
    const text = /\.shadergraph$/i.test(fileId) ? "" :
      (input.openAssets?.get(fileId) ?? await host.fetchSource(fileId))?.replace(/\r\n?/g, "\n") ?? null;
    assets.set(fileId, text);
  }
  const materialInputs = new Map([...inventory].filter(([id]) => /\.shader$/i.test(id)).concat([...assets].filter(([id]) => !/\.cs$/i.test(id))));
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
  const declarations = previous && !edited.size ? previous.observations.declarations
    : macroDeclarationTable(scanMacroDeclarations([...sources.values()]));
  if (previous && declarations !== previous.observations.declarations) {
    for (const name of changedEntries(previous.observations.declarations, declarations,
      (before, after) => JSON.stringify(before) === JSON.stringify(after))) addUsers(previous.macroUsers, name);
  }

  const oldUnits = new Map(previous?.units.map((unit) => [unitKey(unit.fileId, unit.pass), unit]));
  const units: ProjectIndexUnit[] = [];
  const hostedHeaders = new Set<string>();
  const remember = (unit: ProjectIndexUnit, program: boolean) => {
    units.push(unit);
    if (program) for (const id of unit.files.keys()) if (isShaderHeader(id)) hostedHeaders.add(id);
  };
  const analyze = async (file: SourceFile, pass: PassId | null, program: boolean) => {
    if (!current()) return;
    const key = unitKey(file.fileId, pass);
    const old = oldUnits.get(key);
    if (old && !edited.has(file.fileId) && !dirtyUnits.has(key)) {
      remember(old, program);
      return;
    }
    const dependencies = new Set<string>();
    const result = await analyzer.analyze(file.fileId, 1, {
      pass: pass ?? undefined, keywords: input.keywordsFor(file.fileId), dependencies, cancelled: () => !current(),
    });
    if (!result || !current()) return;
    const { services } = result;
    const read = services.unit.result;
    const files = new Map<string, UnitFileIndex>();
    for (const source of read.files.values()) {
      if (source.fileId.startsWith("<unity>/")) continue;
      files.set(source.fileId, collectUnitFileIndex(services, source, (id) => sources.get(id) ?? null, false));
    }
    const macroNames = new Set(read.macroUses.filter(({ definition }) => !definition || definition.predefined).map(({ name }) => name));
    for (const { name, definition } of read.macroBodyUses) if (definition?.predefined) macroNames.add(name);
    remember({ fileId: file.fileId, pass, passName: result.passName, files, includes: read.includes, dependencies, macroNames }, program);
  };

  // A header reached by a Unity program keeps its actual bindings there.
  // Headers with no such context still contribute their standalone rows.
  let done = 0;
  const advance = () => input.progress?.(++done, sources.size);
  input.progress?.(0, sources.size);
  for (const file of sources.values()) {
    if (!current()) return null;
    if (isShaderHeader(file.fileId)) continue;
    if (!file.fileId.toLowerCase().endsWith(".shader")) {
      await analyze(file, null, true);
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
  const macroUsers = reverseUnits(units, (unit) => unit.macroNames);
  const observedSources = new Map<string, string | null>();
  const candidates = new Map([...triedBy.keys()].map((id) => [id, exists(id)]));
  const resolveInclude = createIncludeResolver({ exists });
  const files = new Map<string, StaticInclude[]>();
  const unmodeledIncludes = new Set<string>();
  for (const id of [...new Set([...sources.keys(), ...includedBy.keys()])].sort()) {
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
    projectRoot: input.projectRoot, files, unmodeledIncludes, units, unreadableFiles, includedBy, triedBy, macroUsers, names, materials,
    observations: { inventory, assets, sources: observedSources, candidates, declarations },
  };
}
