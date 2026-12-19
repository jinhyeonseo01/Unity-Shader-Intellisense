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
import { defaultHost, type HostPass } from "./host-bridge";
import { defaultViewPass, passKey, shaderLineOwners, viewPassOf, type PassId } from "./unity-pass-unit";
import type { WorkspaceAnalyzer } from "./workspace-analyzer";

/** Analysis context of a package file, as written in its Index v6 unit. */
export type PackageContext = { kind: string; shader?: string; subShader?: number; pass?: number };

/**
 * Host pass a header is analyzed in instead of its index context (the viewer's
 * host setting): a `.shader` and one of its passes, or null for the pass the
 * index rule picks in that shader (`autoHostPass`). For a .shader itself
 * (`shader` is the file): the pass its shared code shows as (`shaderLineOwners`).
 */
export type AnalysisHost = { shader: string; pass: PassId | null };

/** A pass of a host `.shader` whose unit includes the header, as the pass selector lists it. */
export type HostPassChoice = PassId & { name: string; label: string; fileCount: number };

type PassRef = { subShader: number; pass: number; startLine: number; endLine: number };

// Both pass discovery and full analysis depend on the paths tried during
// preprocessing. Publish the promise before any other request can start work.
class UnitCache<T> {
  private readonly entries = new Map<string, { dependencies: Set<string>; result: Promise<T | null>; cancel(): void }>();

  get(key: string, root: string, run: (dependencies: Set<string>, cancelled: () => boolean) => Promise<T | null>, limit = Infinity): Promise<T | null> {
    const cached = this.entries.get(key);
    if (cached) {
      this.entries.delete(key);
      this.entries.set(key, cached);
      return cached.result;
    }
    if (this.entries.size >= limit) this.entries.delete(this.entries.keys().next().value!);
    const dependencies = new Set([root]);
    let cancelled = false;
    const result = run(dependencies, () => cancelled);
    this.entries.set(key, { dependencies, result, cancel: () => { cancelled = true; } });
    const forget = () => {
      if (this.entries.get(key)?.result === result) this.entries.delete(key);
    };
    result.then((value) => { if (value === null) forget(); }, forget);
    return result;
  }

  invalidate(fileId: string): void {
    for (const [key, entry] of this.entries) {
      if (!entry.dependencies.has(fileId)) continue;
      entry.cancel();
      this.entries.delete(key);
    }
  }

  collectFiles(files: Set<string>): void {
    for (const { dependencies } of this.entries.values()) for (const id of dependencies) files.add(id);
  }
}

export class PackageUnits {
  private readonly analyzer: WorkspaceAnalyzer;
  private readonly maxEntries: number;
  private readonly cache = new UnitCache<UnitServices>();
  // A view can outlive its cache entry while it waits for the other passes.
  private readonly paths = new WeakMap<UnitServices, ReadonlySet<string>>();
  // Files of each host pass unit under no keywords, by `shader|subShader.pass`.
  private readonly passFiles = new UnitCache<string[]>();

  constructor(analyzer: WorkspaceAnalyzer, options: { maxEntries?: number } = {}) {
    this.analyzer = analyzer;
    this.maxEntries = options.maxEntries ?? 64;
  }

  invalidate(fileId: string): void {
    this.cache.invalidate(fileId);
    this.passFiles.invalidate(fileId);
  }

  releaseUnusedFiles(documents: Iterable<string>): void {
    const keep = new Set(documents);
    this.cache.collectFiles(keep);
    this.passFiles.collectFiles(keep);
    this.analyzer.retainFiles(keep);
  }

  dependenciesOf(unit: UnitServices): Iterable<string> {
    return this.paths.get(unit) ?? [];
  }

  analyze(fileId: string, keywords: readonly string[], pass?: PassId): Promise<UnitServices | null> {
    const key = `${fileId}|${pass ? `${pass.subShader}.${pass.pass}` : ""}|${keywords.join(",")}`;
    return this.cache.get(key, fileId, async (dependencies, cancelled) => {
      const result = await this.analyzer.analyze(fileId, 1, { keywords: [...keywords], pass, dependencies, cancelled });
      if (result) this.paths.set(result.services, dependencies);
      return result?.services ?? null;
    }, this.maxEntries);
  }

  /** Program passes of a .shader (each is its own translation unit). */
  async passes(fileId: string): Promise<PassRef[]> {
    const text = await this.analyzer.sourceText(fileId);
    if (text === null) return [];
    return parseShaderLab(new SourceFile(fileId, text)).subShaders.flatMap((sub) =>
      sub.passes.flatMap((pass) => (pass.program
        ? [{ subShader: sub.index, pass: pass.index, startLine: pass.program.startLine, endLine: pass.program.endLine }]
        : [])));
  }

  /**
   * Passes of `shader` whose unit includes the header, in source order. Which
   * files a pass includes is read under no keywords, as the index build reads
   * it to pick a header's default host.
   */
  async hostPasses(fileId: string, shader: string): Promise<HostPassChoice[]> {
    const text = await this.analyzer.sourceText(shader);
    if (text === null) return [];
    const file = new SourceFile(shader, text);
    const structure = parseShaderLab(file);
    const outline = new Map(shaderStructureOutline(file, structure).map((row) => [row.symbolId, row]));
    const choices: HostPassChoice[] = [];
    for (const sub of structure.subShaders) {
      for (const pass of sub.passes) {
        if (!pass.program) continue;
        const key = `${shader}|${sub.index}.${pass.index}`;
        const included = await this.passFiles.get(key, shader, (dependencies, cancelled) =>
          this.analyzer.unitFiles(shader, { keywords: [], pass: { subShader: sub.index, pass: pass.index }, dependencies, cancelled }), this.maxEntries);
        if (!included?.includes(fileId)) continue;
        const row = outline.get(`${shader}#pass:${sub.index}.${pass.index}`);
        const name = row?.name ?? pass.name ?? `Pass ${pass.index}`;
        choices.push({
          subShader: sub.index,
          pass: pass.index,
          name,
          label: passListLabel({ name, lightMode: pass.lightMode, subShader: sub.index }, structure.subShaders.length),
          fileCount: included.filter((id) => id !== shader && !id.startsWith("<unity>")).length,
        });
      }
    }
    return choices;
  }

  /** The pass of `host` the header is analyzed in: the chosen one, else (or when it does not include the header) the auto pass. */
  async hostPass(fileId: string, host: AnalysisHost): Promise<{ choices: HostPassChoice[]; auto: HostPassChoice | null; active: HostPassChoice | null }> {
    const choices = await this.hostPasses(fileId, host.shader);
    const auto = autoHostPass(host.shader, choices);
    const chosen = host.pass ? choices.find((c) => c.subShader === host.pass!.subShader && c.pass === host.pass!.pass) : undefined;
    return { choices, auto, active: chosen ?? auto };
  }

  private async hostUnit(fileId: string, host: AnalysisHost, keywords: readonly string[]): Promise<UnitServices | null> {
    const { active } = await this.hostPass(fileId, host);
    return active ? this.analyze(host.shader, keywords, active) : null;
  }

  /**
   * Every unit the file is analyzed in under `keywords` (sorted, unique). With
   * `line`, a .shader gives only the pass that owns it (`shaderLineOwners`,
   * under the view pass `host.pass`). With `host`, a header is analyzed in
   * that host's pass when one includes it. Empty for unknown contexts.
   */
  async unitsFor(fileId: string, context: PackageContext, keywords: readonly string[], line?: number, host?: AnalysisHost | null): Promise<UnitServices[]> {
    const done = (list: Array<UnitServices | null>) => list.filter((s): s is UnitServices => s !== null);
    if (context.kind === "host" && host) {
      const unit = await this.hostUnit(fileId, host, keywords);
      if (unit) return [unit];
    }
    if (context.kind === "host" && context.shader !== undefined) {
      return done([await this.analyze(context.shader, keywords, { subShader: context.subShader ?? 0, pass: context.pass ?? 0 })]);
    }
    if (context.kind === "standalone") return done([await this.analyze(fileId, keywords)]);
    if (context.kind === "own-passes") {
      let passes = await this.passes(fileId);
      const text = line !== undefined && passes.length > 0 ? await this.analyzer.sourceText(fileId) : null;
      if (line !== undefined && text !== null) {
        const owner = lineOwner(new SourceFile(fileId, text), line, host?.shader === fileId ? host.pass : null);
        passes = passes.filter((p) => passKey(p) === owner).slice(0, 1);
      }
      const units: Array<UnitServices | null> = [];
      for (const p of passes) units.push(await this.analyze(fileId, keywords, p));
      return done(units);
    }
    return [];
  }
}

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

/** A pass of a .shader its shared code can show as, as the pass selector lists it. */
export type ViewPassChoice = PassId & { label: string };

/**
 * The passes of a .shader its shared code can show as (those with a
 * program), the auto pass (`defaultViewPass`) and the one in use: `view`
 * when it is one of them, else the auto pass.
 */
export function shaderViewPass(file: SourceFile, view: PassId | null): { choices: ViewPassChoice[]; auto: PassId | null; active: PassId | null } {
  const structure = parseShaderLab(file);
  const outline = new Map(shaderStructureOutline(file, structure).map((row) => [row.symbolId, row]));
  const choices: ViewPassChoice[] = structure.subShaders.flatMap((sub) => sub.passes.filter((pass) => pass.program).map((pass) => {
    const name = outline.get(`${file.fileId}#pass:${sub.index}.${pass.index}`)?.name ?? pass.name ?? `Pass ${pass.index}`;
    return { subShader: sub.index, pass: pass.index, label: passListLabel({ name, lightMode: pass.lightMode, subShader: sub.index }, structure.subShaders.length) };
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
    shaderFileId: shader, subShaderIndex: c.subShader, passIndex: c.pass, passName: c.name, fileCount: c.fileCount, choice: c,
  })));
  const picked = defaultHost(new Map([["", hosts]]), "") as (HostPass & { choice: HostPassChoice }) | null;
  return picked ? { shader: picked.shaderFileId, choice: picked.choice } : null;
}
