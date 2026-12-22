// Which macro names decide what the lines of a file compile to, read from the
// text of every branch. A search for the uses of a name needs only the keyword
// variants that can reveal or hide one: those that reach, through the macros
// a condition tests, the lines where the name is written.
import type { SourceFile } from "../text/source-file";
import { codeLines } from "../text/code-lines";
import { keywordSitesOfPragmaLine } from "../profile/macro-declarations";
import { SHADER_TARGET_DEFINES, SHADER_TARGET_KEYWORDS } from "../unit/unity-pass-unit";

type Names = ReadonlySet<string>;

export type LineConditions = {
  /** The names of every condition in the file. */
  all: Names;
  /** The names of the conditions around a 1-based line, with those of the earlier branches. */
  at(line: number): Names;
  /** Per macro or keyword name, the names its definitions here depend on. */
  definitions: ReadonlyMap<string, Names>;
  /** Per macro, the names its replacement lists here write. */
  bodies: ReadonlyMap<string, Names>;
  /** Per name, the 1-based lines that look like a declaration of a function of that name. */
  functions: ReadonlyMap<string, readonly number[]>;
  /** Per macro that pastes tokens (`##`), the names it can make. */
  pasted: ReadonlyMap<string, readonly RegExp[]>;
};

const CONDITION_RE = /^\s*#\s*(if|ifdef|ifndef|elif|else|endif)\b(.*)$/;
const DEFINITION_RE = /^\s*#\s*(?:define|undef)\s+([A-Za-z_]\w*)(.*)$/;
const FUNCTION_RE = /\b(?!return\b|else\b)\w+\s+([A-Za-z_]\w*)\s*\(/g;
const PASTE_RE = /\w+(?:\s*##\s*\w+)+/g;
const NAME_RE = /[A-Za-z_]\w*/g;
const NONE: Names = new Set();
const cache = new WeakMap<SourceFile, LineConditions>();

export function lineConditions(file: SourceFile): LineConditions {
  const known = cache.get(file);
  if (known) return known;
  const all = new Set<string>();
  const definitions = new Map<string, Set<string>>();
  const bodies = new Map<string, Set<string>>();
  const functions = new Map<string, number[]>();
  const pasted = new Map<string, RegExp[]>();
  const lines: Names[] = [];
  const around: Names[] = [];
  let names = NONE;
  const add = (table: Map<string, Set<string>>, name: string, on: Iterable<string>) => {
    const found = table.get(name) ?? new Set<string>();
    for (const dependency of on) found.add(dependency);
    table.set(name, found);
  };
  const code = codeLines(file.text);
  for (let i = 0; i < code.length; i++) {
    lines[i] = names;
    if (!/^\s*#/.test(code[i])) {
      for (const [, name] of code[i].matchAll(FUNCTION_RE)) functions.set(name, [...functions.get(name) ?? [], i + 1]);
      continue;
    }
    const first = i;
    let text = code[i];
    while (/\\\s*$/.test(text) && i + 1 < code.length) {
      text = text.replace(/\\\s*$/, " ") + code[++i];
      lines[i] = names;
    }
    const condition = CONDITION_RE.exec(text);
    if (condition) {
      const [, directive, tested] = condition;
      if (directive === "endif") {
        names = around.pop() ?? NONE;
        continue;
      }
      if (directive.startsWith("if")) around.push(names);
      const found = tested.match(NAME_RE) ?? [];
      if (found.length) names = new Set([...names, ...found]);
      for (const name of found) all.add(name);
      continue;
    }
    const definition = DEFINITION_RE.exec(text);
    if (definition) {
      const body = definition[2].match(NAME_RE) ?? [];
      add(bodies, definition[1], body);
      add(definitions, definition[1], [...names, ...body]);
      const made = pastedNames(definition[2]);
      if (made.length) pasted.set(definition[1], [...pasted.get(definition[1]) ?? [], ...made]);
    } else {
      for (const { name } of keywordSitesOfPragmaLine(file.fileId, first + 1, text)) add(definitions, name, names);
    }
  }
  const result: LineConditions = { all, at: (line) => lines[line - 1] ?? NONE, definitions, bodies, functions, pasted };
  cache.set(file, result);
  return result;
}

// `(n)  sampler##n`: any name that starts with "sampler".
function pastedNames(definition: string): RegExp[] {
  const [parameters] = /^\([^)]*\)/.exec(definition) ?? [""];
  const any = new Set(parameters.match(NAME_RE));
  return (definition.slice(parameters.length).match(PASTE_RE) ?? [])
    .map((chain) => new RegExp(`^${chain.split("##").map((part) => (any.has(part.trim()) ? "\\w*" : part.trim())).join("")}$`));
}

/** The 1-based lines of a file that write one of the names. */
export function linesWriting(file: SourceFile, names: ReadonlySet<string>): Set<number> {
  const found = new Set<number>();
  if (names.size) for (const [i, line] of codeLines(file.text).entries()) if (line.match(NAME_RE)?.some((name) => names.has(name))) found.add(i + 1);
  return found;
}

/** `names` and every name that can change one of them through a definition in `files`. */
export function conditionDependencies(names: Iterable<string>, files: readonly LineConditions[]): Set<string> {
  const found = new Set(names);
  for (const name of found) {
    // Unity raises the shader target of a variant with one of these keywords.
    if (SHADER_TARGET_DEFINES.has(name)) for (const keyword of SHADER_TARGET_KEYWORDS) found.add(keyword);
    for (const { definitions } of files) for (const dependency of definitions.get(name) ?? NONE) found.add(dependency);
  }
  return found;
}
