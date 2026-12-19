import { fileTokens } from "../lexer/lexer";
import { parseKeywordGroups } from "../profile/build-profile";
import type { UnitServices } from "../services/services";
import { parseShaderLab } from "../shaderlab/shaderlab-parser";
import type { SourceFile } from "../text/source-file";
import { splitProfileKeywords } from "../unit/unity-pass-unit";

export function lineIsInactive(unit: UnitServices, fileId: string, line: number): boolean {
  return unit.unit.result.inactiveRanges.get(fileId)?.some((r) => line >= r.startLine && line <= r.endLine) ?? false;
}

/** The enclosing branch directives, including earlier tests that an #else or #elif depends on. */
function branchesAt(file: SourceFile, line: number): { text: string; names: Set<string> } {
  const branches: Array<{ tests: string[]; names: string[] }> = [];
  const tokens = fileTokens(file);
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.kind !== "hash") continue;
    if (file.lineOf(token.start) >= line) break;
    const start = i;
    const directive = tokens[i + 1]?.atLineStart ? "" : tokens[i + 1]?.text;
    while (i + 1 < tokens.length && !tokens[i + 1].atLineStart) i++;
    if (directive === "endif") {
      branches.pop();
      continue;
    }
    if (directive === "if" || directive === "ifdef" || directive === "ifndef") branches.push({ tests: [], names: [] });
    else if (directive !== "elif" && directive !== "else") continue;
    const branch = branches.at(-1);
    if (!branch) continue;
    branch.tests.push(file.text.slice(token.start, tokens[i].end));
    for (const arg of tokens.slice(start + 2, i + 1)) if (arg.kind === "identifier") branch.names.push(arg.text);
  }
  return { text: branches.flatMap((branch) => branch.tests).join("\n"), names: new Set(branches.flatMap((branch) => branch.names)) };
}

export function cursorProfiles(unit: UnitServices, file: SourceFile, line: number, selected: readonly string[]) {
  const condition = branchesAt(file, line);
  const { pass, result } = unit.unit;
  const shader = pass && [...result.files.values()].find((source) => source.fileId.endsWith(".shader"));
  const passName = shader && parseShaderLab(shader).subShaders[pass.subShader]?.passes[pass.pass]?.name;
  const chosen = new Set(splitProfileKeywords(selected, passName ?? null).keywords);
  const groups = parseKeywordGroups(result.pragmas.filter((pragma) => pragma.honored)).filter((group) => group.kind !== "dynamic_branch");
  const candidates = [...new Set(groups.flatMap((group) => group.options))]
    .filter((name) => condition.names.has(name) && !chosen.has(name)).sort();
  // Keep the selected option of each group. A default inferred by Unity may
  // change when the cursor query explicitly requests a different option.
  const valid = (add: readonly string[]) => groups.every(({ options }) =>
    !options.some((name) => add.includes(name)) || options.filter((name) => chosen.has(name) || add.includes(name)).length === 1);
  function* combinations(): Generator<string[]> {
    for (const name of candidates) if (valid([name])) yield [name];
    for (let i = 0; i < candidates.length; i++) {
      for (let j = i + 1; j < candidates.length; j++) {
        const pair = [candidates[i], candidates[j]];
        if (valid(pair)) yield pair;
      }
    }
  }
  return { condition: condition.text, combinations: combinations() };
}
