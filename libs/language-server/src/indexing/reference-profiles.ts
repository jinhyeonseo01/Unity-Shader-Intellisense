import { conditionDependencies, lineConditions, linesWriting } from "@clerin/shader-engine/index/line-conditions";
import { overloadDependencies, renameLocationKey, renameSpellings } from "@clerin/shader-engine/language-service/rename";
import type { Location } from "@clerin/shader-engine/preprocess/preprocessor";
import { parseKeywordGroups, type KeywordGroup } from "@clerin/shader-engine/profile/build-profile";
import { parseShaderLab } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import { SourceFile } from "@clerin/shader-engine/text/source-file";
import { effectiveKeywords, passSegments, readPragmaFacts, splitProfileKeywords } from "@clerin/shader-engine/unit/unity-pass-unit";
import type { WorkspaceAnalyzer } from "@clerin/shader-engine/unit/workspace-analyzer";
import type { UnityProject } from "../protocol";
import type { ProjectIndex, ProjectIndexUnit } from "./project-index";

/** Analyses one search may run. A unit's own limit keeps the rest for others. */
export const MAX_SEARCH_ANALYSES = 512;
const MAX_UNIT_ANALYSES = 64;
const MAX_ALIASES = 32;

/** A unit with the files any of its variants can read. */
export type ReferenceUnit = {
  unit: ProjectIndexUnit;
  files: ReadonlySet<string>;
  /** An include here is a macro or leads to a file the index did not read: `files` can miss some. */
  open: boolean;
  /** Where these files write the name. */
  sites: ReadonlySet<string>;
};

/** Where a project writes a name, and which units and keywords can matter for it. */
export class ReferenceScope {
  readonly spellings = new Map<string, Location[]>();
  readonly units: readonly ReferenceUnit[];
  private readonly index: ProjectIndex;
  private readonly editable: (fileId: string) => boolean;
  private readonly sources = new Map<string, SourceFile>();
  // Lines that write the name or a macro that expands to it. Null: too many such macros to follow.
  private readonly lines: ReadonlyMap<string, ReadonlySet<number>> | null;
  // Macros that can make the name by pasting tokens, and those that expand to one of them.
  private readonly makers: ReadonlySet<string>;
  private readonly makerLines = new Map<string, ReadonlySet<number>>();

  constructor(index: ProjectIndex, name: string, editable: (fileId: string) => boolean) {
    this.index = index;
    this.editable = editable;
    const { inventory, sources } = index.observations;
    for (const id of new Set([...inventory.keys(), ...sources.keys()])) {
      const file = this.source(id);
      if (file) this.inspect(file, name);
    }
    const users = this.macroUsers();
    this.lines = this.linesOf(name, users);
    this.makers = this.makersOf(name, users);
    this.units = index.units.map((unit) => this.reach(unit));
  }

  inspect(file: SourceFile, name: string): void {
    if (this.spellings.has(file.fileId)) return;
    const sites = renameSpellings(file, name);
    if (sites.length) this.spellings.set(file.fileId, sites);
  }

  /**
   * The names that can decide whether the unit compiles a line that writes
   * the searched name, or in an editable file one that can make it by pasting
   * tokens. `overloads`: also those that can decide which overload a call
   * picks. Null: any name can.
   */
  conditions({ unit, files, open }: ReferenceUnit, overloads: ReturnType<typeof overloadDependencies> = null): ReadonlySet<string> | null {
    if (open || !this.lines) return null;
    const users = new Map<string, { file: SourceFile; line: number }[]>();
    for (const id of files) {
      const file = this.source(id);
      if (!file) return null;
      for (const { targetFileId, line } of this.index.files.get(id) ?? []) {
        if (targetFileId === null) continue;
        const lines = users.get(targetFileId) ?? [];
        lines.push({ file, line });
        users.set(targetFileId, lines);
      }
    }
    const names = new Set(overloads?.names);
    const reached = new Set<string>();
    for (const id of files) {
      const file = this.source(id)!;
      const lines = [...this.lines.get(id) ?? [], ...this.editable(id) ? this.linesMaking(id) : []];
      if (overloads) {
        for (const { fileId, start } of overloads.declared) if (fileId === id) lines.push(file.lineOf(start));
        // Another variant can declare one more function of a name an argument calls.
        const { functions } = lineConditions(file);
        for (const name of overloads.names) lines.push(...functions.get(name) ?? []);
        // Or a variable of the same name closer to the call.
        if (overloads.callers.has(id)) for (const name of lineConditions(file).all) names.add(name);
      }
      if (!lines.length) continue;
      reached.add(id);
      for (const line of lines) for (const name of lineConditions(file).at(line)) names.add(name);
    }
    for (const id of reached) {
      if (id === unit.fileId) continue;
      for (const { file, line } of users.get(id) ?? []) {
        reached.add(file.fileId);
        for (const name of lineConditions(file).at(line)) names.add(name);
      }
    }
    return conditionDependencies(names, [...files].map((id) => lineConditions(this.source(id)!)));
  }

  /** Whether an editable file pastes tokens, which can write the name without spelling it. */
  pastes({ files }: ReferenceUnit): boolean {
    return [...files].some((id) => this.editable(id) && this.source(id)?.text.includes("##"));
  }

  private linesMaking(id: string): ReadonlySet<number> {
    const known = this.makerLines.get(id);
    if (known) return known;
    const lines = linesWriting(this.source(id)!, this.makers);
    this.makerLines.set(id, lines);
    return lines;
  }

  /** Per name, the macros whose replacement lists write it. */
  private macroUsers(): Map<string, Set<string>> {
    const macros = new Map<string, Set<string>>();
    for (const id of this.index.files.keys()) {
      const file = this.source(id);
      if (!file) continue;
      for (const [macro, body] of lineConditions(file).bodies) for (const used of body) {
        const users = macros.get(used) ?? new Set<string>();
        users.add(macro);
        macros.set(used, users);
      }
    }
    return macros;
  }

  private makersOf(name: string, macros: ReadonlyMap<string, ReadonlySet<string>>): Set<string> {
    const makers = new Set<string>();
    for (const id of this.index.files.keys()) {
      const file = this.source(id);
      for (const [macro, made] of file ? lineConditions(file).pasted : []) if (made.some((pattern) => pattern.test(name))) makers.add(macro);
    }
    for (const maker of makers) for (const macro of macros.get(maker) ?? []) makers.add(macro);
    return makers;
  }

  private linesOf(name: string, macros: ReadonlyMap<string, ReadonlySet<string>>): Map<string, Set<number>> | null {
    const written = new Set([name]);
    for (const used of written) for (const macro of macros.get(used) ?? []) written.add(macro);
    if (written.size > MAX_ALIASES) return null;
    const lines = new Map<string, Set<number>>();
    for (const id of this.index.files.keys()) {
      const file = this.source(id);
      if (!file) continue;
      for (const spelling of written) for (const { start } of renameSpellings(file, spelling)) {
        const found = lines.get(id) ?? new Set<number>();
        found.add(file.lineOf(start));
        lines.set(id, found);
      }
    }
    return lines;
  }

  private source(id: string): SourceFile | null {
    const known = this.sources.get(id);
    if (known) return known;
    const { inventory, sources } = this.index.observations;
    const text = sources.get(id) ?? inventory.get(id);
    if (text === undefined || text === null) return null;
    const file = new SourceFile(id, text);
    this.sources.set(id, file);
    return file;
  }

  private reach(unit: ProjectIndexUnit): ReferenceUnit {
    // The unit's own files hold what no literal include names: Unity's
    // implicit includes, and macro includes of the indexed variant.
    const files = new Set([unit.fileId, ...unit.files.keys()].filter((id) => !id.startsWith("<unity>/")));
    const root = unit.pass && this.source(unit.fileId);
    const blocks = root && passSegments(root, parseShaderLab(root), unit.pass!.subShader, unit.pass!.pass);
    const compiled = (fileId: string, offset: number) => fileId !== unit.fileId || !blocks ||
      blocks.some(({ file, start = 0, end = Infinity }) => file.fileId === fileId && offset >= start && offset < end);
    let open = false;
    for (const id of files) {
      open ||= this.index.unmodeledIncludes.has(id);
      for (const { targetFileId, line } of this.index.files.get(id) ?? []) {
        // A literal that names no file leads nowhere in every variant.
        if (targetFileId === null || (root && id === unit.fileId && !compiled(id, root.lineStartOffset(line)))) continue;
        if (this.index.files.has(targetFileId)) files.add(targetFileId);
        else open = true;
      }
    }
    const sites = new Set<string>();
    for (const [id, locations] of this.spellings) {
      if (files.has(id)) for (const site of locations) if (compiled(id, site.start)) sites.add(renameLocationKey(site));
    }
    return { unit, files, open, sites };
  }
}

type Analysis = NonNullable<Awaited<ReturnType<WorkspaceAnalyzer["analyze"]>>>;
export type ReferenceProfile = {
  services: Analysis["services"];
  keywords: string[];
  /** Whether Unity compiles this combination: no group has two of its keywords on. */
  legal: boolean;
  /** An include of this variant could not be read. */
  missing: boolean;
};

/**
 * The keyword variants of one unit, from the project's own on, each a change
 * of one group from an earlier one. With `conditions`, a group none of them
 * names stays as the project has it.
 */
export class UnitProfiles {
  visited = 0;
  /** False once a variant could not be read whole. */
  complete = true;
  private conditions: ReadonlySet<string> | null;
  private readonly analyzer: WorkspaceAnalyzer;
  private readonly unit: ProjectIndexUnit;
  private readonly queue: string[][] = [];
  private held: { group: KeywordGroup; keywords: string[] }[] = [];
  private readonly seen = new Set<string>();
  private readonly groups: KeywordGroup[][] = [];

  constructor(analyzer: WorkspaceAnalyzer, unit: ProjectIndexUnit, conditions: ReadonlySet<string> | null) {
    this.analyzer = analyzer;
    this.unit = unit;
    this.conditions = conditions;
    this.enqueue(unit.keywords);
  }

  /** No variant is left to visit. */
  get finished(): boolean {
    return !this.queue.length;
  }

  get exhausted(): boolean {
    return this.finished || this.visited >= MAX_UNIT_ANALYSES;
  }

  /** Add to the conditions; the variants held back for one of these come too. */
  widen(names: ReadonlySet<string>): void {
    if (!this.conditions) return;
    this.conditions = new Set([...this.conditions, ...names]);
    const held = this.held;
    this.held = [];
    for (const { group, keywords } of held) {
      if (this.matters(group)) this.enqueue(keywords);
      else this.held.push({ group, keywords });
    }
  }

  /** How many variants the groups the first one declares make. */
  get size(): number {
    return (this.groups[0] ?? []).filter((group) => this.matters(group)).reduce((count, { options }) => count * options.length, 1);
  }

  /**
   * Whether single changes reach every legal variant: not when groups share a
   * keyword, or when another variant declares other groups.
   */
  get enumerable(): boolean {
    const shapes = this.groups.map((groups) => groups.filter((group) => this.matters(group)));
    const shape = (groups: KeywordGroup[]) => JSON.stringify(groups.map(({ id, options }) => [id, options]).sort());
    return shapes.every((groups) => {
      const options = groups.flatMap((group) => group.options.filter((option) => option !== "_"));
      return shape(groups) === shape(shapes[0]) && new Set(options).size === options.length;
    });
  }

  /** Analyze the next variant; null when it was cancelled. */
  async next(current: () => boolean): Promise<ReferenceProfile | null> {
    const keywords = this.queue.shift();
    if (!keywords) return null;
    this.visited++;
    const { unit } = this;
    const run = await this.analyzer.analyze(unit.fileId, 1, { keywords, pass: unit.pass ?? undefined, cancelled: () => !current() });
    if (!run || !current()) {
      this.complete = false;
      return null;
    }
    const { result } = run.services.unit;
    const profile = splitProfileKeywords(keywords, run.passName);
    const groups = parseKeywordGroups(result.pragmas).filter(({ kind }) => kind !== "dynamic_branch");
    this.groups.push(groups);
    const exclusive = (chosen: ReadonlySet<string>) => groups.every(({ options }) =>
      options.filter((name) => chosen.has(name)).length <= 1);
    const unityProgram = unit.pass || /\.(?:raytrace|urtshader)$/i.test(unit.fileId);
    const legal = exclusive(unityProgram
      ? effectiveKeywords(readPragmaFacts(result, undefined, profile.platform), profile.keywords) : new Set(profile.keywords));
    const missing = result.includes.some(({ targetFileId, skippedByGuard }) => !targetFileId || (!skippedByGuard && !result.files.has(targetFileId)));
    if (missing || !legal) this.complete = false;
    const selected = new Set(profile.keywords);
    for (const group of groups) {
      const { options } = group;
      const rest = keywords.filter((keyword) => !options.includes(keyword.split("@")[0]));
      for (const option of options) {
        const chosen = new Set([...selected].filter((keyword) => !options.includes(keyword)));
        if (option !== "_") chosen.add(option);
        if (!exclusive(chosen)) continue;
        const next = option === "_" ? rest : [...rest, option];
        if (this.matters(group)) this.enqueue(next);
        else this.held.push({ group, keywords: next });
      }
    }
    return { services: run.services, keywords, legal, missing };
  }

  private matters({ options }: KeywordGroup): boolean {
    const { conditions } = this;
    return !conditions || options.some((option) => conditions.has(option));
  }

  private enqueue(keywords: string[]): void {
    const key = JSON.stringify([...keywords].sort());
    if (this.seen.has(key)) return;
    this.seen.add(key);
    this.queue.push(keywords);
  }
}
