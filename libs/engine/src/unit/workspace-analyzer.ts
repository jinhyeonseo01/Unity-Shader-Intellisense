// Analysis of editable (workspace) files. The preprocessor reads includes
// synchronously, but in a browser worker package sources arrive over the
// network, so this analyzer runs the preprocessor, collects includes it could
// not load, fetches them, and repeats until the include closure is complete.
//
// .shader files are analyzed as one pass unit (the pass containing the cursor
// line, or the first pass); .hlsl files standalone with platform defines.

import type { MacroDeclarationTable } from "../profile/macro-declarations";
import { SourceFile } from "../text/source-file";
import { preprocessSteps, PreprocessPrefixCache, type LineRange, type PreprocessResult } from "../preprocess/preprocessor";
import { createIncludeResolver } from "../preprocess/include-resolver";
import { parseShaderLab } from "../shaderlab/shaderlab-parser";
import { DEFAULT_UNITY_PLATFORM, passStage, preprocessUnityPassSteps, preprocessUnityProgramSteps, splitProfileKeywords,
  standaloneInput, type UnityPlatformId, type UnityStage } from "./unity-pass-unit";
import { finishCooperatively, finishSteps } from "./analysis-steps";
import { UnitServices } from "../services/services";
import { analysisHostSource } from "./builtin-hosts";
import { unifiedRayTracingBackend, unifiedRayTracingSegments } from "./unified-ray-tracing";
import type { CacheUsage } from "./analysis-cache";

export type WorkspaceAnalyzerOptions = {
  fetchSource: (fileId: string) => Promise<string | null>; // package and workspace sources
  // Whether a resolved include target exists. Default: every well-formed path
  // (existence is then learned by fetching). With a real check, a relative
  // include that is not a workspace file falls through to the package and
  // built-in include roots (e.g. `#include "UnityCG.cginc"`).
  exists?: (fileId: string) => boolean;
  platform?: UnityPlatformId;
  editorVersion?: string;
  keywords?: string[];
  maxRounds?: number;
  yieldAnalysis?: () => Promise<void>;
  prefixBytes?: number;
  // Macro declaration sites of the package sources (macro-declarations.ts):
  // names that are off in a profile resolve to them. Read at each analysis.
  declarations?: () => MacroDeclarationTable | null;
};

type AnalysisOptions = { keywords?: string[]; pass?: { subShader: number; pass: number }; assumedInclude?: string; dependencies?: Set<string>; cancelled?: () => boolean };

/** The files of a unit, each with the line of the unit's own file whose include first leads to it; null for that file and what Unity includes. */
export type UnitFileLines = Map<string, number | null>;

export class WorkspaceAnalyzer {
  private readonly options: WorkspaceAnalyzerOptions;
  private readonly files = new Map<string, SourceFile | null>();
  private readonly loading = new Map<string, Promise<string | null>>();
  private readonly prefixes: PreprocessPrefixCache;
  private sourceGeneration = 0;

  constructor(options: WorkspaceAnalyzerOptions) {
    this.options = options;
    this.prefixes = new PreprocessPrefixCache(options.prefixBytes);
  }

  prefixUsage(): CacheUsage {
    return this.prefixes.usage();
  }

  clearPrefixes(): void {
    this.prefixes.clear();
  }

  setDocument(fileId: string, text: string): void {
    this.sourceGeneration++;
    this.loading.delete(fileId);
    this.files.set(fileId, new SourceFile(fileId, text));
  }

  /** Forget a file (closed, changed on disk, deleted or renamed); the next analysis fetches it again. */
  removeDocument(fileId: string): void {
    this.sourceGeneration++;
    this.loading.delete(fileId);
    this.files.delete(fileId);
    this.prefixes.clear();
  }

  /** Keep open documents and sources still needed by cached units. */
  retainFiles(keep: ReadonlySet<string>): void {
    // A pass lookup can still be loading its root before it has a cached unit.
    // Pending reads remove themselves when they settle.
    for (const id of this.files.keys()) if (!keep.has(id)) this.files.delete(id);
  }

  /** Text of a file (workspace overlay or fetched source), loading it if needed. */
  async sourceText(fileId: string): Promise<string | null> {
    return (await this.sourceFile(fileId))?.text ?? null;
  }

  async sourceFile(fileId: string): Promise<SourceFile | null> {
    if (this.files.has(fileId)) return this.load(fileId);
    let read = this.loading.get(fileId);
    if (!read) {
      const builtin = analysisHostSource(fileId);
      read = builtin === null ? this.options.fetchSource(fileId) : Promise.resolve(builtin);
      this.loading.set(fileId, read);
    }
    try {
      const text = await read;
      // An edit or a disk change may have superseded this read while it waited.
      if (this.loading.get(fileId) === read) this.files.set(fileId, text === null ? null : new SourceFile(fileId, text));
      return this.load(fileId);
    } finally {
      if (this.loading.get(fileId) === read) this.loading.delete(fileId);
    }
  }

  private load = (fileId: string): SourceFile | null => this.files.get(fileId) ?? null;

  private async fetchMissing(result: PreprocessResult): Promise<boolean> {
    const missing = new Set<string>();
    for (const inc of result.includes) {
      if (inc.targetFileId && !this.files.has(inc.targetFileId)) missing.add(inc.targetFileId);
    }
    if (missing.size === 0) return false;
    await Promise.all([...missing].map((fileId) => this.sourceText(fileId)));
    return true;
  }

  /**
   * `options.keywords`: requested keywords for this analysis (default: the
   * constructor's). In a .shader pass a keyword is defined only when the pass
   * declares it (Unity rules); a standalone .hlsl gets each as `#define K 1`.
   * `options.pass`: analyze this pass of a .shader instead of the cursor's.
   * `options.assumedInclude`: a header to read as if that pass included it.
   */
  async analyze(
    fileId: string,
    cursorLine = 1,
    options: AnalysisOptions = {},
  ): Promise<{ services: UnitServices; rounds: number; passName: string | null } | null> {
    const run = await this.preprocessUnit(fileId, cursorLine, options, this.prefixes);
    if (!run || options.cancelled?.()) return null;
    const declarations = this.options.declarations?.() ?? null;
    const yieldAnalysis = this.options.yieldAnalysis;
    const services = yieldAnalysis && options.cancelled
      ? await UnitServices.analyzeCooperatively(run.result, declarations, run.pass, yieldAnalysis, options.cancelled)
      : UnitServices.analyze(run.result, declarations, run.pass);
    return services ? { services, rounds: run.rounds, passName: run.passName } : null;
  }

  /** Files of a unit, preprocessed only (no parse or binding): which headers a pass includes. */
  async unitFiles(fileId: string, options: AnalysisOptions = {}): Promise<UnitFileLines | null> {
    const run = await this.preprocessUnit(fileId, 1, options);
    if (!run) return null;
    const files: UnitFileLines = new Map([...run.result.files.keys()].map((id) => [id, null]));
    // An include comes before those of the file it reads.
    for (const { fromFileId, line, targetFileId } of run.result.includes) {
      if (targetFileId === null || targetFileId === fileId || files.get(targetFileId) !== null) continue;
      files.set(targetFileId, fromFileId === fileId ? line : files.get(fromFileId) ?? null);
    }
    return files;
  }

  /**
   * The lines of `target` the unit skips, preprocessed only: what a set of
   * keywords turns on. Null when the unit does not read that text of it.
   */
  async inactiveLines(fileId: string, target: SourceFile, options: AnalysisOptions = {}): Promise<readonly LineRange[] | null> {
    const result = (await this.preprocessUnit(fileId, 1, options))?.result;
    return result?.files.get(target.fileId) === target ? result.inactiveRanges.get(target.fileId) ?? [] : null;
  }

  private async preprocessUnit(
    fileId: string,
    cursorLine: number,
    options: AnalysisOptions,
    prefixCache?: PreprocessPrefixCache,
  ): Promise<{ result: PreprocessResult; rounds: number; passName: string | null; pass: { subShader: number; pass: number } | null } | null> {
    await this.sourceText(fileId);
    if (options.cancelled?.()) return null;
    const file = this.load(fileId);
    if (!file) return null;
    const maxRounds = this.options.maxRounds ?? 32;
    // Keywords may carry the rendering environment (profile tokens): platform,
    // settings and keywords of one pass kind.
    const tokens = options.keywords ?? this.options.keywords ?? [];
    const profileOf = (passName: string | null) => {
      const split = splitProfileKeywords(tokens, passName);
      return { ...split, platform: split.platform ?? this.options.platform ?? DEFAULT_UNITY_PLATFORM };
    };

    const yieldAnalysis = this.options.yieldAnalysis;
    const generation = this.sourceGeneration;
    const obsolete = () => options.cancelled?.() === true || this.load(fileId) !== file ||
      (!options.dependencies && this.sourceGeneration !== generation);
    const runOnce = async (): Promise<{ result: PreprocessResult; passName: string | null; pass: { subShader: number; pass: number } | null } | null> => {
      // A newly loaded header can disable a branch tried in the previous round.
      options.dependencies?.clear();
      options.dependencies?.add(fileId);
      // Probing a stale checkpoint must not add its old include paths to the
      // current view. Use the same existence observations for both resolvers.
      const checked = new Map<string, boolean>();
      const exists = (id: string) => {
        const known = checked.get(id);
        if (known !== undefined) return known;
        const present = this.options.exists?.(id) ?? true;
        checked.set(id, present);
        return present;
      };
      const probeInclude = createIncludeResolver({ exists });
      const resolveInclude = createIncludeResolver({ exists: (id) => {
        options.dependencies?.add(id);
        return exists(id);
      } });
      const incremental = prefixCache && { cache: prefixCache, probeInclude };
      const run = <T>(steps: Generator<void, T>) => yieldAnalysis ? finishCooperatively(steps, yieldAnalysis, obsolete) : finishSteps(steps);
      const extension = fileId.slice(fileId.lastIndexOf(".") + 1).toLowerCase();
      if (extension === "shader") {
        const structure = parseShaderLab(file);
        let target: { sub: number; pass: number; name: string | null; stage: UnityStage } | null = null;
        for (const sub of structure.subShaders) {
          for (const pass of sub.passes) {
            if (!pass.program) continue;
            const found = { sub: sub.index, pass: pass.index, name: pass.name, stage: passStage(file, pass.program) };
            target ??= found;
            const wanted = options.pass
              ? options.pass.subShader === sub.index && options.pass.pass === pass.index
              : cursorLine >= pass.program.startLine && cursorLine <= pass.program.endLine;
            if (wanted) target = found;
          }
        }
        if (!target) return null;
        const { platform, settings, keywords, defines } = profileOf(target.name);
        const unit = await run(preprocessUnityPassSteps({
          editorVersion: this.options.editorVersion,
          file, structure, subShaderIndex: target.sub, passIndex: target.pass, assumedInclude: options.assumedInclude, platform, stage: target.stage,
          keywords, settings, extraDefines: defines, resolveInclude, loadFile: this.load, incremental,
        }, !!yieldAnalysis));
        return unit ? { result: unit.result, passName: target.name, pass: { subShader: target.sub, pass: target.pass } } : null;
      }
      const { platform, settings, keywords, defines } = profileOf(null);
      if (extension === "raytrace" || extension === "urtshader") {
        const native = extension === "raytrace";
        const backend = unifiedRayTracingBackend(tokens);
        const unit = await run(preprocessUnityProgramSteps({
          segments: native ? [{ file }] : unifiedRayTracingSegments(file, backend),
          minimumTarget: 50, stage: native || backend === "hardware" ? "raytracing" : "compute",
          extraDefines: { ...(native ? { SHADER_STAGE_RAYTRACING: "1" } : {}), ...defines },
          editorVersion: this.options.editorVersion,
          platform, settings, keywords, resolveInclude, loadFile: this.load, incremental,
        }, !!yieldAnalysis));
        return unit ? { result: unit.result, passName: null, pass: null } : null;
      }
      const result = await run(preprocessSteps(standaloneInput({
        file, platform, settings, editorVersion: this.options.editorVersion, keywords, defines,
        resolveInclude, loadFile: this.load, incremental,
      }), !!yieldAnalysis));
      return result ? { result, passName: null, pass: null } : null;
    };

    let rounds = 0;
    let run = await runOnce();
    while (run && rounds < maxRounds && (await this.fetchMissing(run.result))) {
      if (options.cancelled?.() || this.load(fileId) !== file) return null;
      rounds += 1;
      run = await runOnce();
    }
    return run && !obsolete() ? { ...run, rounds } : null;
  }
}
