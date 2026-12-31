import { fileTokens } from "../lexer/lexer";
import { collectStaticIncludes, type StaticInclude } from "../index/static-includes";
import { parseKeywordGroups, type KeywordGroup } from "../profile/build-profile";
import type { UnitServices } from "../services/services";
import { isShaderFile, parseShaderLab } from "../shaderlab/shaderlab-parser";
import type { SourceFile } from "../text/source-file";
import { splitProfileKeywords } from "../unit/unity-pass-unit";

export function lineIsInactive(unit: UnitServices, fileId: string, line: number): boolean {
  return unit.unit.result.inactiveRanges.get(fileId)?.some((r) => line >= r.startLine && line <= r.endLine) ?? false;
}

/**
 * One branch of a conditional: the line of its directive (1-based), the lines
 * up to the directive that ends it, and the directives that decide it (`tests`,
 * on the lines `testLines`), with the earlier tests an #else or #elif depends on.
 */
export type Branch = { line: number; end: number; parent: Branch | null; tests: string[]; testLines: number[]; names: string[] };

const branchCache = new WeakMap<SourceFile, Branch[]>();

/** Every branch of the file, in source order. */
export function conditionalBranches(file: SourceFile): Branch[] {
  const cached = branchCache.get(file);
  if (cached) return cached;
  const branches: Branch[] = [];
  const open: Branch[] = [];
  const tokens = fileTokens(file);
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.kind !== "hash") continue;
    const start = i;
    const directive = tokens[i + 1]?.atLineStart ? "" : tokens[i + 1]?.text;
    while (i + 1 < tokens.length && !tokens[i + 1].atLineStart) i++;
    const opens = directive === "if" || directive === "ifdef" || directive === "ifndef";
    if (!opens && directive !== "elif" && directive !== "else" && directive !== "endif") continue;
    const line = file.lineOf(token.start);
    const before = opens ? undefined : open.pop();
    if (before) before.end = line;
    if (directive === "endif" || (!opens && !before)) continue;
    const branch: Branch = {
      line, end: file.lineCount, parent: open.at(-1) ?? null,
      tests: [...(before?.tests ?? []), file.text.slice(token.start, tokens[i].end)],
      testLines: [...(before?.testLines ?? []), line],
      names: [...(before?.names ?? []), ...tokens.slice(start + 2, i + 1).filter(({ kind }) => kind === "identifier").map(({ text }) => text)],
    };
    open.push(branch);
    branches.push(branch);
  }
  branchCache.set(file, branches);
  return branches;
}

/** Whether the branch has a line of its own. */
export const hasBody = (branch: Branch) => branch.end > branch.line + 1;

/** The innermost branch the line is in; the directive that ends a branch still belongs to it. */
export const branchAt = (file: SourceFile, line: number): Branch | null =>
  conditionalBranches(file).filter((branch) => branch.line < line && line <= branch.end).at(-1) ?? null;

/** The branches around and including this one, outermost first. */
export const enclosing = (branch: Branch | null): Branch[] => (branch ? [...enclosing(branch.parent), branch] : []);

/** A file, and the branches around the skipped includes that lead to it, outermost first; none for a file of the unit. */
export type ReachableFile = { file: SourceFile; gates: Branch[] };

const includeCache = new WeakMap<SourceFile, StaticInclude[]>();

/** The includes the unit skips in the file, each as what it would add. For a file the unit does not read, all of them. */
export function skippedIncludes(unit: UnitServices, { file, gates }: ReachableFile): { literal: string; line: number; angled: boolean; gates: Branch[] }[] {
  let includes = includeCache.get(file);
  if (!includes) includeCache.set(file, includes = collectStaticIncludes(file, () => null));
  const read = unit.unit.result.files.has(file.fileId);
  return includes.filter(({ line }) => !read || lineIsInactive(unit, file.fileId, line))
    .map(({ literal, line, angled }) => ({ literal, line, angled, gates: [...gates, ...conditionsAround(branchAt(file, line), file)] }));
}

/** A #define: where its name is, the branch it is in, what it stands for and the names in that. */
type MacroSource = { start: number; end: number; branch: Branch | null; parameters: boolean; value: string; body: string[] };

const macroCache = new WeakMap<SourceFile, Map<string, MacroSource[]>>();

/** Every #define of the file, by name. */
export function macroSources(file: SourceFile): Map<string, MacroSource[]> {
  const cached = macroCache.get(file);
  if (cached) return cached;
  const sources = new Map<string, MacroSource[]>();
  const tokens = fileTokens(file);
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].kind !== "hash") continue;
    const start = i;
    while (i + 1 < tokens.length && !tokens[i + 1].atLineStart) i++;
    const [, directive, name, ...body] = tokens.slice(start, i + 1);
    if (directive?.text !== "define" || !name) continue;
    const parameters = body[0]?.text === "(" && body[0].start === name.end;
    sources.set(name.text, [...sources.get(name.text) ?? [], {
      start: name.start, end: tokens[i].end, branch: branchAt(file, file.lineOf(name.start)), parameters,
      value: body.length ? file.text.slice(body[0].start, tokens[i].end) : "",
      body: body.filter(({ kind }) => kind === "identifier").map(({ text }) => text),
    }]);
  }
  macroCache.set(file, sources);
  return sources;
}

/** Whether the #define only stands in for one that came before: an `#ifndef` of its own name is around it. */
export function definesUnlessDefined({ branch }: Pick<MacroSource, "branch">, name: string): boolean {
  if (branch?.tests.length !== 1 || branch.names.filter((tested) => tested !== "defined").join() !== name) return false;
  return /^#\s*(?:ifndef\s|if\s*!\s*defined\b)/.test(branch.tests[0]);
}

/** The branches around and including this one, without an `#ifndef` that only keeps the file, or `name`, from being defined twice. */
function conditionsAround(branch: Branch | null, file: SourceFile, name?: string): Branch[] {
  const sources = macroSources(file);
  return enclosing(branch).filter((around) => {
    const [tested] = around.names;
    const guards = around.names.length === 1 && /^#\s*ifndef\b/.test(around.tests[0]) && around.tests.length === 1
      && (tested === name || sources.get(tested)?.some((source) => source.branch === around));
    return !guards;
  });
}

/** A place that defines a macro: the #define, and the branches that decide whether it is compiled, outermost first. */
export type MacroDefinition = MacroSource & { file: SourceFile; gates: Branch[] };

/** Where the files define the macro. */
export const macroDefinitions = (name: string, files: readonly ReachableFile[]): MacroDefinition[] =>
  files.flatMap(({ file, gates }) => (macroSources(file).get(name) ?? [])
    .map((source) => ({ ...source, file, gates: [...gates, ...conditionsAround(source.branch, file, name)] })));

/** Names with those that the macros among them depend on in the files, the nearest first. */
function withMacroSources(names: Iterable<string>, files: readonly ReachableFile[]): string[] {
  const found = new Set(names);
  // A Set visits what is added while it is iterated.
  for (const name of found) for (const { gates, body } of macroDefinitions(name, files)) for (const source of [...gates.flatMap((gate) => gate.names), ...body]) found.add(source);
  return [...found];
}

/** The names the branch depends on that nothing in the files defines. */
export function undefinedNames(unit: UnitServices, branch: Branch, files: readonly ReachableFile[]): string[] {
  const keywords = new Set(parseKeywordGroups(unit.unit.result.pragmas).flatMap(({ options }) => options));
  return withMacroSources(enclosing(branch).flatMap((around) => around.names), files)
    .filter((name) => name !== "defined" && !keywords.has(name) && !unit.unit.result.finalMacros.has(name) && !macroDefinitions(name, files).length);
}

/** The macro a conditional names at the offset. */
export function conditionNameAt(file: SourceFile, offset: number): string | null {
  const tokens = fileTokens(file);
  const at = tokens.findIndex((token) => token.start <= offset && offset <= token.end && token.kind === "identifier");
  let first = at;
  while (first > 0 && !tokens[first].atLineStart) first--;
  const tests = at > first + 1 && tokens[first].kind === "hash" && /^(if|ifdef|ifndef|elif)$/.test(tokens[first + 1].text);
  return tests && tokens[at].text !== "defined" ? tokens[at].text : null;
}

const INDENT = "    ";

/** The definitions of one file as an excerpt: the conditions around them once, and each #define below its own. */
export function definitionExcerpt(definitions: readonly MacroDefinition[]): string {
  const lines = new Map<string, string>();
  for (const { file, gates, start, end } of definitions) {
    gates.forEach(({ tests, testLines }, depth) => tests.forEach((test, i) => lines.set(`${depth}:${testLines[i]}`, INDENT.repeat(depth) + test)));
    const line = file.lineOf(start);
    lines.set(`define:${line}`, INDENT.repeat(gates.length) + file.text.slice(file.lineStartOffset(line), end).trim());
  }
  return [...lines.values()].join("\n");
}

/** The directives that decide whether the branch is compiled. */
export const branchCondition = (branch: Branch | null) => enclosing(branch).flatMap(({ tests }) => tests).join("\n");

/** The .shader the unit's pass is in. */
export function unitShader({ unit: { program, result } }: UnitServices): SourceFile | null {
  return (program && isShaderFile(program.fileId) && result.files.get(program.fileId)) || null;
}

/** The name of the unit's pass, which some environment keywords depend on. */
export function unitPassName(services: UnitServices): string | null {
  const pass = services.unit.program?.pass;
  const shader = unitShader(services);
  return (pass && shader && parseShaderLab(shader).subShaders[pass.subShader]?.passes[pass.pass]?.name) || null;
}

/** The keyword groups that the unit declares, each once. */
export function declaredGroups({ unit: { result } }: UnitServices): KeywordGroup[] {
  const groups = new Map<string, KeywordGroup>();
  for (const group of parseKeywordGroups(result.pragmas)) {
    const key = group.options.join(" ");
    if (group.options.some((option) => option !== "_") && !groups.has(key)) groups.set(key, group);
  }
  return [...groups.values()];
}

/** The chosen keywords once the added ones are on: they take the place of what else their groups had on. */
export function withKeywords({ unit: { result } }: UnitServices, selected: readonly string[], add: readonly string[]): string[] {
  const replaced = new Set(parseKeywordGroups(result.pragmas).filter(({ options }) => options.some((name) => add.includes(name))).flatMap(({ options }) => options));
  return [...selected.filter((token) => !replaced.has(token.split("@")[0])), ...add];
}

// Enough for a macro behind two conditions. Each pair preprocesses the pass once.
const MAX_MACRO_PAIRS = 24;

/**
 * The keywords to try for the branch: one that its conditions name or that a
 * macro they name depends on, two that they name, two from different conditions
 * around one #define of such a macro, then one more over `outer`, what compiles
 * the branch around it.
 */
export async function* branchKeywords(unit: UnitServices, branch: Branch, files: readonly ReachableFile[], selected: readonly string[],
  outer: () => Promise<string[] | null>): AsyncGenerator<string[]> {
  const names = new Set(enclosing(branch).flatMap((around) => around.names));
  const chosen = new Set(splitProfileKeywords(selected, unitPassName(unit)).keywords);
  const groups = parseKeywordGroups(unit.unit.result.pragmas).filter((group) => group.kind !== "dynamic_branch");
  const declared = new Set(groups.flatMap((group) => group.options));
  const untried = (from: Iterable<string>) => [...from].filter((name) => declared.has(name) && !chosen.has(name));
  const candidates = untried(names).sort();
  const reached = withMacroSources(names, files);
  const singles = [...candidates, ...untried(reached).filter((name) => !names.has(name))];
  // One option of a group is on at a time. What leaves the chosen options alone comes first.
  const valid = (add: readonly string[]) => groups.every(({ options }) => options.filter((name) => add.includes(name)).length <= 1);
  const replaces = (name: string) => groups.some(({ options }) => options.includes(name) && options.some((option) => chosen.has(option)));
  for (const name of [...singles.filter((single) => !replaces(single)), ...singles.filter(replaces)]) yield [name];
  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      const pair = [candidates[i], candidates[j]];
      if (valid(pair)) yield pair;
    }
  }
  const pairs = new Map<string, string[]>();
  for (const { gates } of reached.flatMap((name) => macroDefinitions(name, files))) {
    if (pairs.size >= MAX_MACRO_PAIRS) break;
    const needs = gates.map((gate) => untried(withMacroSources(gate.names, files)));
    needs.forEach((first, i) => needs.slice(i + 1).forEach((second) => {
      for (const one of first) for (const other of second) if (one !== other && valid([one, other])) pairs.set([one, other].sort().join(" "), [one, other].sort());
    }));
  }
  yield* [...pairs.values()].slice(0, MAX_MACRO_PAIRS);
  const around = await outer();
  if (around?.length) for (const name of singles) if (valid([...around, name])) yield [...around, name].sort();
}

/**
 * What decides which branches of the file are compiled, but for the files it
 * includes: its directives and, in a .shader, the passes around them. Typing
 * between the directives leaves it the same.
 */
export function directiveOutline(file: SourceFile): string {
  const tokens = fileTokens(file);
  const directives: string[] = [];
  const starts: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].kind !== "hash") continue;
    const { start } = tokens[i];
    while (i + 1 < tokens.length && !tokens[i + 1].atLineStart) i++;
    starts.push(start);
    directives.push(file.text.slice(start, tokens[i].end));
  }
  const passes = !isShaderFile(file.fileId) ? [] : parseShaderLab(file).subShaders.flatMap((sub) => sub.passes.map(({ name, program }) =>
    [sub.index, name, program && starts.findIndex((start) => file.lineOf(start) >= program.startLine)].join(":")));
  return [...passes, ...directives].join("\n");
}
