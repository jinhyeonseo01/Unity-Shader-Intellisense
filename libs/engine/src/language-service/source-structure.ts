import type { BoundSymbol } from "../bind/binder";
import type { Entry } from "../check/live-code";
import { functionsOf } from "../check/walk";
import type { FunctionDecl } from "../hlsl/ast";
import { fileTokens, lex } from "../lexer/lexer";
import type { Token } from "../lexer/tokens";
import type { Location } from "../preprocess/preprocessor";
import { defineNameOffsets, type UnitServices } from "../services/services";
import { isShaderFile, parseShaderLab } from "../shaderlab/shaderlab-parser";
import type { SourceFile } from "../text/source-file";

/** The pragmas that name a function Unity compiles for a stage. */
export const ENTRY_PRAGMAS = new Set(["vertex", "fragment", "hull", "domain", "geometry", "kernel"]);

// Asking for these gives a compute shader model 6.6, which has derivatives (tests/programs.unity.json).
const SHADER_MODEL_6_6 = /^require\b.*\bint64\w*atomics\b/i;

/** The tokens the file writes as HLSL, in every branch. */
export function sourceTokens(file: SourceFile): readonly Token[] {
  return isShaderFile(file.fileId) ? parseShaderLab(file).programBlocks.flatMap(({ start, end }) => fileTokens(file, start, end))
    : fileTokens(file);
}

/** The tokens that are not part of a directive. */
export function codeTokens(tokens: readonly Token[]): Token[] {
  let directive = false;
  return tokens.filter((token) => {
    if (token.atLineStart) directive = token.kind === "hash";
    return !directive;
  });
}

/** The index of the name at the offset that stands for something by itself: not in a directive, and not a member. -1 without one. */
export function codeNameAt(tokens: readonly Token[], offset: number): number {
  const at = tokens.findIndex(({ kind, start, end }) => kind === "identifier" && start <= offset && offset <= end);
  if (at < 0 || /^(?:\.|::)$/.test(tokens[at - 1]?.text ?? "")) return -1;
  let first = at;
  while (first > 0 && !tokens[first].atLineStart) first--;
  return tokens[first].kind === "hash" ? -1 : at;
}

export function functionDeclarations(services: UnitServices): FunctionDecl[] {
  return functionsOf(services.unit.ast.decls);
}

export function directLocation(services: UnitServices, index: number): Location | null {
  const token = services.unit.result.tokens[index];
  return token && !token.expansion ? { fileId: token.fileId, start: token.start, end: token.end } : null;
}

/** The functions that Unity compiles for a stage of the unit. */
export function entriesOf({ unit: { ast, bound, program, result } }: UnitServices): Entry[] {
  // A pass is read as its fragment stage.
  const none = new Set<string>();
  if (program?.stage === "raytracing" && !isShaderFile(program.fileId)) {
    return functionsOf(ast.decls).flatMap((fn) => {
      const stage = fn.body && shaderStage(fn);
      const symbol = stage && bound.globals.get(fn.name)?.find(({ declToken }) => declToken === fn.nameToken);
      return symbol ? [{ stage, symbol, unlike: none }] : [];
    });
  }
  if (program?.stage === "compute") {
    const derivatives = result.pragmas.some(({ honored, text }) => honored && SHADER_MODEL_6_6.test(text)) && { derivatives: true as const };
    return program.kernels.flatMap((name) => (bound.globals.get(name) ?? []).map((symbol) => ({ stage: "kernel", symbol, unlike: none, ...derivatives })));
  }
  const testing = new Set(result.macroUses.filter(({ inDirective, name }) => inDirective && name.startsWith("SHADER_STAGE_")).map(({ location }) => location.fileId));
  return result.pragmas.flatMap(({ honored, text }) => {
    const [stage, name] = text.split(/\s+/, 2);
    return honored && ENTRY_PRAGMAS.has(stage) ? (bound.globals.get(name) ?? []).map((symbol) => ({ stage, symbol, unlike: stage === "fragment" ? none : testing })) : [];
  });
}

/** What `[shader("miss")]` before the function says. */
function shaderStage({ attributes }: FunctionDecl): string | null {
  const [stage] = attributes.find(({ name }) => name.toLowerCase() === "shader")?.args ?? [];
  return stage?.kind === "Literal" && stage.literalKind === "string" ? stage.text.slice(1, -1).toLowerCase() : null;
}

/** The functions that code from the entry points on calls, and the ids of the variables it reads. */
export function reached(services: UnitServices): { functions: ReadonlySet<BoundSymbol>; reads: ReadonlySet<string> } {
  const { bound } = services.unit;
  const bodies = new Map(functionDeclarations(services).filter(({ body }) => body).map((fn) => [fn.nameToken, fn]));
  const occurrences = [...bound.occurrences].sort((a, b) => a.token - b.token);
  const firstFrom = (token: number) => {
    let low = 0;
    for (let high = occurrences.length; low < high;) {
      const middle = (low + high) >> 1;
      if (occurrences[middle].token < token) low = middle + 1;
      else high = middle;
    }
    return low;
  };
  const functions = new Set(entriesOf(services).map(({ symbol }) => symbol));
  const reads = new Set<string>();
  // A Set visits what is added while it is iterated.
  for (const { declToken } of functions) {
    const body = bodies.get(declToken);
    if (!body) continue;
    for (let i = firstFrom(body.first); i < occurrences.length && occurrences[i].token <= body.last; i++) {
      const symbol = bound.symbols.get(occurrences[i].symbolId);
      if (symbol?.kind === "function") functions.add(symbol);
      else if (symbol?.kind === "variable" && occurrences[i].role !== "decl") reads.add(symbol.id);
    }
  }
  return { functions, reads };
}

/** Whether any `#define` of these macros, in a branch taken or not, names `name` in its body. */
export function bodyMentions(files: readonly SourceFile[], macros: ReadonlySet<string>, name: string): boolean {
  const named = new RegExp(String.raw`\b${name}\b`);
  return files.some((file) => file.text.includes(name) && [...macros].some((macro) => defineNameOffsets(file, macro)
    .some((start) => named.test(/^(?:\\\r?\n|.)*/.exec(file.text.slice(start + macro.length))![0]))));
}

export function functionKey(symbol: BoundSymbol): string {
  return JSON.stringify([symbol.container, symbol.name, symbol.params?.types.map((type) => type.key)]);
}

export type Fold = { startLine: number; endLine: number; kind?: "region" };

/** The line a block's header starts on: the name before the parentheses of a function, `if` or `for`,
 *  also when its parameters or its brace are on lines of their own. `code` ends before the brace. */
function headerLine(file: SourceFile, code: readonly Token[], brace: Token): number {
  let at = code.length - 1;
  if (code[at - 1]?.text === ":") at -= 2; // the semantic of a function's result
  if (at < 0 || /^[;{}]$/.test(code[at].text)) return file.lineOf(brace.start);
  if (code[at].text === ")") {
    let depth = 0;
    let open = at;
    for (; open >= 0; open -= 1) {
      if (code[open].text === ")") depth += 1;
      else if (code[open].text === "(" && --depth === 0) break;
    }
    if (open >= 0) at = open;
  }
  return file.lineOf(code[at].start);
}

/** Folds of the HLSL as written, so also in the branches no pass compiles: braces, buffers between
 *  `..._START` and `..._END` macros, and the branches of conditionals. */
export function hlslFolds(file: SourceFile): Fold[] {
  const result: Fold[] = [];
  const add = (startLine: number, endLine: number) => {
    if (endLine > startLine) result.push({ startLine, endLine });
  };
  const blocks = isShaderFile(file.fileId) ? parseShaderLab(file).programBlocks : [{ start: 0, end: file.text.length }];
  for (const { start, end } of blocks) {
    const tokens = lex(file, { start, end });
    const code: Token[] = [];
    let open: Array<{ closer: string; line: number }> = [];
    const close = (text: string, line: number) => {
      const at = open.map(({ closer }) => closer.endsWith(text)).lastIndexOf(true);
      if (at < 0) return;
      add(open[at].line, line - 1);
      open.length = at;
    };
    // A fold from a header inside a finished branch would cross that branch's fold, and editors drop such folds.
    const branches: Fold[] = [];
    const blockLine = (brace: Token) => {
      const header = headerLine(file, code, brace);
      return branches.some(({ startLine, endLine }) => startLine < header && header <= endLine) ? file.lineOf(brace.start) : header;
    };
    // Each branch may open the same block again, so each starts from what was open at the `#if`.
    const conditions: Array<{ line: number; open: typeof open }> = [];
    let inDirective = false;
    for (const [index, token] of tokens.entries()) {
      if (token.atLineStart) inDirective = token.kind === "hash";
      if (!inDirective) {
        if (token.text === "{") open.push({ closer: "}", line: blockLine(token) });
        else if (token.text === "}") close("}", file.lineOf(token.start));
        else if (token.atLineStart && /_START$/.test(token.text)) {
          open.push({ closer: token.text.replace(/START$/, "END"), line: file.lineOf(token.start) });
        } else if (token.atLineStart && /_END$/.test(token.text)) close(token.text, file.lineOf(token.start));
        code.push(token);
        continue;
      }
      if (token.kind !== "hash") continue;
      const directive = tokens[index + 1];
      if (directive?.atLineStart) continue;
      const line = file.lineOf(token.start);
      if (/^(if|ifdef|ifndef)$/.test(directive?.text ?? "")) conditions.push({ line, open: [...open] });
      else if (conditions.length && /^(elif|else|endif)$/.test(directive?.text ?? "")) {
        const branch = conditions.pop()!;
        add(branch.line, line - 1);
        branches.push({ startLine: branch.line, endLine: line - 1 });
        if (directive.text !== "endif") {
          open = [...branch.open];
          conditions.push({ line, open: branch.open });
        }
      }
    }
  }
  return result;
}

/** Folds from `//#region`, `//region` or `#pragma region` to the matching end, whose line is folded too. */
export function regionFolds(file: SourceFile): Fold[] {
  const result: Fold[] = [];
  const open: number[] = [];
  for (const match of file.text.matchAll(/^[ \t]*(?:\/\/[ \t]*#|\/\/|#[ \t]*pragma[ \t]+)(end)?region\b/gm)) {
    const line = file.lineOf(match.index);
    if (!match[1]) open.push(line);
    else if (open.length) result.push({ startLine: open.pop()!, endLine: line, kind: "region" });
  }
  return result;
}
