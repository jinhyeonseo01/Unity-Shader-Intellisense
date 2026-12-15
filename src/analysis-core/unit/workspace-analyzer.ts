// Analysis of editable (workspace) files. The preprocessor reads includes
// synchronously, but in a browser worker package sources arrive over the
// network, so this analyzer runs the preprocessor, collects includes it could
// not load, fetches them, and repeats until the include closure is complete.
//
// .shader files are analyzed as one pass unit (the pass containing the cursor
// line, or the first pass); .hlsl files standalone with platform defines.

import type { MacroDeclarationTable } from "../profile/macro-declarations";
import { SourceFile } from "../text/source-file";
import { preprocess, type PreprocessResult } from "../preprocess/preprocessor";
import { createIncludeResolver, DEFAULT_PACKAGE_ALIASES, type PackageAlias } from "../preprocess/include-resolver";
import { parseShaderLab } from "../shaderlab/shaderlab-parser";
import { DEFAULT_UNITY_PLATFORM, preprocessUnityPass, splitProfileKeywords, standaloneDefines, standaloneSegments, type UnityPlatformId } from "./unity-pass-unit";
import { UnitServices } from "../services/services";
import { analysisHostSource } from "./builtin-hosts";

export type WorkspaceAnalyzerOptions = {
  fetchSource: (fileId: string) => Promise<string | null>; // package and workspace sources
  // Whether a resolved include target exists. Default: every well-formed path
  // (existence is then learned by fetching). With a real check, a relative
  // include that is not a workspace file falls through to the package and
  // built-in include roots (e.g. `#include "UnityCG.cginc"`).
  exists?: (fileId: string) => boolean;
  aliases?: PackageAlias[];
  platform?: UnityPlatformId;
  keywords?: string[];
  maxRounds?: number;
  // Macro declaration sites of the package sources (macro-declarations.ts):
  // names that are off in a profile resolve to them. Read at each analysis.
  declarations?: () => MacroDeclarationTable | null;
};

export class WorkspaceAnalyzer {
  private readonly options: WorkspaceAnalyzerOptions;
  private readonly files = new Map<string, SourceFile | null>();
  private readonly overlays = new Map<string, string>(); // live editor text by fileId

  private readonly resolveInclude: (literal: string, fromFileId: string, angled: boolean) => string | null;

  constructor(options: WorkspaceAnalyzerOptions) {
    this.options = options;
    this.resolveInclude = createIncludeResolver({ aliases: options.aliases ?? DEFAULT_PACKAGE_ALIASES, exists: options.exists ?? (() => true) });
  }

  setDocument(fileId: string, text: string): void {
    this.overlays.set(fileId, text);
    this.files.set(fileId, new SourceFile(fileId, text));
  }

  /** Forget a workspace file (deleted or renamed); the next analysis fetches it again. */
  removeDocument(fileId: string): void {
    this.overlays.delete(fileId);
    this.files.delete(fileId);
  }

  /** Text of a file (workspace overlay or fetched source), loading it if needed. */
  async sourceText(fileId: string): Promise<string | null> {
    if (!this.files.has(fileId)) {
      const text = this.overlays.get(fileId) ?? analysisHostSource(fileId) ?? (await this.options.fetchSource(fileId));
      this.files.set(fileId, text === null ? null : new SourceFile(fileId, text));
    }
    return this.files.get(fileId)?.text ?? null;
  }

  private load = (fileId: string): SourceFile | null => this.files.get(fileId) ?? null;

  private async fetchMissing(result: PreprocessResult): Promise<boolean> {
    const missing = new Set<string>();
    for (const inc of result.includes) {
      if (inc.targetFileId && !this.files.has(inc.targetFileId)) missing.add(inc.targetFileId);
    }
    if (missing.size === 0) return false;
    await Promise.all([...missing].map(async (fileId) => {
      const text = this.overlays.get(fileId) ?? (await this.options.fetchSource(fileId));
      this.files.set(fileId, text === null ? null : new SourceFile(fileId, text));
    }));
    return true;
  }

  /**
   * `options.keywords`: requested keywords for this analysis (default: the
   * constructor's). In a .shader pass a keyword is defined only when the pass
   * declares it (Unity rules); a standalone .hlsl gets each as `#define K 1`.
   * `options.pass`: analyze this pass of a .shader instead of the cursor's.
   */
  async analyze(
    fileId: string,
    cursorLine = 1,
    options: { keywords?: string[]; pass?: { subShader: number; pass: number } } = {},
  ): Promise<{ services: UnitServices; rounds: number; passName: string | null } | null> {
    const run = await this.preprocessUnit(fileId, cursorLine, options);
    if (!run) return null;
    return { services: UnitServices.analyze(run.result, this.options.declarations?.() ?? null, run.pass), rounds: run.rounds, passName: run.passName };
  }

  /** Files of a unit, preprocessed only (no parse or binding): which headers a pass includes. */
  async unitFiles(fileId: string, options: { keywords?: string[]; pass?: { subShader: number; pass: number } } = {}): Promise<string[] | null> {
    const run = await this.preprocessUnit(fileId, 1, options);
    return run ? [...run.result.files.keys()] : null;
  }

  private async preprocessUnit(
    fileId: string,
    cursorLine: number,
    options: { keywords?: string[]; pass?: { subShader: number; pass: number } },
  ): Promise<{ result: PreprocessResult; rounds: number; passName: string | null; pass: { subShader: number; pass: number } | null } | null> {
    await this.sourceText(fileId);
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

    const runOnce = (): { result: PreprocessResult; passName: string | null; pass: { subShader: number; pass: number } | null } | null => {
      if (fileId.endsWith(".shader")) {
        const structure = parseShaderLab(file);
        let target: { sub: number; pass: number; name: string | null } | null = null;
        for (const sub of structure.subShaders) {
          for (const pass of sub.passes) {
            if (!pass.program) continue;
            target ??= { sub: sub.index, pass: pass.index, name: pass.name };
            const wanted = options.pass
              ? options.pass.subShader === sub.index && options.pass.pass === pass.index
              : cursorLine >= pass.program.startLine && cursorLine <= pass.program.endLine;
            if (wanted) target = { sub: sub.index, pass: pass.index, name: pass.name };
          }
        }
        if (!target) return null;
        const { platform, settings, keywords } = profileOf(target.name);
        const unit = preprocessUnityPass({
          file, structure, subShaderIndex: target.sub, passIndex: target.pass, platform, stage: "fragment",
          keywords, settings, resolveInclude: this.resolveInclude, loadFile: this.load,
        });
        return unit ? { result: unit.result, passName: target.name, pass: { subShader: target.sub, pass: target.pass } } : null;
      }
      const { platform, settings, keywords } = profileOf(null);
      const result = preprocess({
        segments: standaloneSegments(file),
        predefined: {
          ...standaloneDefines(platform, settings),
          ...Object.fromEntries(keywords.map((k) => [k, "1"])),
        },
        resolveInclude: this.resolveInclude,
        loadFile: this.load,
      });
      return { result, passName: null, pass: null };
    };

    let rounds = 0;
    let run = runOnce();
    while (run && rounds < maxRounds && (await this.fetchMissing(run.result))) {
      rounds += 1;
      run = runOnce();
    }
    return run ? { ...run, rounds } : null;
  }
}
