// Token-level C/HLSL preprocessor.
//
// - Macro expansion uses the standard hide-set algorithm (Prosser), so
//   recursive macros terminate and function-like macros receive fully expanded
//   arguments (except next to # / ##).
// - Every output token keeps its spelling location (where its characters are
//   written) and its expansion location (outermost macro invocation in real
//   source), clang-style.
// - #if / #elif are evaluated as integer constant expressions with macro values
//   (expr-eval.ts); nothing "fails open".
// - Conditional state is exact per translation unit: there is no "unknown".

import { fileTokens, lex } from "../lexer/lexer";
import type { Token } from "../lexer/tokens";
import { message, type Message } from "../text/message";
import { SourceFile } from "../text/source-file";
import { finishSteps } from "../unit/analysis-steps";
import { AnalysisCache, PREFIX_CACHE_BYTES, type CacheUsage } from "../unit/analysis-cache";
import { evaluateExpression } from "./expr-eval";

export type Location = { fileId: string; start: number; end: number };

export type PPToken = Token & {
  hideSet: ReadonlySet<string> | null;
  expansion: Location | null; // outermost macro invocation in real source, if any
  // The source-written token this one descends from, when that is not the
  // token itself: a macro body token descends from the macro's name token
  // (and so from whatever that one descends from).
  origin?: Origin;
};

type Origin = { fileId: string; start: number };

export type MacroDefinition = {
  name: string;
  params: string[] | null; // null for object-like macros
  variadic: boolean;
  body: PPToken[];
  location: Location; // the macro name in its #define (or "<predefined>")
  predefined: boolean;
};

export type MacroUse = { name: string; location: Location; definition: MacroDefinition | null; inDirective: boolean; expansion?: Location };

// A macro name in another macro's replacement list, read when the #define is
// processed (`definition`: the macro defined at that point, or null). Uses
// recorded while expanding (`macroUses`) say what the name became in this
// unit; these cover the bodies that are never expanded (or only after a
// redefinition), so a body's names are linked either way. `member`: the name
// follows `.` (a field or method of whatever the expansion puts before it).
export type MacroBodyUse = { name: string; location: Location; definition: MacroDefinition | null; member: boolean };

export type IncludeRecord = {
  fromFileId: string;
  line: number;
  literal: string;
  angled: boolean;
  targetFileId: string | null;
  skippedByGuard: boolean;
};

// `honored`: the pragma is in a translation-unit segment or reached only through
// #include_with_pragmas (Unity ignores pragmas in plainly #included files), and
// Unity takes it in this kind of program (PreprocessInput.honorsPragma).
// `otherPlatform`: the pragma sits in a branch skipped here but taken with
// another platform's defines (PreprocessInput.otherPlatforms).
export type PragmaRecord = { fileId: string; line: number; text: string; honored: boolean; otherPlatform?: boolean };

/** A pragma as records have it: what follows `#pragma`, without comments. */
export function pragmaText(args: readonly Token[]): string {
  return args.map((t) => (t.leadingSpace ? ` ${t.text}` : t.text)).join("").trim();
}

// An argument of a function-like macro call written in source that does not
// reach the output: the macro's body does not use it, or a macro the body
// calls drops it. It is not compiled. Offsets
// run from the argument's first token to its last, in one file. `definition`
// is the definition of the called macro in effect at the call.
export type DroppedArg = { fileId: string; start: number; end: number; macro: string; definition: MacroDefinition };

export type PPDiagnostic = { fileId: string; start: number; end: number; severity: "error" | "warning"; message: Message };

export type Segment = { file: SourceFile; start?: number; end?: number };

export type PreprocessInput = {
  segments: Segment[]; // translation unit pieces in order
  predefined?: Record<string, string>; // name -> replacement text ("" for empty)
  resolveInclude: (literal: string, fromFileId: string, angled: boolean) => string | null;
  loadFile: (fileId: string) => SourceFile | null;
  maxIncludeDepth?: number;
  // Pragmas are also collected from branches another platform would take:
  // a condition that names a platform macro is evaluated again with each
  // set swapped in for this platform's platform macros. Only pragmas are
  // taken from such branches (marked `otherPlatform`).
  otherPlatforms?: { isPlatformMacro: (name: string) => boolean; defineSets: readonly Readonly<Record<string, string>>[] };
  // Of the pragmas in the places where Unity reads them, those it takes in
  // this kind of program (`PragmaRecord.honored`). Default: all.
  honorsPragma?: (text: string) => boolean;
  incremental?: { cache: PreprocessPrefixCache; probeInclude: PreprocessInput["resolveInclude"] };
};

export type LineRange = { startLine: number; endLine: number };

export type PreprocessResult = {
  tokens: PPToken[];
  files: Map<string, SourceFile>;
  evidenceLines: Map<string, Set<number>>; // lines that produced output tokens
  inactiveRanges: Map<string, LineRange[]>; // lines inside skipped conditional branches
  includes: IncludeRecord[];
  macroDefinitions: MacroDefinition[];
  macroUses: MacroUse[];
  macroBodyUses: MacroBodyUse[];
  pragmas: PragmaRecord[];
  droppedArgs: DroppedArg[];
  diagnostics: PPDiagnostic[];
  finalMacros: Map<string, MacroDefinition>;
};

const PREDEFINED_FILE = "<predefined>";

type Frame = {
  parentActive: boolean;
  active: boolean;
  taken: boolean; // some branch of this #if chain has been taken
  sawElse: boolean;
  // Per other platform (PreprocessInput.otherPlatforms): parent active, this
  // branch active, some branch taken. null: the same as this platform.
  parentAlt: boolean[] | null;
  alt: boolean[] | null;
  altTaken: boolean[] | null;
};

type Context = {
  file: SourceFile;
  tokens: readonly Token[];
  index: number;
  frames: Frame[];
  skipStartLine: number | null;
  // include-guard detection: "start" -> "open" (#ifndef X first) -> "closed" (matching #endif last)
  guardState: "start" | "open" | "closed" | "invalid";
  guardName: string | null;
  pragmasHonored: boolean;
};

type DropCandidate = { fileId: string; start: number; end: number; tokens: PPToken[]; definition: MacroDefinition };
type Prefix = {
  segments: Segment[];
  otherPlatforms: PreprocessInput["otherPlatforms"];
  offset: number;
  consumed: readonly Token[];
  guard: Pick<Context, "guardState" | "guardName">;
  result: PreprocessResult;
  guardedFiles: Map<string, string>;
  once: Set<string>;
  dropped: DropCandidate[];
  reached: Map<string, Map<number, boolean>>;
};

// Keep the initial pragma scan and its derived define sets for recent passes.
// All entries belong to one workspace and use the same platform scan tables.
export class PreprocessPrefixCache {
  private readonly entries: AnalysisCache<Prefix>;

  constructor(bytes = PREFIX_CACHE_BYTES) {
    this.entries = new AnalysisCache(6, bytes);
  }

  get(key: string): Prefix | undefined {
    return this.entries.get(key);
  }

  set(key: string, prefix: Prefix): void {
    // A prefix can also own parser and binder state keyed by its token array.
    this.entries.set(key, prefix, estimatePreprocessBytes(prefix.result) + 240 * prefix.result.tokens.length
      + 64 * (prefix.consumed.length + prefix.dropped.length + [...prefix.reached.values()].reduce((n, starts) => n + starts.size, 0)));
  }

  usage(): CacheUsage { return this.entries.usage(); }

  clear(): void { this.entries.clear(); }
}

export function estimatePreprocessBytes(result: PreprocessResult): number {
  let bytes = 2048 + result.tokens.length * 160;
  // Charge shared sources to each entry so references cannot undercount them.
  for (const file of result.files.values()) bytes += 8 * file.text.length + 256;
  for (const lines of result.evidenceLines.values()) bytes += 64 + lines.size * 32;
  for (const ranges of result.inactiveRanges.values()) bytes += 64 + ranges.length * 64;
  for (const macro of result.finalMacros.values()) bytes += 160 + macro.body.length * 112;
  return bytes + 144 * (result.includes.length + result.macroDefinitions.length + result.macroUses.length +
    result.macroBodyUses.length + result.pragmas.length + result.droppedArgs.length + result.diagnostics.length);
}

const prefixes = new WeakMap<PreprocessResult, PPToken[]>();

export function takePreprocessPrefix(result: PreprocessResult): readonly PPToken[] | undefined {
  const prefix = prefixes.get(result);
  // The completed unit can outlive the entry in the workspace prefix cache.
  prefixes.delete(result);
  return prefix;
}

function copyResult(source: PreprocessResult): PreprocessResult {
  return {
    tokens: source.tokens.slice(),
    files: new Map(source.files),
    evidenceLines: new Map([...source.evidenceLines].map(([id, lines]) => [id, new Set(lines)])),
    inactiveRanges: new Map([...source.inactiveRanges].map(([id, ranges]) => [id, ranges.slice()])),
    includes: source.includes.slice(),
    macroDefinitions: source.macroDefinitions.slice(),
    macroUses: source.macroUses.slice(),
    macroBodyUses: source.macroBodyUses.slice(),
    pragmas: source.pragmas.slice(),
    droppedArgs: [],
    diagnostics: source.diagnostics.slice(),
    finalMacros: new Map(source.finalMacros),
  };
}

function toPP(token: Token): PPToken {
  return { ...token, hideSet: null, expansion: null, origin: undefined }; // one object shape for all tokens
}

function withHideSet(token: PPToken, hideSet: ReadonlySet<string>, expansion: Location | null, origin: Origin | undefined): PPToken {
  return { ...token, hideSet, expansion, origin };
}

function unionSets(a: ReadonlySet<string> | null, b: ReadonlySet<string> | null): ReadonlySet<string> {
  if (!a || a.size === 0) return b ?? new Set();
  if (!b || b.size === 0) return a;
  const out = new Set(a);
  for (const v of b) out.add(v);
  return out;
}

function intersectSets(a: ReadonlySet<string> | null, b: ReadonlySet<string> | null): Set<string> {
  const out = new Set<string>();
  if (!a || !b) return out;
  for (const v of a) if (b.has(v)) out.add(v);
  return out;
}

function stringize(tokens: PPToken[]): string {
  let out = "";
  tokens.forEach((t, i) => {
    if (i > 0 && t.leadingSpace) out += " ";
    out += t.text;
  });
  return `"${out.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

export function preprocess(input: PreprocessInput): PreprocessResult {
  return finishSteps(preprocessSteps(input, false));
}

const INCLUDE_BOUNDARY = Symbol();
export function* preprocessSteps(input: PreprocessInput, interruptible = true): Generator<void, PreprocessResult> {
  const maxDepth = input.maxIncludeDepth ?? 200;
  const last = input.segments.at(-1);
  const cache = input.incremental?.cache;
  const key = cache && last ? JSON.stringify([input.segments.map((s) => [s.file.fileId, s.start]), input.predefined, maxDepth]) : "";
  const previous = cache?.get(key);
  const tokens = previous && last ? fileTokens(last.file, last.start, last.end) : undefined;
  const resume = previous && last && tokens && canResume(previous, last, tokens) ? previous : undefined;
  const result: PreprocessResult = resume ? copyResult(resume.result) : {
    tokens: [],
    files: new Map(),
    evidenceLines: new Map(),
    inactiveRanges: new Map(),
    includes: [],
    macroDefinitions: [],
    macroUses: [],
    macroBodyUses: [],
    pragmas: [],
    droppedArgs: [],
    diagnostics: [],
    finalMacros: new Map(),
  };
  const macros = result.finalMacros;
  const guardedFiles = new Map(resume?.guardedFiles);
  const pragmaOnceFiles = new Set(resume?.once);

  function canResume(prefix: Prefix, segment: Segment, lexed: readonly Token[]): boolean {
    if (prefix.otherPlatforms !== input.otherPlatforms) return false;
    const old = prefix.segments.at(-1)!;
    if (prefix.offset > (segment.end ?? segment.file.text.length)
      || segment.file.text.slice(0, prefix.offset) !== old.file.text.slice(0, prefix.offset)) return false;
    if (input.segments.slice(0, -1).some((s, i) => {
      const p = prefix.segments[i];
      return s.end !== p.end || s.file.text.slice(0, s.end) !== p.file.text.slice(0, p.end);
    })) return false;
    const count = prefix.consumed.length;
    if (lexed.length < count || (lexed[count] && (!lexed[count].atLineStart || lexed[count].start < prefix.offset))) return false;
    if (prefix.consumed.some((t, i) => t.text !== lexed[i].text || t.end !== lexed[i].end || t.start !== lexed[i].start
      || t.kind !== lexed[i].kind || t.atLineStart !== lexed[i].atLineStart || t.leadingSpace !== lexed[i].leadingSpace)) return false;
    return prefix.result.includes.every((inc) => {
      const { literal, fromFileId, angled, targetFileId } = inc;
      if (input.incremental!.probeInclude(literal, fromFileId, angled) !== targetFileId) return false;
      // Reading the root as a header creates a dependency on its entire text.
      return !targetFileId || (targetFileId !== segment.file.fileId
        && (inc.skippedByGuard || input.loadFile(targetFileId) === prefix.result.files.get(targetFileId)));
    });
  }

  const synthFiles = new Map<string, SourceFile>();
  const lexText = (text: string, fileId: string): Token[] => {
    let file = synthFiles.get(text);
    if (!file) {
      file = new SourceFile(fileId, text);
      synthFiles.set(text, file);
    }
    return lex(file);
  };

  const predefinedMacro = (name: string, value: string): MacroDefinition => ({
    name,
    params: null,
    variadic: false,
    body: lexText(value, PREDEFINED_FILE).map(toPP),
    location: { fileId: PREDEFINED_FILE, start: 0, end: 0 },
    predefined: true,
  });
  if (!resume) for (const [name, value] of Object.entries(input.predefined ?? {})) macros.set(name, predefinedMacro(name, value));
  const otherPlatforms = input.otherPlatforms;
  const altMacroSets = (otherPlatforms?.defineSets ?? []).map((set) => Object.entries(set).map(([name, value]) => predefinedMacro(name, value)));
  // While evaluating a condition for another platform nothing is recorded.
  let quiet = false;

  const diag = (fileId: string, start: number, end: number, text: Message, severity: "error" | "warning" = "warning") => {
    if (quiet) return;
    result.diagnostics.push({ fileId, start, end, severity, message: text });
  };

  const fileOf = (fileId: string): SourceFile | null => result.files.get(fileId) ?? null;

  const addEvidence = (token: PPToken) => {
    const loc = token.expansion ?? token;
    if (loc.fileId === PREDEFINED_FILE) return;
    const file = fileOf(loc.fileId);
    if (!file) return;
    let set = result.evidenceLines.get(loc.fileId);
    if (!set) {
      set = new Set();
      result.evidenceLines.set(loc.fileId, set);
    }
    set.add(file.lineOf(loc.start));
  };

  // ---- context stack (files and segments) ----
  const stack: Context[] = [];

  const pushFile = (file: SourceFile, start?: number, end?: number, pragmasHonored = true) => {
    result.files.set(file.fileId, file);
    stack.push({
      file,
      tokens: fileTokens(file, start, end),
      index: 0,
      frames: [],
      skipStartLine: null,
      guardState: "start",
      guardName: null,
      pragmasHonored,
    });
  };

  const isActive = (ctx: Context) => ctx.frames.length === 0 || ctx.frames[ctx.frames.length - 1].active;

  const lineOfToken = (ctx: Context, token: Token) => ctx.file.lineOf(token.start);

  const recordSkipStart = (ctx: Context, directiveLine: number) => {
    if (ctx.skipStartLine === null) ctx.skipStartLine = directiveLine + 1;
  };
  const recordSkipEnd = (ctx: Context, directiveLine: number) => {
    if (ctx.skipStartLine === null) return;
    const endLine = directiveLine - 1;
    if (endLine >= ctx.skipStartLine) {
      let list = result.inactiveRanges.get(ctx.file.fileId);
      if (!list) {
        list = [];
        result.inactiveRanges.set(ctx.file.fileId, list);
      }
      list.push({ startLine: ctx.skipStartLine, endLine });
    }
    ctx.skipStartLine = null;
  };

  // Reads the tokens of a directive line (after '#').
  const readDirectiveLine = (ctx: Context): Token[] => {
    const out: Token[] = [];
    while (ctx.index < ctx.tokens.length && !ctx.tokens[ctx.index].atLineStart) {
      out.push(ctx.tokens[ctx.index]);
      ctx.index += 1;
    }
    return out;
  };

  // ---- macro expansion ----
  type TokenSource = { next: () => PPToken | null | typeof INCLUDE_BOUNDARY; pushBack: (tokens: PPToken[]) => void };

  const makeArraySource = (tokens: PPToken[]): TokenSource => {
    const pending: PPToken[] = [];
    let index = 0;
    return {
      next: () => (pending.length > 0 ? pending.pop()! : index < tokens.length ? tokens[index++] : null),
      pushBack: (list) => {
        for (let i = list.length - 1; i >= 0; i -= 1) pending.push(list[i]);
      },
    };
  };

  const recordMacroUse = (token: PPToken, definition: MacroDefinition | null, inDirective: boolean) => {
    if (token.fileId === PREDEFINED_FILE || quiet) return;
    result.macroUses.push({
      name: token.text,
      location: { fileId: token.fileId, start: token.start, end: token.end },
      definition,
      inDirective,
      ...(token.origin && token.expansion ? { expansion: token.expansion } : {}),
    });
  };

  // Collects macro arguments after '(' has been consumed. Returns null if unterminated.
  function* afterInclude(source: TokenSource): Generator<void, PPToken | null> {
    for (;;) {
      yield;
      const token = source.next();
      if (token !== INCLUDE_BOUNDARY) return token;
    }
  }

  function* collectArgs(source: TokenSource, macro: MacroDefinition): Generator<void, { args: PPToken[][]; commas: PPToken[]; rparen: PPToken } | null> {
    const args: PPToken[][] = [[]];
    const commas: PPToken[] = [];
    let depth = 0;
    for (;;) {
      const next = source.next();
      const t = next === INCLUDE_BOUNDARY ? yield* afterInclude(source) : next;
      if (!t) return null;
      if (t.text === "(" && t.kind === "punct") depth += 1;
      else if (t.text === ")" && t.kind === "punct") {
        if (depth === 0) {
          const paramCount = macro.params?.length ?? 0;
          if (paramCount === 0 && args.length === 1 && args[0].length === 0) return { args: [], commas, rparen: t };
          return { args, commas, rparen: t };
        }
        depth -= 1;
      } else if (t.text === "," && t.kind === "punct" && depth === 0) {
        const paramCount = macro.params?.length ?? 0;
        if (!(macro.variadic && args.length > paramCount)) {
          args.push([]);
          commas.push(t);
          continue;
        }
      }
      args[args.length - 1].push(t);
    }
  };

  /** The arguments in expanded tokens. */
  const argumentsIn = (tokens: PPToken[]): PPToken[][] => {
    const args: PPToken[][] = [[]];
    let depth = 0;
    for (const t of tokens) {
      if (t.kind === "punct" && t.text === "," && depth === 0) {
        args.push([]);
        continue;
      }
      if (t.kind === "punct") depth += Number(t.text === "(") - Number(t.text === ")");
      args[args.length - 1].push(t);
    }
    return args;
  };

  // Dropped arguments. Every argument of a
  // call written in source is a candidate; after expansion, a candidate none
  // of whose tokens reaches the output (or is stringized, pasted, or names a
  // macro that expands to nothing) was dropped.
  const dropCandidates: DropCandidate[] = resume?.dropped.slice() ?? [];
  // fileId -> start of each candidate token -> whether it reached the output
  const reached = new Map<string, Map<number, boolean>>([...resume?.reached ?? []].map(([id, starts]) => [id, new Map(starts)]));
  const originOf = (t: PPToken): Origin => t.origin ?? t;
  const markReached = (o: Origin) => {
    if (quiet) return;
    const starts = reached.get(o.fileId);
    if (starts?.has(o.start)) starts.set(o.start, true);
  };
  const addDropCandidates = (name: PPToken, macro: MacroDefinition, args: PPToken[][]) => {
    if (name.expansion || name.fileId === PREDEFINED_FILE) return;
    for (const arg of args) {
      if (arg.length === 0 || arg.some((t) => t.expansion || t.fileId !== name.fileId)) continue;
      dropCandidates.push({ fileId: name.fileId, start: arg[0].start, end: arg[arg.length - 1].end, tokens: arg, definition: macro });
      let starts = reached.get(name.fileId);
      if (!starts) reached.set(name.fileId, (starts = new Map()));
      for (const t of arg) if (!starts.has(t.start)) starts.set(t.start, false);
    }
  };
  const collectDroppedArgs = () => {
    if (dropCandidates.length === 0) return;
    for (const t of result.tokens) markReached(originOf(t));
    const dropped = dropCandidates
      .filter((c) => !c.tokens.some((t) => reached.get(c.fileId)!.get(t.start)))
      .sort((a, b) => (a.fileId < b.fileId ? -1 : a.fileId > b.fileId ? 1 : a.start - b.start || b.end - a.end));
    // A dropped argument inside another (the inner call's own arguments) is part of the outer one.
    let outer: DropCandidate | null = null;
    for (const c of dropped) {
      if (outer && outer.fileId === c.fileId && c.end <= outer.end) continue;
      outer = c;
      result.droppedArgs.push({ fileId: c.fileId, start: c.start, end: c.end, macro: c.definition.name, definition: c.definition });
    }
  };

  const paste = (left: PPToken, right: PPToken): PPToken[] => {
    const text = left.text + right.text;
    const relexed = lexText(text, left.fileId);
    if (relexed.length !== 1) {
      return [left, { ...right, leadingSpace: false }];
    }
    return [{ ...left, kind: relexed[0].kind, text, end: right.fileId === left.fileId ? Math.max(left.end, right.end) : left.end }];
  };

  const substitute = (
    macro: MacroDefinition,
    args: PPToken[][],
    hideSet: ReadonlySet<string>,
    expansion: Location,
    leadingSpace: boolean,
    origin: Origin, // of the macro's name token
  ): PPToken[] => {
    const params = macro.params ?? [];
    const paramIndex = (t: PPToken | undefined): number => {
      if (!t || t.kind !== "identifier") return -1;
      if (macro.variadic && t.text === "__VA_ARGS__") return params.length;
      return params.indexOf(t.text);
    };
    const argFor = (index: number): PPToken[] => {
      if (macro.variadic && index === params.length) {
        // join remaining args with commas
        const rest = args.slice(params.length);
        const out: PPToken[] = [];
        rest.forEach((arg, i) => {
          if (i > 0) out.push({ ...arg[0] ?? rest[0][0], kind: "punct", text: ",", leadingSpace: false } as PPToken);
          out.push(...arg);
        });
        return out;
      }
      return args[index] ?? [];
    };
    const expandedArgs = new Map<number, PPToken[]>();
    const expandedArg = (index: number): PPToken[] => {
      if (!expandedArgs.has(index)) expandedArgs.set(index, expandAll(argFor(index), false));
      return expandedArgs.get(index)!;
    };

    const body = macro.body;
    const out: PPToken[] = [];
    const fromBody: boolean[] = []; // out[k] is a body token: it descends from the macro's name
    const push = (t: PPToken, isBody: boolean) => {
      out.push(t);
      fromBody.push(isBody);
    };
    // Operands of `#` and `##` reach the output in another form. FXC (Unity's D3D default) expands
    // them first, unlike standard C and DXC: `SV_Target##idx` with `idx` = `GBUFFER_IDX_AFTER(3)`
    // pastes the expanded `4`.
    const operand = (index: number): PPToken[] => {
      for (const t of argFor(index)) markReached(originOf(t));
      return expandedArg(index);
    };
    for (let i = 0; i < body.length; i += 1) {
      const t = body[i];
      const next = body[i + 1];
      if (t.text === "#" && macro.params !== null && paramIndex(next) >= 0) {
        const arg = operand(paramIndex(next));
        push({ ...t, kind: "string", text: stringize(arg), leadingSpace: t.leadingSpace }, true);
        i += 1;
        continue;
      }
      if (t.text === "##" && next) {
        const pi = paramIndex(next);
        const rightIsBody = pi < 0;
        const rightTokens = rightIsBody ? [next] : operand(pi);
        i += 1;
        if (rightTokens.length === 0) continue;
        const left = out.pop();
        const leftIsBody = fromBody.pop() ?? false;
        if (!left) {
          for (const r of rightTokens) push(r, rightIsBody);
          continue;
        }
        const [pasted, unpasted] = paste(left, rightTokens[0]);
        push(pasted, leftIsBody);
        if (unpasted) push(unpasted, rightIsBody);
        for (const r of rightTokens.slice(1)) push(r, rightIsBody);
        continue;
      }
      const pi = paramIndex(t);
      if (pi >= 0) {
        const tokens = next?.text === "##" ? operand(pi) : expandedArg(pi);
        tokens.forEach((arg, k) => push(k === 0 ? { ...arg, leadingSpace: t.leadingSpace } : arg, false));
        continue;
      }
      push(t, true);
    }
    return out.map((t, k) => withHideSet(
      k === 0 ? { ...t, leadingSpace } : t,
      unionSets(t.hideSet, hideSet),
      expansion,
      fromBody[k] ? origin : t.origin,
    ));
  };

  // Expands macros in a token list (used for arguments and #if expressions).
  function expandAll(tokens: PPToken[], ifExpression: boolean): PPToken[] {
    const source = makeArraySource(tokens);
    const out: PPToken[] = [];
    for (;;) {
      const t = finishSteps(expandNext(source, ifExpression));
      if (!t) break;
      out.push(t);
    }
    return out;
  }

  // A macro that expands to nothing still counts as reaching the output: the
  // name was used, there is just nothing to compile.
  function pushExpansion(source: TokenSource, name: PPToken, tokens: PPToken[]): void {
    if (tokens.length === 0) markReached(originOf(name));
    source.pushBack(tokens);
  }

  // Returns the next fully expanded token from `source`.
  function* expandNext(source: TokenSource, ifExpression: boolean, first?: ReturnType<TokenSource["next"]>): Generator<void, PPToken | null> {
    for (;;) {
      const next = first === undefined ? source.next() : first;
      first = undefined;
      const t = next === INCLUDE_BOUNDARY ? yield* afterInclude(source) : next;
      if (!t) return null;
      if (t.kind !== "identifier") return t;
      if (ifExpression && t.text === "defined") {
        const nextOperand = source.next();
        let operand = nextOperand === INCLUDE_BOUNDARY ? yield* afterInclude(source) : nextOperand;
        let parenthesized = false;
        if (operand?.text === "(") {
          parenthesized = true;
          const nextName = source.next();
          operand = nextName === INCLUDE_BOUNDARY ? yield* afterInclude(source) : nextName;
        }
        if (parenthesized) {
          const nextClose = source.next();
          const close = nextClose === INCLUDE_BOUNDARY ? yield* afterInclude(source) : nextClose;
          if (close && close.text !== ")") source.pushBack([close]);
        }
        const name = operand?.kind === "identifier" ? operand.text : "";
        if (operand && operand.kind === "identifier") recordMacroUse(operand, macros.get(name) ?? null, true);
        return { ...t, kind: "number", text: macros.has(name) ? "1" : "0" };
      }
      const macro = macros.get(t.text);
      // A condition reads a name that is not defined as 0. One from a macro's body is not written there.
      if (!macro && ifExpression && !t.expansion && t.text !== "true" && t.text !== "false") recordMacroUse(t, null, true);
      if (!macro || t.hideSet?.has(t.text)) return t;
      const expansion: Location = t.expansion ?? { fileId: t.fileId, start: t.start, end: t.end };
      if (macro.params === null) {
        recordMacroUse(t, macro, ifExpression);
        const hs = unionSets(t.hideSet, new Set([t.text]));
        pushExpansion(source, t, substitute(macro, [], hs, expansion, t.leadingSpace, originOf(t)));
        continue;
      }
      const nextArg = source.next();
      const lookahead = nextArg === INCLUDE_BOUNDARY ? yield* afterInclude(source) : nextArg;
      if (!lookahead || lookahead.text !== "(") {
        if (lookahead) source.pushBack([lookahead]);
        return t;
      }
      const collected = yield* collectArgs(source, macro);
      if (!collected) {
        diag(t.fileId, t.start, t.end, message("pp.unterminatedMacro", { name: t.text }));
        return t;
      }
      recordMacroUse(t, macro, ifExpression);
      const [given, expected] = [collected.args.length, macro.params.length];
      if (t.expansion) {
        // Unity expands the arguments of a name that a macro gave before it counts them:
        // `ALIAS(uv SLICE)` has two where SLICE is `, slice`.
        if (given < expected) collected.args = argumentsIn(expandAll(collected.args.flatMap((arg, i) => (i ? [collected.commas[i - 1], ...arg] : arg)), ifExpression));
      } else if (macro.variadic ? given < expected : given !== expected) {
        diag(t.fileId, t.start, t.end, message("pp.macroArguments", { name: t.text, expected, given }), "error");
      }
      if (!ifExpression) addDropCandidates(t, macro, collected.args);
      const hs = unionSets(intersectSets(t.hideSet, collected.rparen.hideSet), new Set([t.text]));
      pushExpansion(source, t, substitute(macro, collected.args, hs, expansion, t.leadingSpace, originOf(t)));
    }
  }

  let checkpoint = resume;
  let pendingInclude: { file: SourceFile; pragmasHonored: boolean } | undefined;
  let atLastSegment = false;
  let atOutputBoundary = false;
  const remember = (ctx: Context, offset: number) => {
    if (!cache || checkpoint || !atLastSegment || !atOutputBoundary || stack.length !== 1
      || ctx.frames.length || !result.includes.some((inc) => inc.targetFileId !== null)) return;
    checkpoint = {
      segments: input.segments, otherPlatforms: input.otherPlatforms, offset, consumed: ctx.tokens.slice(0, ctx.index),
      guard: { guardState: ctx.guardState, guardName: ctx.guardName },
      result: copyResult(result), guardedFiles: new Map(guardedFiles), once: new Set(pragmaOnceFiles),
      dropped: dropCandidates.slice(), reached: new Map([...reached].map(([id, starts]) => [id, new Map(starts)])),
    };
  };

  // Source of text tokens from the context stack; handles directives and skipping.
  const textSource: TokenSource = (() => {
    const pending: PPToken[] = [];
    return {
      next: (): PPToken | null | typeof INCLUDE_BOUNDARY => {
        if (pendingInclude) {
          const { file, pragmasHonored } = pendingInclude;
          pendingInclude = undefined;
          pushFile(file, undefined, undefined, pragmasHonored);
        }
        if (pending.length > 0) {
          atOutputBoundary = false;
          return pending.pop()!;
        }
        while (stack.length > 0) {
          const ctx = stack[stack.length - 1];
          if (ctx.index >= ctx.tokens.length) {
            remember(ctx, last?.end ?? ctx.file.text.length);
            if (ctx.frames.length > 0) {
              const last = ctx.tokens[ctx.tokens.length - 1];
              diag(ctx.file.fileId, last?.start ?? 0, last?.end ?? 0, message("pp.unterminatedConditional"));
              recordSkipEnd(ctx, ctx.file.lineCount + 1);
            }
            if (ctx.guardState === "closed" && ctx.guardName) guardedFiles.set(ctx.file.fileId, ctx.guardName);
            stack.pop();
            continue;
          }
          const token = ctx.tokens[ctx.index];
          if (token.kind === "hash") {
            ctx.index += 1;
            handleDirective(ctx, token);
            // The macro consumer can still be looking ahead across this include.
            // Suspend without returning a fabricated token or an end of input.
            if (pendingInclude) return INCLUDE_BOUNDARY;
            continue;
          }
          if (token.atLineStart) remember(ctx, token.start);
          ctx.index += 1;
          if (ctx.guardState === "start" || ctx.guardState === "closed") ctx.guardState = "invalid";
          if (!isActive(ctx)) continue;
          atOutputBoundary = false;
          return toPP(token);
        }
        return null;
      },
      pushBack: (list: PPToken[]) => {
        for (let i = list.length - 1; i >= 0; i -= 1) pending.push(list[i]);
      },
    };
  })();

  function handleDirective(ctx: Context, hash: Token): void {
    const line = lineOfToken(ctx, hash);
    const rest = readDirectiveLine(ctx);
    const name = rest[0]?.text ?? "";
    const args = rest.slice(1);
    const active = isActive(ctx);
    const parentFrameActive = active;
    if (ctx.guardState === "closed") ctx.guardState = "invalid";
    if (ctx.guardState === "start") {
      if (name === "ifndef" && args[0]?.kind === "identifier") {
        ctx.guardState = "open";
        ctx.guardName = args[0].text;
      } else {
        ctx.guardState = "invalid";
      }
    }

    switch (name) {
      case "if":
      case "ifdef":
      case "ifndef": {
        let value = false;
        if (parentFrameActive) {
          if (name === "if") value = evalCondition(ctx, args);
          else {
            const id = args[0];
            if (id?.kind === "identifier") {
              recordMacroUse(toPP(id), macros.get(id.text) ?? null, true);
              value = macros.has(id.text) === (name === "ifdef");
            }
          }
        }
        const parentAlt = altStateOf(ctx.frames[ctx.frames.length - 1] ?? null);
        const alt = parentAlt && (parentAlt.some((on) => on !== parentFrameActive) || mentionsPlatform(name === "if" ? args : args.slice(0, 1)))
          ? parentAlt.map((on, p) => on && evalOnPlatform(p, name, args))
          : null;
        ctx.frames.push({
          parentActive: parentFrameActive, active: parentFrameActive && value, taken: value, sawElse: false,
          parentAlt: alt && parentAlt, alt, altTaken: alt && [...alt],
        });
        if (parentFrameActive && !value) recordSkipStart(ctx, line);
        return;
      }
      case "elif":
      case "elifdef":
      case "elifndef":
      case "else": {
        const frame = ctx.frames[ctx.frames.length - 1];
        if (!frame) {
          diag(ctx.file.fileId, hash.start, hash.end, message("pp.withoutIf", { directive: name }));
          return;
        }
        if (frame.sawElse) diag(ctx.file.fileId, hash.start, hash.end, message("pp.afterElse", { directive: name }));
        if (name === "else") frame.sawElse = true;
        const wasActive = frame.active;
        const wasTaken = frame.taken;
        let value = false;
        if (frame.parentActive && !frame.taken) {
          if (name === "else") value = true;
          else if (name === "elif") value = evalCondition(ctx, args);
          else {
            const id = args[0];
            if (id?.kind === "identifier") recordMacroUse(toPP(id), macros.get(id.text) ?? null, true);
            value = id?.kind === "identifier" && (macros.has(id.text) === (name === "elifdef"));
          }
        } else if (wasActive && name !== "else") {
          // Right after the taken branch: the condition is not evaluated, but
          // the line is outside the inactive range, so its names are recorded
          // as written. Later lines of the chain are inside
          // the range, colored from other profiles.
          for (const id of args) {
            if (id.kind === "identifier" && id.text !== "defined") recordMacroUse(toPP(id), macros.get(id.text) ?? null, true);
          }
        }
        frame.active = frame.parentActive && value;
        frame.taken = frame.taken || value;
        if (otherPlatforms && (frame.alt || (name !== "else" && mentionsPlatform(name === "elif" ? args : args.slice(0, 1))))) {
          const parentAlt = frame.parentAlt ?? altMacroSets.map(() => frame.parentActive);
          const taken = frame.altTaken ?? altMacroSets.map(() => wasTaken);
          const alt = parentAlt.map((on, p) => on && !taken[p] && (name === "else" || evalOnPlatform(p, name, args)));
          frame.alt = alt;
          frame.altTaken = taken.map((t, p) => t || alt[p]);
          frame.parentAlt = parentAlt;
        }
        if (wasActive && !frame.active) recordSkipStart(ctx, line);
        else if (!wasActive && frame.active) recordSkipEnd(ctx, line);
        else if (!wasActive && !frame.active && frame.parentActive) {
          // still skipping: keep the open range
        }
        return;
      }
      case "endif": {
        const frame = ctx.frames.pop();
        if (!frame) {
          diag(ctx.file.fileId, hash.start, hash.end, message("pp.withoutIf", { directive: "endif" }));
          return;
        }
        if (frame.parentActive && !frame.active) recordSkipEnd(ctx, line);
        if (ctx.frames.length === 0 && ctx.guardState === "open") ctx.guardState = "closed";
        return;
      }
    }

    if (!active) {
      const frame = ctx.frames[ctx.frames.length - 1];
      if (name === "pragma" && frame?.alt?.some(Boolean)) {
        result.pragmas.push({ ...pragmaRecord(ctx, line, args), otherPlatform: true });
      }
      return;
    }

    switch (name) {
      case "define":
        defineMacro(ctx, args);
        return;
      case "undef": {
        const id = args[0];
        if (id?.kind === "identifier") {
          recordMacroUse(toPP(id), macros.get(id.text) ?? null, true);
          macros.delete(id.text);
        }
        return;
      }
      case "include":
      case "include_next":
      case "include_with_pragmas":
        includeFile(ctx, hash, args, line, name === "include_with_pragmas");
        return;
      case "pragma": {
        result.pragmas.push(pragmaRecord(ctx, line, args));
        if (args[0]?.text === "once") pragmaOnceFiles.add(ctx.file.fileId);
        return;
      }
      case "error":
        diag(ctx.file.fileId, hash.start, rest[rest.length - 1]?.end ?? hash.end, message("pp.errorDirective", { text: ctx.file.text.slice(args[0]?.start ?? hash.end, args[args.length - 1]?.end ?? hash.end) }), "error");
        return;
      case "line":
      case "warning":
      case "":
        return;
      default:
        diag(ctx.file.fileId, hash.start, rest[0]?.end ?? hash.end, message("pp.unknownDirective", { directive: name }));
    }
  }

  function pragmaRecord(ctx: Context, line: number, args: Token[]): PragmaRecord {
    const text = pragmaText(args);
    return { fileId: ctx.file.fileId, line, text, honored: ctx.pragmasHonored && (input.honorsPragma?.(text) ?? true) };
  }

  // Per other platform, whether a branch is active there (null without otherPlatforms).
  function altStateOf(frame: Frame | null): boolean[] | null {
    if (!otherPlatforms) return null;
    if (!frame) return altMacroSets.map(() => true);
    return frame.alt ?? altMacroSets.map(() => frame.active);
  }

  function mentionsPlatform(args: Token[]): boolean {
    return args.some((t) => t.kind === "identifier" && otherPlatforms!.isPlatformMacro(t.text));
  }

  // A condition (#if, #ifdef ... arguments) evaluated with platform `p`'s platform macros.
  function evalOnPlatform(p: number, directive: string, args: Token[]): boolean {
    const saved = [...macros.values()].filter((m) => otherPlatforms!.isPlatformMacro(m.name));
    for (const m of saved) macros.delete(m.name);
    for (const m of altMacroSets[p]) macros.set(m.name, m);
    quiet = true;
    try {
      if (directive === "if" || directive === "elif") {
        const evaluated = evaluateExpression(expandAll(args.map(toPP), true));
        return evaluated.ok && evaluated.value !== 0;
      }
      const id = args[0];
      return id?.kind === "identifier" && macros.has(id.text) === (directive === "ifdef" || directive === "elifdef");
    } finally {
      quiet = false;
      for (const m of altMacroSets[p]) macros.delete(m.name);
      for (const m of saved) macros.set(m.name, m);
    }
  }

  function evalCondition(ctx: Context, args: Token[]): boolean {
    const expanded = expandAll(args.map(toPP), true);
    const evaluated = evaluateExpression(expanded);
    if (!evaluated.ok) {
      const first = args[0];
      const last = args[args.length - 1];
      diag(ctx.file.fileId, first?.start ?? 0, last?.end ?? 0, message("pp.badCondition", { reason: evaluated.error }));
      return false;
    }
    return evaluated.value !== 0;
  }

  function defineMacro(ctx: Context, args: Token[]): void {
    const nameToken = args[0];
    if (!nameToken || nameToken.kind !== "identifier") {
      diag(ctx.file.fileId, nameToken?.start ?? 0, nameToken?.end ?? 0, message("pp.macroNameMissing"));
      return;
    }
    let params: string[] | null = null;
    let variadic = false;
    let bodyStart = 1;
    const open = args[1];
    if (open && open.text === "(" && !open.leadingSpace) {
      params = [];
      let i = 2;
      for (; i < args.length; i += 1) {
        const t = args[i];
        if (t.text === ")") break;
        if (t.text === ",") continue;
        if (t.text === "...") {
          variadic = true;
          continue;
        }
        if (t.kind === "identifier") params.push(t.text);
      }
      bodyStart = i + 1;
    }
    const definition: MacroDefinition = {
      name: nameToken.text,
      params,
      variadic,
      body: args.slice(bodyStart).map(toPP),
      location: { fileId: ctx.file.fileId, start: nameToken.start, end: nameToken.end },
      predefined: false,
    };
    recordBodyUses(definition);
    macros.set(definition.name, definition);
    result.macroDefinitions.push(definition);
  }

  // Identifiers of a replacement list that can name a macro: not a parameter,
  // not an operand of `#` or `##` (those are never expanded).
  function recordBodyUses(definition: MacroDefinition): void {
    const { body, params } = definition;
    for (let i = 0; i < body.length; i += 1) {
      const t = body[i];
      if (t.kind !== "identifier" || params?.includes(t.text) || (definition.variadic && t.text === "__VA_ARGS__")) continue;
      if (body[i - 1]?.text === "#" || body[i - 1]?.text === "##" || body[i + 1]?.text === "##") continue;
      result.macroBodyUses.push({
        name: t.text,
        location: { fileId: t.fileId, start: t.start, end: t.end },
        definition: macros.get(t.text) ?? null,
        member: body[i - 1]?.text === ".",
      });
    }
  }

  function includeFile(ctx: Context, hash: Token, args: Token[], line: number, withPragmas: boolean): void {
    let literal = "";
    let angled = false;
    let tokens = args;
    if (tokens[0] && tokens[0].kind !== "string" && tokens[0].text !== "<") {
      tokens = expandAll(args.map(toPP), false);
    }
    if (tokens[0]?.kind === "string") {
      literal = tokens[0].text.slice(1, -1);
    } else if (tokens[0]?.text === "<") {
      angled = true;
      const closeIndex = tokens.findIndex((t) => t.text === ">");
      const first = tokens[0];
      const close = tokens[closeIndex];
      literal = close && first.fileId === close.fileId && first.fileId === ctx.file.fileId
        ? ctx.file.text.slice(first.end, close.start)
        : tokens.slice(1, closeIndex < 0 ? undefined : closeIndex).map((t) => t.text).join("");
    }
    if (!literal) {
      diag(ctx.file.fileId, hash.start, args[args.length - 1]?.end ?? hash.end, message("pp.malformedInclude"));
      return;
    }
    const target = input.resolveInclude(literal, ctx.file.fileId, angled);
    const record: IncludeRecord = { fromFileId: ctx.file.fileId, line, literal, angled, targetFileId: target, skippedByGuard: false };
    result.includes.push(record);
    if (!target) {
      diag(ctx.file.fileId, args[0]?.start ?? hash.start, args[args.length - 1]?.end ?? hash.end, message("pp.includeNotFound", { path: literal }));
      return;
    }
    const guard = guardedFiles.get(target);
    if ((guard && macros.has(guard)) || pragmaOnceFiles.has(target)) {
      record.skippedByGuard = true;
      return;
    }
    if (stack.length >= maxDepth) {
      diag(ctx.file.fileId, hash.start, hash.end, message("pp.includeDepth"), "error");
      return;
    }
    const file = result.files.get(target) ?? input.loadFile(target);
    if (!file) {
      diag(ctx.file.fileId, hash.start, hash.end, message("pp.includeUnreadable", { path: target }));
      return;
    }
    const pragmasHonored = ctx.pragmasHonored && withPragmas;
    if (interruptible) pendingInclude = { file, pragmasHonored };
    else pushFile(file, undefined, undefined, pragmasHonored);
  }

  // ---- main loop ----
  if (resume) {
    for (const inc of resume.result.includes) input.resolveInclude(inc.literal, inc.fromFileId, inc.angled);
    for (const segment of input.segments) result.files.set(segment.file.fileId, segment.file);
  }
  const segments = resume ? [last!] : input.segments;
  for (const [index, segment] of segments.entries()) {
    atLastSegment = index === segments.length - 1;
    pushFile(segment.file, segment.start, segment.end);
    if (resume) Object.assign(stack[0], resume.guard, { index: resume.consumed.length });
    for (;;) {
      atOutputBoundary = true;
      const first = textSource.next();
      if (!first) break;
      let t: PPToken | null;
      if (first !== INCLUDE_BOUNDARY && (first.kind !== "identifier" || !macros.has(first.text))) t = first;
      else {
        const expansion = expandNext(textSource, false, first);
        t = interruptible ? yield* expansion : finishSteps(expansion);
      }
      if (!t) break;
      result.tokens.push(t);
      addEvidence(t);
    }
  }
  collectDroppedArgs();
  if (checkpoint) {
    if (!resume) cache?.set(key, checkpoint);
    prefixes.set(result, checkpoint.result.tokens);
  }

  return result;
}
