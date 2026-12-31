// Documents and package files share a unit for the same shader, pass and
// keywords. A package file is analyzed in the same
// context the Index v6 generator used (its unit's `context`): the default
// host pass of a header, every pass of a .shader with its own passes, or the
// file alone. The worker and `check:file-view` share this, so a runtime view
// and the index view of the default profile come from the same units.

import { SourceFile } from "../text/source-file";
import { parseShaderLab } from "../shaderlab/shaderlab-parser";
import { passListLabel, shaderStructureOutline } from "../shaderlab/shaderlab-outline";
import type { UnitServices } from "../services/services";
import { isWholeFileProgram } from "./file-kind";
import { kernelPass, wholeFilePasses } from "./file-unit";
import { defaultHost, type HostPass } from "./host-bridge";
import { kernelsOf } from "./kernels";
import { defaultViewPass, passKey, shaderLineOwners, viewPassOf, type PassId } from "./unity-pass-unit";
import type { UnitFileLines, WorkspaceAnalyzer } from "./workspace-analyzer";
import { addUsage, AnalysisCache, HOST_CACHE_BYTES, UNIT_CACHE_BYTES, type CacheUsage } from "./analysis-cache";
import { estimatePreprocessBytes, type LineRange } from "../preprocess/preprocessor";

/** Analysis context of a package file, as written in its Index v6 unit. */
export type PackageContext = { kind: string; shader?: string; subShader?: number; pass?: number };

/**
 * Host pass a header is analyzed in instead of its index context (the viewer's
 * host setting): a `.shader` and one of its passes, or null for the pass the
 * index rule picks in that shader (`autoHostPass`). A program without passes
 * (`isWholeFileProgram`) hosts a header with one of its kernels, or with null
 * for the first one or for a program that has none. For the file itself
 * (`shader` is the file): the pass a .shader's shared code shows as
 * (`shaderLineOwners`), or the kernel a compute shader is read as.
 * `assumed`: the pass does not include the header, which is analyzed as if
 * it did (`passSegments`).
 */
export type AnalysisHost = { shader: string; pass: PassId | null; assumed?: true };

/** A pass or a kernel of a host whose unit includes the header, as the pass selector lists it. */
export type HostPassChoice = PassId & { passName: string | null; label: string; fileCount: number; line: number | null };

type PassRef = { subShader: number; pass: number; startLine: number; endLine: number };
const keepAnalysis = () => true;

// Both pass discovery and full analysis depend on the paths tried during
// preprocessing. Publish the promise before any other request can start work.
class UnitCache<T> {
  private readonly pending = new Map<string, {
    dependencies: Set<string>; result: Promise<T | null>; waiters: Set<() => boolean>; stopped(): boolean; cancel(): void;
  }>();
  private readonly entries: AnalysisCache<{ dependencies: Set<string>; value: T }>;
  private readonly sizeOf: (value: T) => number;
  private evicted = false;

  constructor(count: number, bytes: number, sizeOf: (value: T) => number) {
    this.entries = new AnalysisCache(count, bytes);
    this.sizeOf = sizeOf;
  }

  get(key: string, root: string, run: (dependencies: Set<string>, cancelled: () => boolean) => Promise<T | null>, current = keepAnalysis): Promise<T | null> {
    if (!current()) return Promise.resolve(null);
    const cached = this.entries.get(key);
    if (cached) return Promise.resolve(cached.value);
    const active = this.pending.get(key);
    if (active && !active.stopped()) {
      active.waiters.add(current);
      return active.result;
    }
    const dependencies = new Set([root]);
    const waiters = new Set([current]);
    let stopped = false;
    const cancelled = () => {
      for (const waiting of waiters) if (!waiting()) waiters.delete(waiting);
      return stopped ||= waiters.size === 0;
    };
    const result = run(dependencies, cancelled);
    this.pending.set(key, { dependencies, result, waiters, stopped: () => stopped, cancel: () => { stopped = true; } });
    const finish = (value: T | null) => {
      if (this.pending.get(key)?.result !== result) return;
      this.pending.delete(key);
      if (value !== null && !cancelled()) {
        let bytes = this.sizeOf(value);
        for (const id of dependencies) bytes += 64 + 2 * id.length;
        this.evicted = this.entries.set(key, { dependencies, value }, bytes) || this.evicted;
      }
    };
    result.then(finish, () => finish(null));
    return result;
  }

  invalidate(fileId: string): void {
    for (const [key, entry] of this.entries) if (entry.dependencies.has(fileId)) this.entries.delete(key);
    for (const [key, entry] of this.pending) {
      if (!entry.dependencies.has(fileId)) continue;
      entry.cancel();
      this.pending.delete(key);
    }
  }

  collectFiles(files: Set<string>): void {
    for (const [, entry] of this.entries) for (const id of entry.dependencies) files.add(id);
    for (const entry of this.pending.values()) for (const id of entry.dependencies) files.add(id);
  }

  usage(): CacheUsage {
    return this.entries.usage();
  }

  /** Analyses that are running go on, and are kept when they end. */
  clear(): void {
    this.entries.clear();
  }

  takeEvictions(): boolean {
    const evicted = this.evicted;
    this.evicted = false;
    return evicted;
  }
}

export class PackageUnits {
  private readonly analyzer: WorkspaceAnalyzer;
  private readonly cache: UnitCache<UnitServices>;
  // A view can outlive its cache entry while it waits for the other passes.
  private readonly paths = new WeakMap<UnitServices, ReadonlySet<string>>();
  // Files of each host pass unit under a given profile.
  private readonly passFiles: UnitCache<UnitFileLines>;

  constructor(analyzer: WorkspaceAnalyzer, options: { maxEntries?: number; analysisBytes?: number; hostBytes?: number } = {}) {
    this.analyzer = analyzer;
    const count = options.maxEntries ?? 64;
    this.cache = new UnitCache(count, options.analysisBytes ?? UNIT_CACHE_BYTES,
      ({ unit }) => estimatePreprocessBytes(unit.result) + unit.result.tokens.length * 176 + unit.bound.symbols.size * 512
        + unit.ast.semanticSites.length * 64);
    this.passFiles = new UnitCache(count, options.hostBytes ?? HOST_CACHE_BYTES,
      (files) => [...files.keys()].reduce((bytes, path) => bytes + 64 + path.length * 2, 128));
  }

  invalidate(fileId: string): void {
    this.cache.invalidate(fileId);
    this.passFiles.invalidate(fileId);
  }

  clear(): void {
    this.cache.clear();
    this.passFiles.clear();
  }

  releaseUnusedFiles(documents: Iterable<string>): void {
    const keep = new Set(documents);
    this.cache.collectFiles(keep);
    this.passFiles.collectFiles(keep);
    this.analyzer.retainFiles(keep);
  }

  takeEvictions(): boolean {
    const units = this.cache.takeEvictions();
    return this.passFiles.takeEvictions() || units;
  }

  /** The estimated size of the units kept, and of what may be kept. */
  usage(): CacheUsage {
    return addUsage(this.cache.usage(), this.passFiles.usage());
  }

  dependenciesOf(unit: UnitServices): Iterable<string> {
    return this.paths.get(unit) ?? [];
  }

  analyze(fileId: string, keywords: readonly string[], pass?: PassId, current?: () => boolean, assumedInclude?: string): Promise<UnitServices | null> {
    const key = `${programKey(fileId, pass)}|${keywords.join(",")}|${assumedInclude ?? ""}`;
    return this.cache.get(key, fileId, async (dependencies, cancelled) => {
      const result = await this.analyzer.analyze(fileId, 1, { keywords: [...keywords], pass, assumedInclude, dependencies, cancelled });
      if (result) this.paths.set(result.services, dependencies);
      return result?.services ?? null;
    }, current);
  }

  /** The lines of `target` that the unit of `fileId` skips under the keywords; null when it does not read that text of it. */
  inactiveLines(fileId: string, target: SourceFile, keywords: readonly string[], pass: PassId | null, current: () => boolean, assumedInclude?: string): Promise<readonly LineRange[] | null> {
    return this.analyzer.inactiveLines(fileId, target, { keywords: [...keywords], pass: pass ?? undefined, assumedInclude, cancelled: () => !current() });
  }

  /** Program passes of a .shader (each is its own translation unit). */
  async passes(fileId: string): Promise<PassRef[]> {
    const file = await this.analyzer.sourceFile(fileId);
    if (!file) return [];
    return parseShaderLab(file).subShaders.flatMap((sub) =>
      sub.passes.flatMap((pass) => (pass.program
        ? [{ subShader: sub.index, pass: pass.index, startLine: pass.program.startLine, endLine: pass.program.endLine }]
        : [])));
  }

  private filesInPass(shader: string, pass: PassId | null, keywords: readonly string[], current: () => boolean): Promise<UnitFileLines | null> {
    const key = `${programKey(shader, pass)}|${keywords.join(",")}`;
    return this.passFiles.get(key, shader, (dependencies, cancelled) =>
      this.analyzer.unitFiles(shader, { keywords: [...keywords], pass: pass ?? undefined, dependencies, cancelled }), current);
  }

  /** Whether the pass, or the whole-file program, reads the file under the keywords. */
  async passIncludes(fileId: string, { shader, pass }: AnalysisHost, keywords: readonly string[],
    current: () => boolean,
  ): Promise<boolean> {
    // A stale pass index must not fall through to another pass in the shader.
    const passes = isWholeFileProgram(shader) ? pass && await this.kernels(shader) : await this.passes(shader);
    if (passes && !passes.some((candidate) => pass && passKey(candidate) === passKey(pass))) return false;
    return (await this.filesInPass(shader, pass, keywords, current))?.has(fileId) ?? false;
  }

  private async kernels(fileId: string): Promise<PassId[]> {
    const file = await this.analyzer.sourceFile(fileId);
    return file ? kernelsOf(file).map((_, i) => kernelPass(i)) : [];
  }

  /**
   * Passes of `shader` whose unit includes the header, in source order; of a
   * compute shader, the first kernel of each set of kernel macros.
   * The web viewer uses the index's default profile when it omits keywords.
   */
  async hostPasses(fileId: string, shader: string, current = keepAnalysis, keywords: readonly string[] = []): Promise<HostPassChoice[]> {
    const file = await this.analyzer.sourceFile(shader);
    if (!file) return [];
    const read = isWholeFileProgram(shader) ? new Set(wholeFilePasses(file).map((pass) => pass && passKey(pass))) : null;
    const choices: HostPassChoice[] = [];
    for (const { subShader, pass, passName, label } of shaderViewPass(file, null).choices) {
      if (!current()) return [];
      if (read && !read.has(passKey({ subShader, pass }))) continue;
      const included = await this.filesInPass(shader, { subShader, pass }, keywords, current);
      if (!included?.has(fileId)) continue;
      choices.push({
        subShader, pass, passName, label,
        fileCount: [...included.keys()].filter((id) => id !== shader && !id.startsWith("<unity>")).length,
        line: included.get(fileId) ?? null,
      });
    }
    return choices;
  }

  /** The pass of `host` the header is analyzed in: the chosen one, else (or when it does not include the header) the auto pass. */
  async hostPass(fileId: string, host: AnalysisHost, current?: () => boolean): Promise<{ choices: HostPassChoice[]; auto: HostPassChoice | null; active: HostPassChoice | null }> {
    const choices = await this.hostPasses(fileId, host.shader, current);
    const auto = autoHostPass(host.shader, choices);
    const chosen = host.pass ? choices.find((c) => c.subShader === host.pass!.subShader && c.pass === host.pass!.pass) : undefined;
    return { choices, auto, active: chosen ?? auto };
  }

  private async hostUnit(fileId: string, host: AnalysisHost, keywords: readonly string[], current: () => boolean): Promise<UnitServices | null> {
    if (isWholeFileProgram(host.shader)) return this.analyze(host.shader, keywords, host.pass ?? undefined, current);
    const { active } = await this.hostPass(fileId, host, current);
    return active ? this.analyze(host.shader, keywords, active, current) : null;
  }

  /**
   * Every unit the file is analyzed in under `keywords` (sorted, unique). With
   * `line`, a .shader gives only the pass that owns it (`shaderLineOwners`,
   * under the view pass `host.pass`). With `host`, a header is analyzed in
   * that host's pass when one includes it. Empty for unknown contexts.
   */
  async unitsFor(fileId: string, context: PackageContext, keywords: readonly string[], line?: number, host?: AnalysisHost | null, current = keepAnalysis): Promise<UnitServices[]> {
    const done = (list: Array<UnitServices | null>) => list.filter((s): s is UnitServices => s !== null);
    if (context.kind === "host" && host) {
      const unit = await this.hostUnit(fileId, host, keywords, current);
      if (unit) return [unit];
    }
    if (context.kind === "host" && context.shader !== undefined) {
      return done([await this.analyze(context.shader, keywords, { subShader: context.subShader ?? 0, pass: context.pass ?? 0 }, current)]);
    }
    if (context.kind === "standalone") {
      const kernel = host?.shader === fileId ? host.pass : null;
      return done([await this.analyze(fileId, keywords, kernel ?? undefined, current)]);
    }
    if (context.kind === "own-passes") {
      let passes = await this.passes(fileId);
      const text = line !== undefined && passes.length > 0 ? await this.analyzer.sourceText(fileId) : null;
      if (line !== undefined && text !== null) {
        const owner = lineOwner(new SourceFile(fileId, text), line, host?.shader === fileId ? host.pass : null);
        passes = passes.filter((p) => passKey(p) === owner).slice(0, 1);
      }
      const units: Array<UnitServices | null> = [];
      for (const p of passes) {
        if (!current()) return [];
        units.push(await this.analyze(fileId, keywords, p, current));
      }
      return done(units);
    }
    return [];
  }
}

/** The program as a cache key. A compute shader without a chosen kernel is read as its first one. */
const programKey = (fileId: string, pass: PassId | null | undefined) =>
  `${fileId}|${pass && !(isWholeFileProgram(fileId) && pass.pass === 0) ? passKey(pass) : ""}`;

/**
 * The pass of a .shader that answers for `line`: its owner under the view
 * pass (`shaderLineOwners`); a line no pass compiles (ShaderLab) goes to the
 * view pass.
 */
export function lineOwner(file: SourceFile, line: number, view: PassId | null): string | null {
  const structure = parseShaderLab(file);
  const fallback = viewPassOf(structure, view);
  return shaderLineOwners(structure, view).get(line) ?? (fallback ? passKey(fallback) : null);
}

/**
 * A pass of a .shader its shared code can show as, or a kernel of a compute shader, as the pass selector lists it.
 * `lines`: the first and last line of the pass block (1-based), or the line of the kernel's pragma.
 */
export type ViewPassChoice = PassId & { passName: string | null; label: string; lines: [number, number] };

/**
 * The passes of a .shader its shared code can show as (those with a
 * program), the auto pass (`defaultViewPass`) and the one in use: `view`
 * when it is one of them, else the auto pass. The same for the kernels of a
 * compute shader, of which the first is the auto one.
 */
export function shaderViewPass(file: SourceFile, view: PassId | null): { choices: ViewPassChoice[]; auto: PassId | null; active: PassId | null } {
  if (isWholeFileProgram(file.fileId)) {
    const kernels = kernelsOf(file).map(({ name, line }, i): ViewPassChoice => ({ ...kernelPass(i), passName: name, label: name, lines: [line, line] }));
    const auto = kernels.length ? kernelPass(0) : null;
    return { choices: kernels, auto, active: view && kernels.some((kernel) => passKey(kernel) === passKey(view)) ? view : auto };
  }
  const structure = parseShaderLab(file);
  const outline = new Map(shaderStructureOutline(file, structure).map((row) => [row.symbolId, row]));
  const choices: ViewPassChoice[] = structure.subShaders.flatMap((sub) => sub.passes.filter((pass) => pass.program).map((pass) => {
    const row = outline.get(`${file.fileId}#pass:${sub.index}.${pass.index}`);
    const name = row?.name ?? pass.name ?? `Pass ${pass.index}`;
    return { lines: [pass.line, row?.end.line ?? pass.line], subShader: sub.index, pass: pass.index, passName: pass.name, label: passListLabel({ name, lightMode: pass.lightMode, subShader: sub.index }, structure.subShaders.length) };
  }));
  return { choices, auto: defaultViewPass(structure), active: viewPassOf(structure, view) };
}

/**
 * The pass of one host shader the index rule (`defaultHost`) picks among the
 * passes that include a header: the one the index analyzes it in, when the
 * shader is its index host.
 */
export function autoHostPass(shader: string, choices: readonly HostPassChoice[]): HostPassChoice | null {
  return autoHostAmong([{ shader, choices }])?.choice ?? null;
}

/** The pass the same rule picks among the passes of several shaders that include a header. */
export function autoHostAmong(shaders: readonly { shader: string; choices: readonly HostPassChoice[] }[]): { shader: string; choice: HostPassChoice } | null {
  const hosts = shaders.flatMap(({ shader, choices }) => choices.map((c): HostPass & { choice: HostPassChoice } => ({
    shaderFileId: shader, subShaderIndex: c.subShader, passIndex: c.pass, passName: c.passName, fileCount: c.fileCount, choice: c,
  })));
  const picked = defaultHost(hosts);
  return picked ? { shader: picked.shaderFileId, choice: picked.choice } : null;
}
