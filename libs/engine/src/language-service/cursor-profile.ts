import { fileTokens } from "../lexer/lexer";
import { parseKeywordGroups } from "../profile/build-profile";
import type { UnitServices } from "../services/services";
import { parseShaderLab } from "../shaderlab/shaderlab-parser";
import type { SourceFile } from "../text/source-file";
import { splitProfileKeywords } from "../unit/unity-pass-unit";

export function lineIsInactive(unit: UnitServices, fileId: string, line: number): boolean {
  return unit.unit.result.inactiveRanges.get(fileId)?.some((r) => line >= r.startLine && line <= r.endLine) ?? false;
}

/**
 * One branch of a conditional: the line of its directive (1-based), the lines
 * up to the directive that ends it, and the directives that decide it, with
 * the earlier tests an #else or #elif depends on.
 */
export type Branch = { line: number; end: number; parent: Branch | null; tests: string[]; names: string[] };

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
const enclosing = (branch: Branch | null): Branch[] => (branch ? [...enclosing(branch.parent), branch] : []);

const macroCache = new WeakMap<SourceFile, Map<string, string[]>>();

/** The macros the file defines, each with the names its definitions depend on: those around the #define and in its body. */
function macroSources(file: SourceFile): Map<string, string[]> {
  const cached = macroCache.get(file);
  if (cached) return cached;
  const sources = new Map<string, string[]>();
  const tokens = fileTokens(file);
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].kind !== "hash") continue;
    const start = i;
    while (i + 1 < tokens.length && !tokens[i + 1].atLineStart) i++;
    const [, directive, name, ...body] = tokens.slice(start, i + 1);
    if (directive?.text !== "define" || !name) continue;
    const names = [...enclosing(branchAt(file, file.lineOf(name.start))).flatMap((branch) => branch.names),
      ...body.filter(({ kind }) => kind === "identifier").map(({ text }) => text)];
    if (names.length) sources.set(name.text, [...sources.get(name.text) ?? [], ...names]);
  }
  macroCache.set(file, sources);
  return sources;
}

/** Names with those that the macros among them depend on in the unit's files, the nearest first. */
function withMacroSources(names: Iterable<string>, files: Iterable<SourceFile>): string[] {
  const sources = [...files].map(macroSources);
  const found = new Set(names);
  // A Set visits what is added while it is iterated.
  for (const name of found) for (const defined of sources) for (const source of defined.get(name) ?? []) found.add(source);
  return [...found];
}

/** The directives that decide whether the branch is compiled. */
export const branchCondition = (branch: Branch | null) => enclosing(branch).flatMap(({ tests }) => tests).join("\n");

/** The .shader the unit's pass is in. */
export function unitShader({ unit: { pass, result } }: UnitServices): SourceFile | null {
  return (pass && [...result.files.values()].find((source) => source.fileId.endsWith(".shader"))) ?? null;
}

/** The name of the unit's pass, which some environment keywords depend on. */
export function unitPassName(services: UnitServices): string | null {
  const { pass } = services.unit;
  const shader = unitShader(services);
  return (pass && shader && parseShaderLab(shader).subShaders[pass.subShader]?.passes[pass.pass]?.name) || null;
}

/** The chosen keywords once the added ones are on: they take the place of what else their groups had on. */
export function withKeywords({ unit: { result } }: UnitServices, selected: readonly string[], add: readonly string[]): string[] {
  const replaced = new Set(parseKeywordGroups(result.pragmas).filter(({ options }) => options.some((name) => add.includes(name))).flatMap(({ options }) => options));
  return [...selected.filter((token) => !replaced.has(token.split("@")[0])), ...add];
}

/**
 * The keywords to try for the branch: one that its conditions name or that a
 * macro they name depends on, two that they name, then one more over `outer`,
 * what compiles the branch around it.
 */
export async function* branchKeywords(unit: UnitServices, branch: Branch, selected: readonly string[], outer: () => Promise<string[] | null>): AsyncGenerator<string[]> {
  const names = new Set(enclosing(branch).flatMap((around) => around.names));
  const chosen = new Set(splitProfileKeywords(selected, unitPassName(unit)).keywords);
  const groups = parseKeywordGroups(unit.unit.result.pragmas).filter((group) => group.kind !== "dynamic_branch");
  const declared = new Set(groups.flatMap((group) => group.options));
  const untried = (from: Iterable<string>) => [...from].filter((name) => declared.has(name) && !chosen.has(name));
  const candidates = untried(names).sort();
  const singles = [...candidates, ...untried(withMacroSources(names, unit.unit.result.files.values())).filter((name) => !names.has(name))];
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
  const passes = !file.fileId.endsWith(".shader") ? [] : parseShaderLab(file).subShaders.flatMap((sub) => sub.passes.map(({ name, program }) =>
    [sub.index, name, program && starts.findIndex((start) => file.lineOf(start) >= program.startLine)].join(":")));
  return [...passes, ...directives].join("\n");
}
