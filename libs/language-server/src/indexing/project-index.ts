import { collectStaticIncludes, type StaticInclude } from "@clerin/shader-engine/index/static-includes";
import { collectUnitFileIndex, type UnitFileIndex } from "@clerin/shader-engine/index/unit-index";
import type { LanguageServiceHost } from "@clerin/shader-engine/language-service/language-service";
import { createIncludeResolver } from "@clerin/shader-engine/preprocess/include-resolver";
import type { PreprocessResult } from "@clerin/shader-engine/preprocess/preprocessor";
import { macroDeclarationTable, scanMacroDeclarations } from "@clerin/shader-engine/profile/macro-declarations";
import { parseShaderLab } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import type { SourceFile } from "@clerin/shader-engine/text/source-file";
import type { PassId } from "@clerin/shader-engine/unit/unity-pass-unit";
import { WorkspaceAnalyzer } from "@clerin/shader-engine/unit/workspace-analyzer";

export type ProjectIndexUnit = {
  fileId: string;
  pass: PassId | null;
  files: ReadonlyMap<string, UnitFileIndex>;
  includes: PreprocessResult["includes"];
  dependencies: ReadonlySet<string>;
};

/** One project's rows. The logical file ids and symbol ids are local to this snapshot. */
export type ProjectIndex = {
  projectRoot: string;
  files: ReadonlyMap<string, readonly StaticInclude[]>;
  units: readonly ProjectIndexUnit[];
  unreadableFiles: readonly string[];
};

type IndexInput = {
  projectRoot: string;
  fileIds: readonly string[];
  openDocuments: ReadonlyMap<string, string>;
  host: Pick<LanguageServiceHost, "exists" | "fetchSource" | "yieldAnalysis">;
  editorVersion?: string;
  keywordsFor: (fileId: string) => string[];
  current: () => boolean;
};

function isHeader(fileId: string): boolean {
  return /\.(?:hlsl|hlsli|cginc)$/i.test(fileId);
}

/** Build a fresh snapshot. Callers discard it when its project or inputs change. */
export async function buildProjectIndex(input: IndexInput): Promise<ProjectIndex | null> {
  const { host, current } = input;
  const existence = new Map<string, boolean>();
  const exists = (fileId: string) => {
    const cached = existence.get(fileId);
    if (cached !== undefined) return cached;
    const found = input.openDocuments.has(fileId) || host.exists(fileId);
    existence.set(fileId, found);
    return found;
  };
  let declarations = macroDeclarationTable([]);
  const analyzer = new WorkspaceAnalyzer({
    exists,
    async fetchSource(fileId) {
      const text = await host.fetchSource(fileId);
      existence.set(fileId, text !== null);
      return text;
    },
    declarations: () => declarations,
    editorVersion: input.editorVersion,
    yieldAnalysis: host.yieldAnalysis,
    prefixBytes: 0,
  });
  for (const [fileId, text] of input.openDocuments) analyzer.setDocument(fileId, text);

  const sources = new Map<string, SourceFile>();
  const unreadableFiles: string[] = [];
  const fileIds = [...new Set([...input.fileIds, ...input.openDocuments.keys()])].sort();
  for (const fileId of fileIds) {
    if (!current()) return null;
    const file = await analyzer.sourceFile(fileId);
    if (file) sources.set(fileId, file);
    else unreadableFiles.push(fileId);
  }
  if (!current()) return null;
  declarations = macroDeclarationTable(scanMacroDeclarations([...sources.values()]));

  const indexedSources = new Map(sources);
  const units: ProjectIndexUnit[] = [];
  const hostedHeaders = new Set<string>();
  const analyze = async (file: SourceFile, pass: PassId | null, program: boolean) => {
    if (!current()) return;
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
      indexedSources.set(source.fileId, source);
      if (program && isHeader(source.fileId)) hostedHeaders.add(source.fileId);
      files.set(source.fileId, collectUnitFileIndex(services, source, (id) => sources.get(id) ?? null, false));
    }
    units.push({ fileId: file.fileId, pass, files, includes: read.includes, dependencies });
  };

  // A header reached by a Unity program keeps its actual bindings there.
  // Headers with no such context still contribute their standalone rows.
  for (const file of sources.values()) {
    if (!current()) return null;
    if (isHeader(file.fileId)) continue;
    if (!file.fileId.toLowerCase().endsWith(".shader")) {
      await analyze(file, null, true);
      continue;
    }
    for (const sub of parseShaderLab(file).subShaders) {
      for (const pass of sub.passes) {
        if (!current()) return null;
        if (pass.program) await analyze(file, { subShader: sub.index, pass: pass.index }, true);
      }
    }
  }
  for (const file of sources.values()) {
    if (!current()) return null;
    if (isHeader(file.fileId) && !hostedHeaders.has(file.fileId)) await analyze(file, null, false);
  }
  if (!current()) return null;

  const resolveInclude = createIncludeResolver({ exists });
  const files = new Map([...indexedSources.keys()].sort().map((id) => [id, collectStaticIncludes(indexedSources.get(id)!, resolveInclude)]));
  return { projectRoot: input.projectRoot, files, units, unreadableFiles };
}
