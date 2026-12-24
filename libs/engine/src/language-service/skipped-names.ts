// Names that files of a unit declare in lines its conditions skip, for a
// completion list that says under which condition each would be there. They are
// read from the source text: the parser never sees those lines.
import type { UnitServices } from "../services/services";
import type { SourceFile } from "../text/source-file";
import { nameFit } from "./completion";
import { branchAt, lineIsInactive, macroSources, type Branch } from "./cursor-profile";
import { sourceTokens } from "./source-structure";

type Declaration = { name: string; kind: "function" | "struct" | "macro"; line: number };
export type SkippedName = Declaration & { file: SourceFile; branch: Branch };

const cache = new WeakMap<SourceFile, Declaration[]>();

/** The functions and structs outside any braces, and the macros, of every branch. */
function declarations(file: SourceFile): Declaration[] {
  const cached = cache.get(file);
  if (cached) return cached;
  const found: Declaration[] = [];
  for (const [name, sources] of macroSources(file)) {
    // One whose condition tests its own name is an include guard, or gives a value to a name that others define.
    for (const { start, branch } of sources) if (!branch?.names.includes(name)) found.push({ name, kind: "macro", line: file.lineOf(start) });
  }
  const tokens = sourceTokens(file);
  // The depth each open conditional began at: its branches often open the same brace.
  const conditions: number[] = [];
  let depth = 0;
  for (let i = 0; i < tokens.length; i++) {
    const { kind, text } = tokens[i];
    if (kind === "hash") {
      const directive = tokens[i + 1]?.atLineStart ? "" : tokens[i + 1]?.text;
      if (/^(if|ifdef|ifndef)$/.test(directive)) conditions.push(depth);
      else if (/^(elif|else)$/.test(directive)) depth = conditions.at(-1) ?? depth;
      else if (directive === "endif") conditions.pop();
      while (i + 1 < tokens.length && !tokens[i + 1].atLineStart) i++;
    } else if (text === "{") depth++;
    else if (text === "}") depth = Math.max(0, depth - 1);
    else if (depth === 0 && kind === "identifier") {
      const before = tokens[i - 1];
      const line = file.lineOf(tokens[i].start);
      if (before?.text === "struct" && tokens[i + 1]?.text === "{") found.push({ name: text, kind: "struct", line });
      if (before?.kind !== "identifier" || tokens[i + 1]?.text !== "(") continue;
      let parens = 0;
      let end = i + 1;
      do {
        if (tokens[end].text === "(") parens++;
        else if (tokens[end].text === ")") parens--;
        end++;
      } while (parens && end < tokens.length);
      // A body or a semantic: not a macro call or a prototype.
      if (/^[{:]$/.test(tokens[end]?.text ?? "")) found.push({ name: text, kind: "function", line });
      i = end - 1;
    }
  }
  cache.set(file, found);
  return found;
}

/** The names that fit the word typed so far (`nameFit`) and that nothing `visible` has; the best first, then the shortest. */
export function skippedNames(unit: UnitServices, typed: string, visible: ReadonlySet<string>, limit: number): SkippedName[] {
  const found = new Map<string, SkippedName & { fit: number }>();
  for (const file of unit.unit.result.files.values()) {
    for (const declaration of declarations(file)) {
      const { name, line } = declaration;
      if (found.has(name) || visible.has(name)) continue;
      const fit = nameFit(name, typed);
      if (fit === null || !lineIsInactive(unit, file.fileId, line)) continue;
      const branch = branchAt(file, line);
      if (branch) found.set(name, { ...declaration, file, branch, fit });
    }
  }
  return [...found.values()].sort((a, b) => a.fit - b.fit || a.name.length - b.name.length || a.name.localeCompare(b.name)).slice(0, limit);
}
