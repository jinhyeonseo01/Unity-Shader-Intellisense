// The names a file's conditions test that no keyword list has: options another
// file defines before it includes this one, and names nothing defines. Each
// comes with the values that would change what its tests decide.

import { fileTokens } from "../lexer/lexer";
import type { Token } from "../lexer/tokens";
import { BINARY_PRECEDENCE, parseIntegerLiteral } from "../preprocess/expr-eval";
import type { MacroDefinition } from "../preprocess/preprocessor";
import { parseKeywordGroups } from "../profile/build-profile";
import type { UnitServices } from "../services/services";
import type { Position, SourceFile } from "../text/source-file";
import { isUnityDefine } from "../unit/unity-pass-unit";
import { definesUnlessDefined, macroSources } from "./cursor-profile";

export type ConditionName = {
  name: string;
  /** Where the file tests it, in source order. */
  tests: Position[];
  /** Every test only asks whether it is defined or not zero. */
  toggle: boolean;
  /** Values that change what the tests decide, numbers first. Empty when the tests are too complex to tell. */
  values: string[];
  /** The value the profile gives it. */
  given: string | null;
  /** The value the code gives it when nothing defined it before (`#ifndef NAME`, `#define NAME value`). */
  fallback: string | null;
  /** The #define that decides it, whatever is defined before the program. */
  defined: MacroDefinition | null;
};

type Expression = { op: string; text: string; args: Expression[] };

const UNARY = new Set(["!", "-", "+", "~"]);

/** The condition as a tree. A leaf has the op "name" or "number"; what cannot be read is the op "?" over its parts. */
function parseCondition(tokens: readonly Token[]): Expression {
  let at = 0;
  const take = (text: string) => tokens[at]?.text === text && ++at > 0;
  const binary = (least: number): Expression => {
    let left = unary();
    for (;;) {
      const op = tokens[at]?.text;
      const precedence = BINARY_PRECEDENCE[op];
      if (!precedence || precedence < least) return left;
      at += 1;
      left = { op, text: op, args: [left, binary(precedence + 1)] };
    }
  };
  const unary = (): Expression => {
    const token = tokens[at++];
    if (!token) return { op: "?", text: "", args: [] };
    if (UNARY.has(token.text)) return { op: token.text === "!" ? "!" : `unary${token.text}`, text: token.text, args: [unary()] };
    if (token.text === "(") {
      const inner = binary(1);
      take(")");
      return inner;
    }
    if (token.text === "defined") {
      const open = take("(");
      const name = tokens[at++];
      if (open) take(")");
      return { op: "defined", text: name?.text ?? "", args: [] };
    }
    if (token.kind === "number") return { op: "number", text: token.text, args: [] };
    if (token.kind !== "identifier") return { op: "?", text: token.text, args: [] };
    if (tokens[at]?.text !== "(") return { op: "name", text: token.text, args: [] };
    // A macro with parameters: only its arguments are names that can have a value.
    const args: Expression[] = [];
    at += 1;
    while (at < tokens.length && !take(")")) {
      args.push(binary(1));
      take(",");
    }
    return { op: "?", text: token.text, args };
  };
  const parts: Expression[] = [];
  while (at < tokens.length) parts.push(binary(1));
  return parts.length === 1 ? parts[0] : { op: "?", text: "", args: parts };
}

/** What the tests ask of a name. `free`: something no value can be told for. */
type Asked = { tests: Position[]; truth: boolean; compared: Map<number | string, string>; free: boolean };

const FLIPPED: Readonly<Record<string, string>> = { "<": ">", ">": "<", "<=": ">=", ">=": "<=", "==": "==", "!=": "!=" };

/** The integers next to the border of a comparison, one on each side of it; for an equality, the one it names. */
function around(op: string, border: number): number[] {
  if (op === ">" || op === "<=") return [border, border + 1];
  return op === "<" || op === ">=" ? [border - 1, border] : [border];
}

function numberOf({ op, text, args }: Expression): number | null {
  if (op === "number") return parseIntegerLiteral(text);
  const inner = op === "unary-" ? numberOf(args[0]) : null;
  return inner === null ? null : -inner;
}

/** Add what the condition asks of its names. `decided`: the names the code defines, which a comparison takes as its constants. */
function readCondition(condition: Expression, askedOf: (name: string) => Asked, decided: (name: string) => boolean): void {
  const compare = (name: string, value: Expression, numbers: (value: number) => number[]) => {
    const { compared } = askedOf(name);
    const number = numberOf(value);
    if (number === null) compared.set(value.text, value.text);
    // Written as in the source, so that a mask stays hexadecimal.
    else for (const each of numbers(number)) compared.set(each, each === number && value.op === "number" ? value.text.replace(/[uUlL]+$/, "") : String(each));
  };
  const isConstant = (node: Expression) => node.op === "name" || numberOf(node) !== null;
  const constantRead = (node: Expression) => {
    if (node.op === "name" && !decided(node.text)) askedOf(node.text).free = true;
  };
  const free = ({ op, text, args }: Expression): void => {
    if (op === "name" || op === "defined") askedOf(text).free = true;
    args.forEach(free);
  };
  /** `NAME & mask`: none of the bits, and all of them. */
  const masked = (node: Expression): boolean => {
    if (node.op !== "&") return false;
    const [name, mask] = node.args[0].op === "name" ? node.args : [node.args[1], node.args[0]];
    if (name.op !== "name" || !isConstant(mask)) return false;
    askedOf(name.text).compared.set(0, "0");
    compare(name.text, mask, (bits) => [bits]);
    constantRead(mask);
    return true;
  };
  const read = (node: Expression): void => {
    const { op, text, args } = node;
    if (op === "number") return;
    if (op === "defined" || op === "name") {
      askedOf(text).truth = true;
      return;
    }
    if (op === "!" || op === "&&" || op === "||") return args.forEach(read);
    if (masked(node)) return;
    if (!(op in FLIPPED)) return free(node);
    const [left, right] = args;
    const flip = left.op !== "name" || (right.op === "name" && decided(left.text) && !decided(right.text));
    const [subject, constant] = flip ? [right, left] : [left, right];
    if (subject.op === "name" && isConstant(constant)) {
      compare(subject.text, constant, (border) => around(flip ? FLIPPED[op] : op, border));
      constantRead(constant);
    } else if (!((masked(left) && numberOf(right) !== null) || (masked(right) && numberOf(left) !== null))) free(node);
  };
  read(condition);
}

const valuesOf = ({ truth, compared }: Asked): string[] => {
  const all = new Map(compared);
  if (truth && ![...all.keys()].some((value) => value !== 0)) all.set(1, "1");
  const numbers = [...all].filter((entry): entry is [number, string] => typeof entry[0] === "number").sort(([a], [b]) => a - b);
  return [...numbers.map(([, text]) => text), ...[...all].filter(([key]) => typeof key === "string").map(([, text]) => text)];
};

// Each preprocesses the pass once.
const MAX_SINGLE_TRIALS = 16;
const MAX_SEVERAL_TRIALS = 24;

/** Other values to try for the names that the code leaves open, null for none: one name's at a time, then those of several, the fewest names first. */
export function* otherValues(names: readonly ConditionName[]): Generator<Record<string, string | null>> {
  const choices = names.filter(({ defined }) => !defined).map(({ name, values, given }) =>
    [...values.filter((value) => value !== given), ...(given === null ? [] : [null])].map((value) => ({ [name]: value })));
  yield* choices.flat().slice(0, MAX_SINGLE_TRIALS);
  const several: Record<string, string | null>[] = [];
  let smaller = choices.flatMap((values, index) => values.map((value) => ({ value, next: index + 1 })));
  while (smaller.length && several.length < MAX_SEVERAL_TRIALS) {
    smaller = smaller.flatMap(({ value, next }) => choices.slice(next).flatMap((values, i) => values.map((more) => ({ value: { ...value, ...more }, next: next + i + 1 }))))
      .slice(0, MAX_SEVERAL_TRIALS - several.length);
    several.push(...smaller.map(({ value }) => value));
  }
  yield* several;
}

/** What the file's conditions ask, by name, in source order. */
function readTests(file: SourceFile, owned: (line: number) => boolean, decided: (name: string) => boolean): Map<string, Asked> {
  const asked = new Map<string, Asked>();
  const tokens = fileTokens(file);
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].kind !== "hash") continue;
    const start = i;
    while (i + 1 < tokens.length && !tokens[i + 1].atLineStart) i++;
    const [directive, ...rest] = tokens.slice(start + 1, i + 1);
    if (!directive || !/^(if|ifdef|ifndef|elif)$/.test(directive.text) || !owned(file.lineOf(directive.start))) continue;
    const askedOf = (name: string): Asked => {
      if (!asked.has(name)) asked.set(name, { tests: [], truth: false, compared: new Map(), free: false });
      return asked.get(name)!;
    };
    if (directive.text.endsWith("def")) {
      if (rest[0]?.kind === "identifier") askedOf(rest[0].text).truth = true;
    } else readCondition(parseCondition(rest), askedOf, decided);
    for (const token of directive.text.endsWith("def") ? rest.slice(0, 1) : rest) if (token.kind === "identifier") asked.get(token.text)?.tests.push(file.positionOf(token.start));
  }
  return asked;
}

/** `given`: the values the profile gives to names (`defineToken`). */
export function conditionNames(services: UnitServices, file: SourceFile, owned: (line: number) => boolean, given: Readonly<Record<string, string>>): ConditionName[] {
  const { result } = services.unit;
  const keywords = new Set(parseKeywordGroups(result.pragmas).flatMap(({ options }) => options));
  const used = new Map<string, (MacroDefinition | null)[]>();
  for (const { name, inDirective, location, definition } of result.macroUses) {
    if (inDirective && location.fileId === file.fileId) used.set(name, [...used.get(name) ?? [], definition]);
  }
  const files = [...result.files.values()];
  const sourcesOf = (name: string) => files.flatMap((each) => (macroSources(each).get(name) ?? []).map((source) => ({ ...source, file: each })));
  const decided = (name: string) => result.finalMacros.has(name) && !(name in given);
  const names: ConditionName[] = [];
  for (const [name, asked] of readTests(file, owned, decided)) {
    if (keywords.has(name) || isUnityDefine(name)) continue;
    const sources = sourcesOf(name);
    const defaults = sources.filter((source) => definesUnlessDefined(source, name));
    if (sources.some(({ parameters }) => parameters) || defaults.some(({ value }) => value === "")) continue;
    // What its tests read: a header can test a name before it defines it.
    const [definition = null] = [...(used.get(name) ?? [result.finalMacros.get(name) ?? null])].sort((a, b) => Number(a !== null) - Number(b !== null));
    if (definition?.predefined && !(name in given)) continue;
    const overridable = !definition || definition.predefined
      || defaults.some(({ file: { fileId }, start }) => fileId === definition.location.fileId && start === definition.location.start);
    names.push({
      name, tests: asked.tests, toggle: !asked.free && !asked.compared.size, values: valuesOf(asked), given: given[name] ?? null,
      fallback: defaults[0]?.value ?? null, defined: overridable ? null : definition,
    });
  }
  return names;
}
