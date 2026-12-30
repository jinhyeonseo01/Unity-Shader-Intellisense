// Analyzes a saved shader, or the passes that include a saved header, under
// other keywords than those shown: what the project's materials turn on first,
// then a new material's and those with one keyword changed. The rest of the
// combinations are never analyzed, and the report says how many were.
import { getHeapStatistics } from "node:v8";
import { conditionDependencies, lineConditions } from "@clerin/shader-engine/index/line-conditions";
import { addUnitDiagnostics, type Diagnostic } from "@clerin/shader-engine/language-service/diagnostics";
import { parseKeywordGroups, type KeywordGroup } from "@clerin/shader-engine/profile/build-profile";
import { programStages, variantStages } from "@clerin/shader-engine/profile/variant-count";
import { layeredKeywords } from "@clerin/shader-engine/profile/keyword-layers";
import { isShaderFile, parseShaderLab } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import { isWholeFileProgram, wholeFilePasses } from "@clerin/shader-engine/unit/file-unit";
import { shaderViewPass } from "@clerin/shader-engine/unit/package-units";
import { effectiveKeywords, passKey, splitProfileKeywords, type PassId } from "@clerin/shader-engine/unit/unity-pass-unit";
import type { BuiltPass } from "../project/build-variants";
import type { UnityProject, VariantCombination, VariantCount, VariantGroup, VariantLimit, VariantPass } from "../protocol";
import type { IndexedHost, ProjectIndex } from "./project-index";
import { materialChain, shaderMaterials } from "./project-materials";
import { TrialSources } from "./trial-sources";

/** The profile tokens of a shader: under its preview, under a new material, and of its environment alone. */
export type VariantTokens = { shown: string[]; initial: string[]; environment: string[] };

export type VariantBudget = {
  /** Time spent on analyses, without the waits for other work. */
  ms: number;
  analyses: number;
  /** The share of the worker's heap that can be in use. */
  heap: number;
};

export type VariantQuery = {
  kind: "variants";
  /** The saved file. */
  fileId: string;
  /** The passes that can include a header, the one it is shown in first. */
  hosts: readonly IndexedHost[];
  /** By file id: the saved file's own, or those of the hosts. */
  tokens: ReadonlyMap<string, VariantTokens>;
  openDocuments: ReadonlyMap<string, string>;
  /** Without it only what is shown and the materials' keywords are checked. */
  samples: boolean;
  budget?: Partial<VariantBudget>;
};

export type VariantFinding = {
  fileId: string;
  found: Diagnostic;
  shader: string;
  pass: string | null;
  /** The pass's line in the shader. */
  line: number | null;
  /** What the combination it was found with changes from the pass's shown one; the pragma that declares each keyword. */
  changes: { keyword: string; on: boolean; pragma: { fileId: string; line: number } | null }[];
  /** The pass's keywords in that combination. */
  keywords: string[];
  /** A material with that combination. */
  material: string | null;
};

type FileDiagnostic = { fileId: string; found: Diagnostic };
/** `line`s are one-based here, as in the engine. */
export type CheckedPass = Omit<VariantPass, "uri" | "groups" | "combinations" | "compilable" | "unity" | "built"> & {
  combinations: VariantCombination[];
  id: PassId | null;
  name: string | null;
  /** What a build calls it, if that tells it from the others. */
  buildName: BuiltPass | null;
  groups: (Omit<VariantGroup, "uri"> & Pick<KeywordGroup, "stage">)[];
};

export type VariantResult = VariantCount & {
  findings: VariantFinding[];
  checkedPasses: CheckedPass[];
  /** What the combinations of the passes have, each once. */
  problems: FileDiagnostic[];
  /** Every file an analysis read. */
  files: string[];
};

const VARIANT_BUDGET: VariantBudget = { ms: 10_000, analyses: 256, heap: 0.7 };
const MAX_CACHED = 512;
/** The materials told of one combination. */
const MAX_MATERIALS = 20;

type Analysis = {
  files: ReadonlySet<string>;
  groups: KeywordGroup[];
  stages: string[];
  uncounted: string[];
  /** The names that can decide what the project's own files compile. */
  conditions: ReadonlySet<string>;
  diagnostics: FileDiagnostic[];
};
type Combination = { on: ReadonlySet<string>; tokens: string[]; analysis: Analysis; source: VariantCombination["source"] };
/** One set of keywords that materials have. */
type MaterialSet = { tokens: string[]; paths: string[] };

/** One project's trial analyses under other keywords, each kept until a file it read changes. */
class VariantAnalyses {
  readonly sources: TrialSources;
  private readonly kept = new Map<string, Analysis>();

  constructor(project: UnityProject, platform: NodeJS.Platform) {
    this.sources = new TrialSources(project, platform, { yieldAnalysis: () => rest(), changed: (fileId) => this.forget(fileId) });
  }

  editable(fileId: string): boolean {
    const { files } = this.sources;
    return files.pathOf(fileId) !== null && !files.readOnly(fileId);
  }

  known(unit: VariantUnit, tokens: string[]): Analysis | undefined {
    return this.kept.get(this.key(unit, tokens));
  }

  async analyze(unit: VariantUnit, tokens: string[], current: () => boolean): Promise<Analysis | null> {
    const { analyzer } = this.sources;
    const run = await analyzer.analyze(unit.shader, 1, { keywords: tokens, pass: unit.pass ?? undefined, cancelled: () => !current() });
    if (!run || !current()) return null;
    const { result } = run.services.unit;
    const files = new Set(result.files.keys());
    const own = [...files].filter((id) => this.editable(id));
    const diagnostics: Analysis["diagnostics"] = [];
    for (const fileId of own) {
      const found: Diagnostic[] = [];
      addUnitDiagnostics(run.services, fileId, found, new Set());
      diagnostics.push(...found.map((item) => ({ fileId, found: item })));
    }
    const conditions = [...result.files.values()].map(lineConditions);
    const written = own.flatMap((id) => [...lineConditions(result.files.get(id)!).all]);
    const analysis = { files, diagnostics, ...programStages(result.pragmas),
      groups: parseKeywordGroups(result.pragmas).filter(({ kind }) => kind !== "dynamic_branch"),
      conditions: conditionDependencies(written, conditions) };
    if (this.kept.size >= MAX_CACHED) this.kept.delete(this.kept.keys().next().value!);
    this.kept.set(this.key(unit, tokens), analysis);
    return analysis;
  }

  private key({ shader, pass }: VariantUnit, tokens: string[]): string {
    return JSON.stringify([shader, pass?.subShader, pass?.pass, [...tokens].sort()]);
  }

  private forget(fileId: string): void {
    const readers = [...this.kept].filter(([, { files }]) => files.has(fileId));
    // A file nothing read can still be new, and be found where another was.
    if (!readers.length) this.kept.clear();
    for (const [key] of readers) this.kept.delete(key);
  }
}

type VariantUnit = { shader: string; pass: PassId | null; passName: string | null; buildName: BuiltPass | null; label: string | null; line: number | null };

/** The combinations of one pass, each once, as its keyword groups tell them apart. */
class UnitCombinations {
  readonly unit: VariantUnit;
  readonly tokens: VariantTokens;
  readonly checked = new Map<string, Combination>();
  /** Combinations the budget had no room for. */
  readonly skipped = new Set<string>();
  /** Null until the first analysis. */
  groups: Map<string, KeywordGroup> | null = null;
  shown: Combination | null = null;
  materials: readonly MaterialSet[] = [];

  constructor(unit: VariantUnit, tokens: VariantTokens) {
    this.unit = unit;
    this.tokens = tokens;
  }

  /** The keywords Unity compiles the pass with, of those it declares. */
  on(tokens: readonly string[]): Set<string> {
    const { keywords } = splitProfileKeywords(tokens, this.unit.passName);
    const keywordGroups = [...this.groups?.values() ?? []];
    const declared = new Set(keywordGroups.flatMap(({ options }) => options));
    const program = isShaderFile(this.unit.shader) || isWholeFileProgram(this.unit.shader);
    const on = program ? effectiveKeywords({ keywordGroups }, keywords) : keywords;
    return new Set([...on].filter((keyword) => keyword !== "_" && declared.has(keyword)).sort());
  }

  key(tokens: readonly string[]): string {
    return [...this.on(tokens)].join(" ");
  }

  add(combination: Omit<Combination, "on">): Combination {
    const known = this.groups?.size ?? 0;
    this.groups ??= new Map();
    for (const group of combination.analysis.groups) this.groups.set(group.id, group);
    if (this.checked.size && this.groups.size > known) {
      // This one declares more keywords, by which earlier ones can differ.
      const before = [...this.checked.values()];
      this.checked.clear();
      for (const item of before) this.checked.set(this.key(item.tokens), { ...item, on: this.on(item.tokens) });
    }
    const added = { ...combination, on: this.on(combination.tokens) };
    this.checked.set(this.key(added.tokens), added);
    return added;
  }

  /** The materials of each combination, by its key. Empty for a pass that was not reached. */
  readonly materialPaths = (): Map<string, string[]> => {
    const paths = new Map<string, string[]>();
    if (this.groups) for (const { tokens, paths: of } of this.materials) {
      const key = this.key(tokens);
      paths.set(key, [...paths.get(key) ?? [], ...of]);
    }
    return paths;
  };

  /** A new material's keywords with one group changed: first the groups that decide what the project's own files compile. */
  *samples(): Generator<string[]> {
    const base = this.tokens.initial;
    const conditions = new Set([...this.checked.values()].flatMap(({ analysis }) => [...analysis.conditions]));
    const matters = ({ options }: KeywordGroup) => options.some((option) => conditions.has(option));
    const groups = [...this.groups?.values() ?? []];
    for (const group of [...groups.filter(matters), ...groups.filter((item) => !matters(item))]) {
      const others = base.filter((token) => !group.options.includes(token.split("@")[0]));
      for (const option of group.options) {
        const tokens = option === "_" ? others : [...others, option];
        const on = this.on(tokens);
        // Unity compiles no such combination when another group has the keyword too.
        if (option === "_" ? group.options.some((name) => on.has(name)) : !on.has(option)) continue;
        yield tokens;
      }
    }
  }
}

// Only the project whose shader was saved last keeps its analyses.
let analyses: VariantAnalyses | undefined;
let last: Promise<unknown> = Promise.resolve();
let rest: () => Promise<void> = async () => undefined;

/** A file changed on disk: the next check reads it again. */
export function variantSourceChanged(root: string, fileId: string): void {
  if (analyses?.sources.project.root === root) analyses.sources.diskChanged(fileId);
}

/** Checks share their sources, so they run one after another. `yieldCheck` lets everything else go first. */
export function checkVariants(index: ProjectIndex, project: UnityProject, platform: NodeJS.Platform, query: VariantQuery,
  current: () => boolean, yieldCheck: () => Promise<void>,
): Promise<VariantResult | null> {
  const run = last.then(() => check(index, project, platform, query, current, yieldCheck));
  last = run.catch(() => undefined);
  return run;
}

async function check(index: ProjectIndex, project: UnityProject, platform: NodeJS.Platform, query: VariantQuery,
  current: () => boolean, yieldCheck: () => Promise<void>,
): Promise<VariantResult | null> {
  if (!current()) return null;
  if (analyses?.sources.project.root !== project.root) analyses = new VariantAnalyses(project, platform);
  const trials = analyses;
  trials.sources.open(query.openDocuments);
  const budget = { ...VARIANT_BUDGET, ...query.budget };
  const spent = { ms: 0, analyses: 0 };
  let limit: VariantLimit | null = null;
  rest = async () => {
    const from = performance.now();
    await yieldCheck();
    spent.ms -= performance.now() - from;
  };
  const overBudget = (): VariantLimit | null => {
    if (spent.analyses >= budget.analyses) return "analyses";
    if (spent.ms >= budget.ms) return "time";
    const { used_heap_size, heap_size_limit } = getHeapStatistics();
    return used_heap_size > heap_size_limit * budget.heap ? "memory" : null;
  };

  const units = await variantUnits(trials, query);
  const attempt = async (unit: UnitCombinations, tokens: string[], source: Combination["source"]) => {
    const key = unit.groups && unit.key(tokens);
    if (key !== null && unit.checked.has(key)) return;
    let analysis = trials.known(unit.unit, tokens);
    if (!analysis) {
      limit ??= overBudget();
      if (limit) {
        if (key !== null) unit.skipped.add(key);
        return;
      }
      const from = performance.now();
      analysis = await trials.analyze(unit.unit, tokens, current) ?? undefined;
      spent.ms += performance.now() - from;
      spent.analyses++;
      if (!analysis) return;
    }
    const added = unit.add({ tokens, analysis, source });
    if (source === "shown") unit.shown = added;
  };

  for (const unit of units) if (current()) await attempt(unit, unit.tokens.shown, "shown");
  const materials = { known: 0, unknown: 0, complete: true };
  const ofShader = new Map<string, MaterialSet[]>();
  for (const unit of units) {
    const { shader } = unit.unit;
    let found = ofShader.get(shader);
    if (!found) ofShader.set(shader, found = materialTokens(index, shader, unit.tokens.environment, materials));
    unit.materials = found;
    for (const { tokens } of found) if (current()) await attempt(unit, tokens, "material");
  }
  for (const unit of units) if (current()) await attempt(unit, unit.tokens.initial, "initial");
  if (query.samples) {
    // One of each pass before a second one of any.
    const left = new Set(units.map((unit) => ({ unit, samples: unit.samples() })));
    while (left.size && current()) {
      for (const item of left) {
        const next = item.samples.next();
        if (next.done) left.delete(item);
        else if (current()) await attempt(item.unit, next.value, "sample");
      }
    }
  }
  if (!current()) return null;

  const reached = units.filter(({ checked }) => checked.size);
  const count = (of: (unit: UnitCombinations) => number) => units.reduce((sum, unit) => sum + of(unit), 0);
  const checked = count((unit) => unit.checked.size);
  return {
    checked, total: checked + count((unit) => [...unit.skipped].filter((key) => !unit.checked.has(key)).length),
    passes: reached.length, totalPasses: units.length, limit, materials,
    findings: findings(reached, query.fileId), ...passReports(units, query.fileId),
    files: [...new Set(reached.flatMap((unit) => [...unit.checked.values()].flatMap(({ analysis }) => [...analysis.files])))],
  };
}

async function variantUnits(trials: VariantAnalyses, { fileId, hosts, tokens }: VariantQuery): Promise<UnitCombinations[]> {
  const units: UnitCombinations[] = [];
  const add = async (shader: string, wanted: PassId | null) => {
    const own = tokens.get(shader);
    if (!own) return;
    const file = await trials.sources.analyzer.sourceFile(shader);
    if (!isShaderFile(shader)) {
      const passes = !file ? [] : isWholeFileProgram(shader) ? wholeFilePasses(file) : [null];
      const kernels = file ? shaderViewPass(file, null).choices : [];
      for (const pass of wanted ? passes.filter((each) => each && passKey(each) === passKey(wanted)) : passes) {
        const kernel = pass && kernels.find((choice) => passKey(choice) === passKey(pass));
        units.push(new UnitCombinations({ shader, pass, passName: null, buildName: null, label: kernel?.label ?? null, line: kernel?.lines[0] ?? null }, own));
      }
      return;
    }
    const choices = file ? shaderViewPass(file, null).choices : [];
    const named = file && parseShaderLab(file).name;
    for (const { subShader, pass, passName, label, lines } of choices) {
      if (wanted && (wanted.subShader !== subShader || wanted.pass !== pass)) continue;
      const alone = !passName || choices.filter((other) => other.subShader === subShader && other.passName?.toLowerCase() === passName.toLowerCase()).length === 1;
      const buildName = named && alone ? { shader: named, subShader, pass: passName || `Pass ${pass}` } : null;
      units.push(new UnitCombinations({ shader, pass: { subShader, pass }, passName, buildName, label, line: lines[0] }, own));
    }
  };
  if (hosts.length) for (const { shader, pass } of hosts) await add(shader, pass);
  else await add(fileId, null);
  return units;
}

/** The keywords of each material of the shader, each set once. Counts the materials, with those whose keywords are not known. */
function materialTokens(index: ProjectIndex, shader: string, environment: string[], counts: VariantCount["materials"]) {
  const sets = new Map<string, MaterialSet>();
  if (!isShaderFile(shader)) return [];
  const { materials, complete } = shaderMaterials(index.materials, shader);
  counts.complete &&= complete;
  for (const { guid, fileId, path } of materials) {
    const found = materialChain(index.materials, guid, fileId);
    if (found.status !== "resolved") {
      counts.unknown++;
      continue;
    }
    counts.known++;
    const tokens = layeredKeywords({ environment, material: found.keywords, selections: [] });
    const key = tokens.join(" ");
    const known = sets.get(key);
    if (known) known.paths.push(path);
    else sets.set(key, { tokens, paths: [path] });
  }
  return [...sets.values()];
}

/** What was checked of each pass, with the problems each combination has. */
function passReports(units: readonly UnitCombinations[], saved: string): Pick<VariantResult, "checkedPasses" | "problems"> {
  const problems = new Map<string, { at: number; item: FileDiagnostic }>();
  const checkedPasses = units.map((unit): CheckedPass => {
    const { unit: { shader, pass: id, passName: name, buildName, label, line }, checked, skipped } = unit;
    const groups = [...unit.groups?.values() ?? []];
    const analyses = [...checked.values()].map(({ analysis }) => analysis);
    const paths = unit.materialPaths();
    const combinations = [...checked].map(([key, { on, source, analysis }]): VariantCombination => {
      const found = analysis.files.has(saved) ? analysis.diagnostics : [];
      const at = found.map((item) => {
        const same = JSON.stringify([item.fileId, diagnosticKey(item.found)]);
        const known = problems.get(same) ?? { at: problems.size, item };
        problems.set(same, known);
        return known.at;
      });
      const materials = paths.get(key) ?? [];
      return { source, keywords: [...on], materials: materials.slice(0, MAX_MATERIALS), materialCount: materials.length, problems: [...new Set(at)] };
    });
    return {
      shader, id, name, buildName, pass: label, line, combinations, observed: paths.size, skipped: [...skipped].filter((key) => !checked.has(key)).length,
      groups: groups.map(({ directive, options, fileId, line: declared, stage }) => ({ directive, options, fileId, line: declared, stage })),
      uncounted: [...new Set(analyses.flatMap(({ uncounted }) => uncounted))].filter((name) => !groups.some(({ directive }) => directive === name)),
      stages: !checked.size ? [] : variantStages(groups, [...new Set(analyses.flatMap(({ stages }) => stages))], [unit.on([]), ...unit.materials.map(({ tokens }) => unit.on(tokens))])
        .map(({ stage, declared, estimate }) => ({ stage, declared: String(declared), estimate: String(estimate) })),
    };
  });
  return { checkedPasses, problems: [...problems.values()].map(({ item }) => item) };
}

/** Every diagnostic once, with the combination nearest to what its pass is shown under. */
function findings(units: readonly UnitCombinations[], saved: string): VariantFinding[] {
  const nearest = new Map<string, VariantFinding>();
  for (const { unit, checked, shown, groups, materialPaths } of units) {
    const paths = materialPaths();
    for (const [combination, { on, analysis }] of checked) {
      const material = paths.get(combination)?.[0] ?? null;
      if (!analysis.files.has(saved) || !analysis.diagnostics.length) continue;
      const changes = keywordChanges(shown?.on ?? new Set(), on, [...groups?.values() ?? []]);
      for (const { fileId, found } of analysis.diagnostics) {
        const key = JSON.stringify([fileId, diagnosticKey(found)]);
        const known = nearest.get(key);
        if (known && (known.changes.length < changes.length || (known.changes.length === changes.length && (known.material !== null || material === null)))) continue;
        nearest.set(key, { fileId, found, shader: unit.shader, pass: unit.label, line: unit.line, changes, keywords: [...on], material });
      }
    }
  }
  return [...nearest.values()];
}

/** What makes two diagnostics of a file the same one. */
export const diagnosticKey = ({ code, line, col, endLine, endCol, message }: Diagnostic) => JSON.stringify([code, line, col, endLine, endCol, message]);

function keywordChanges(shown: ReadonlySet<string>, on: ReadonlySet<string>, groups: readonly KeywordGroup[]): VariantFinding["changes"] {
  const declaredIn = (keyword: string) => groups.find(({ options }) => options.includes(keyword));
  const pragma = (keyword: string) => {
    const group = declaredIn(keyword);
    return group ? { fileId: group.fileId, line: group.line } : null;
  };
  const added = [...on].filter((keyword) => !shown.has(keyword));
  // Another keyword of its group says that it is off.
  const removed = [...shown].filter((keyword) => !on.has(keyword) && !declaredIn(keyword)?.options.some((option) => added.includes(option)));
  return [...added.map((keyword) => ({ keyword, on: true, pragma: pragma(keyword) })), ...removed.map((keyword) => ({ keyword, on: false, pragma: pragma(keyword) }))];
}
