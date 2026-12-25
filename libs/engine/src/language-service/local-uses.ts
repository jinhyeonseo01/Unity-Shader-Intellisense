// Uses of a local variable or parameter that no analyzed variant compiles: in a
// branch the keywords skip, or in an argument a macro drops. They are read from
// the source text, so each has to be shown to mean this variable. Whatever is
// not certain stops the rename instead of breaking a variant nobody looked at.
import type { BoundSymbol } from "../bind/binder";
import type { Block, Stmt } from "../hlsl/ast";
import { isBuiltinTypeName } from "../hlsl/parser";
import { fileTokens } from "../lexer/lexer";
import type { Token } from "../lexer/tokens";
import type { Location } from "../preprocess/preprocessor";
import type { UnitServices } from "../services/services";
import { message, type Message } from "../text/message";
import type { SourceFile } from "../text/source-file";
import { branchAt, macroSources, type Branch } from "./cursor-profile";
import { directLocation } from "./source-structure";

type Range = { start: number; end: number };

/** Words before a name that begin an expression, where any other word is the type of a declaration. */
const BEFORE_EXPRESSION = new Set(["return", "case", "else", "do"]);
const OPENING = /^[([{]$/;
const CLOSING = /^[)\]}]$/;

/** The tokens that are not part of a directive. */
export function codeTokens(tokens: readonly Token[]): Token[] {
  let directive = false;
  return tokens.filter((token) => {
    if (token.atLineStart) directive = token.kind === "hash";
    return !directive;
  });
}

/** What each `#define` of the macro in the files stands for: the names of its parameters and the tokens of its body. */
function macroBodies(files: readonly SourceFile[], name: string): { parameters: string[]; body: readonly Token[] }[] {
  return files.flatMap((file) => (macroSources(file).get(name) ?? []).map((source) => {
    const tokens = fileTokens(file, source.start, source.end).slice(1);
    const close = source.parameters ? tokens.findIndex(({ text }) => text === ")") : -1;
    return { parameters: tokens.slice(0, close + 1).filter(({ kind }) => kind === "identifier").map(({ text }) => text), body: tokens.slice(close + 1) };
  }));
}

/** The calls whose arguments the token is in, innermost first, each with the position of the argument. */
function callsAround(tokens: readonly Token[], index: number): { name: string; argument: number }[] {
  const calls: { name: string; argument: number }[] = [];
  let depth = 0;
  let argument = 0;
  for (let i = index - 1; i >= 0 && !/^[;{}]$/.test(tokens[i].text); i--) {
    const { text } = tokens[i];
    if (text === ")" || text === "]") depth++;
    else if (depth) { if (text === "(" || text === "[") depth--; }
    else if (text === ",") argument++;
    else if (text === "(" || text === "[") {
      if (text === "(" && tokens[i - 1]?.kind === "identifier") calls.push({ name: tokens[i - 1].text, argument });
      argument = 0;
    }
  }
  return calls;
}

/** Whether a definition of the macro uses the spelling of this argument: as a member's name, or in `#` or `##`. */
function spellsArgument(files: readonly SourceFile[], macro: string, argument: number, seen = new Set<string>()): boolean {
  const key = `${macro}:${argument}`;
  if (seen.has(key)) return false;
  seen.add(key);
  return macroBodies(files, macro).some(({ parameters, body }) => body.some((token, i) => token.text === parameters[argument]
    && (/^(?:\.|##?)$/.test(body[i - 1]?.text ?? "") || body[i + 1]?.text === "##"
      || callsAround(body, i).some((call) => spellsArgument(files, call.name, call.argument, seen)))));
}

/** A macro among the tokens whose body names the variable by itself, directly or through another macro. */
function macroNaming(files: readonly SourceFile[], tokens: readonly Token[], name: string): string | undefined {
  const reaches = (macro: string, seen: Set<string>): boolean => {
    if (seen.has(macro)) return false;
    seen.add(macro);
    return macroBodies(files, macro).some(({ parameters, body }) => body.some(({ kind, text }, i) => kind === "identifier"
      && !parameters.includes(text) && body[i - 1]?.text !== "." && (text === name || reaches(text, seen))));
  };
  const used = new Set(tokens.filter(({ kind, text }) => kind === "identifier" && text !== name).map(({ text }) => text));
  const seen = new Set<string>();
  return [...used].find((macro) => reaches(macro, seen));
}

/** Whether the name at the index is being declared: `float x`, `Buffer<float> x`, or `x` in `float a, x`. */
function declares(tokens: readonly Token[], index: number): boolean {
  const before = tokens[index - 1];
  if (before?.kind === "identifier") return !BEFORE_EXPRESSION.has(before.text);
  if (before?.text === ">") {
    let i = index - 2;
    while (i > 0 && /^[\w,.]+$/.test(tokens[i].text)) i--;
    return tokens[i]?.text === "<" && isBuiltinTypeName(tokens[i - 1]?.text ?? "");
  }
  if (before?.text !== ",") return false;
  let depth = 0;
  let start = index;
  while (start > 0) {
    const { text } = tokens[start - 1];
    if (depth === 0 && /^[;{}(]$/.test(text)) break;
    if (CLOSING.test(text)) depth++;
    else if (OPENING.test(text)) depth--;
    start--;
  }
  return tokens[start].kind === "identifier" && (tokens[start + 1]?.kind === "identifier" || tokens[start + 1]?.text === "<")
    && !BEFORE_EXPRESSION.has(tokens[start].text);
}

/** The innermost block or `for` of the function that the token is in. */
function statementAround(body: Block, token: number): Stmt {
  let found: Stmt = body;
  const visit = (statement: Stmt | null) => {
    if (!statement || token < statement.first || token > statement.last) return;
    if (statement.kind === "Block" || statement.kind === "For") found = statement;
    if (statement.kind === "Block") statement.statements.forEach(visit);
    else if (statement.kind === "If") [statement.then, statement.else].forEach(visit);
    else if ("body" in statement) visit(statement.body);
  };
  visit(body);
  return found;
}

/** The branches around the place, innermost first. */
function branchesAround(file: SourceFile, place: number): Branch[] {
  const branches: Branch[] = [];
  for (let branch = branchAt(file, file.lineOf(place)); branch; branch = branch.parent) branches.push(branch);
  return branches;
}

/** Whether brackets opened since the branch began are closed again before the position. */
function atBranchLevel(tokens: readonly Token[], file: SourceFile, branch: Branch, position: number): boolean {
  let depth = 0;
  for (const { text, start } of tokens) {
    if (start >= position) break;
    if (file.lineOf(start) <= branch.line) continue;
    if (OPENING.test(text)) depth++;
    else if (CLOSING.test(text) && --depth < 0) return false;
  }
  return depth === 0;
}

/**
 * The places of `names`, uses of the local's name no variant compiles, that have to
 * change with it; or why that cannot be told. A declaration in another branch of
 * the conditional that holds the local's own stands in for it, and changes too.
 */
export function uncompiledUses(unit: UnitServices, files: readonly SourceFile[], file: SourceFile, { name, declToken, kind }: BoundSymbol,
  owner: { range: Range; body: Block }, names: readonly Token[]): Location[] | { refused: Message } {
  const declaration = directLocation(unit, declToken)!;
  const tokens = codeTokens(fileTokens(file, owner.range.start, owner.range.end));
  const unsure = (token: Token) => ({ refused: message("rename.skippedUse", { name, line: String(file.lineOf(token.start)) }) });
  const around = kind === "parameter" ? null : statementAround(owner.body, declToken);
  const [first, last] = around ? [directLocation(unit, around.first), directLocation(unit, around.last)] : [];
  const scope = around ? first?.fileId === file.fileId && last?.fileId === file.fileId ? { start: first.start, end: last.end } : null : owner.range;
  const [own, ...outer] = branchesAround(file, declaration.start);
  // The other branches have a head of their own for the same body, with the parameter in it.
  const bodyLine = file.lineOf(directLocation(unit, owner.body.first)?.start ?? owner.range.end);
  const head = kind === "parameter" && own ? [own, ...outer].find((branch) => branch.line < file.lineOf(owner.range.start) && branch.end <= bodyLine) : undefined;
  if (head) return { refused: message("rename.skippedUse", { name, line: String(head.end) }) };
  const conditional = own && file.lineOf(owner.range.start) < own.line ? own : null;
  /** The branch around the place that is compiled instead of the one with the declaration. */
  const alternative = (place: number) => conditional && branchesAround(file, place)
    .find((branch) => branch !== conditional && branch.testLines[0] === conditional.testLines[0]);
  const declared = new Map<Branch, number>();
  const found: Location[] = [];
  for (const token of names) {
    const index = tokens.findIndex(({ start }) => start === token.start);
    if (index < 0 || !scope || token.start < scope.start || token.start >= scope.end) return unsure(token);
    const branch = alternative(token.start);
    if (declares(tokens, index)) {
      // Anything but the counterpart of the declaration is a variable of its own.
      if (!conditional || !branch || branchesAround(file, token.start)[0] !== branch || declared.has(branch)
        || !atBranchLevel(tokens, file, branch, token.start) || !atBranchLevel(tokens, file, conditional, declaration.start)) return unsure(token);
      declared.set(branch, token.start);
    } else if (tokens[index + 1]?.text === "(" || (branch ? !declared.has(branch) : token.start < declaration.start)) {
      return unsure(token);
    }
    found.push({ fileId: file.fileId, start: token.start, end: token.end });
  }
  // Where the declaration is skipped, the name could be that of something outside the function.
  if (conditional && found.length && (unit.unit.bound.globals.has(name) || files.some((each) => macroSources(each).has(name)))) return unsure(names[0]);
  return found;
}

/** Why a macro of the function keeps the local from being renamed: it writes the name itself, or uses how an argument is spelled. */
export function heldByMacro(files: readonly SourceFile[], file: SourceFile, name: string, range: Range, changed: ReadonlyMap<number, Location>): Message | null {
  const tokens = codeTokens(fileTokens(file, range.start, range.end));
  const macro = macroNaming(files, tokens, name) ?? tokens.flatMap((token, i) => changed.has(token.start) ? callsAround(tokens, i) : [])
    .find((call) => spellsArgument(files, call.name, call.argument))?.name;
  return macro ? message("rename.macroUse", { macro, name }) : null;
}
