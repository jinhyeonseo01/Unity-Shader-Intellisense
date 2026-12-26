// The column each line of a shader file belongs at, from the brackets around
// it as written: in every #if branch, with no macro expanded. A line that goes
// on with a statement keeps its place beside the statement's first line, since
// people align arguments by hand. Where the branches of an #if leave different
// blocks open, the depth of what follows is unknown and its lines stay as they are.

import { lex } from "../lexer/lexer";
import type { Token } from "../lexer/tokens";
import { lexShaderLab } from "../shaderlab/shaderlab-lexer";
import { isShaderFile, parseShaderLab } from "../shaderlab/shaderlab-parser";
import type { SourceFile } from "../text/source-file";

const COMMENTS = /\/\/(?:\\\n|[^\n])*|\/\*[\s\S]*?(?:\*\/|$)/g;
/** The words that stand before a condition in parentheses and the statement it is for. */
export const HEADS: ReadonlySet<string> = new Set(["if", "for", "while", "switch"]);

/** A line as written. `follows`: the line whose comment or `\` it goes on with. */
type Line = { first: number; column: number; follows: number | null; blank: boolean };

/** A bracket, or a pair of macros such as CBUFFER_START and CBUFFER_END, that is open at a line.
 *  `at`: the column of its closer. `inner`: the column of its statements, `null` where lines only move by `shift`.
 *  `written`: the column the opening line had. `from`: the column its statements had, once one was seen.
 *  `either`: its statements stand under the opening line or one step in, as the first one does. */
type Scope = {
  kind: "file" | "block" | "switch" | "macro" | "values"; closer: string;
  at: number; inner: number | null; shift: number; written: number; from: number | null; either: boolean;
  label: { at: number; written: number } | null;
  statement: Statement | null; heads: Head[]; ifs: { at: number; outer: Head[] }[];
};
/** `words`: what it has so far outside brackets, which tells a macro on a line of its own from a statement that goes on. */
type Statement = { first: string; at: number; shift: number; words: string };
/** An `if`, `else` or loop whose body has not ended. */
type Head = { kind: string; at: number; written: number };
/** `frozen`: how many scopes were open where the lines began to be left alone, and what they were. */
type State = { scopes: Scope[]; frozen: { depth: number; shape: string } | null };
/** An `#if` that is open. `step`: how far its code stands in from the code around it, and `from`: the column that code had,
 *  once a line of it was seen. */
type Condition = { line: number; column: number; written: number; step: number | null; from: number; depth: number; before: State; ends: State[]; otherwise: boolean };

const copy = ({ scopes, frozen }: State): State => ({
  scopes: scopes.map((scope) => ({ ...scope, heads: [...scope.heads], ifs: [...scope.ifs], statement: scope.statement && { ...scope.statement } })), frozen,
});
const shapeOf = ({ scopes }: State) => scopes.map(({ kind, closer }) => kind + closer).join();

function readLines(file: SourceFile, tabSize: number): Line[] {
  const lines: Line[] = [];
  for (let number = 1; number <= file.lineCount; number += 1) {
    const text = file.lineText(number);
    const indent = /^[ \t]*/.exec(text)![0];
    let column = 0;
    for (const char of indent) column = char === "\t" ? column + tabSize - column % tabSize : column + 1;
    lines.push({ first: file.lineStartOffset(number) + indent.length, column, follows: null, blank: !text.trim() });
  }
  return lines;
}

/** Marks the lines that begin inside a comment, or after a line that ends in `\`. */
function markFollowing(file: SourceFile, lines: Line[], tokens: readonly { start: number; end: number }[], start: number, end: number, splices: boolean): void {
  let from = start;
  for (const token of [...tokens, { start: end, end }]) {
    for (const comment of token.start > from ? file.text.slice(from, token.start).matchAll(COMMENTS) : []) {
      const first = file.lineOf(from + comment.index);
      const last = file.lineOf(from + comment.index + comment[0].length);
      for (let line = first + 1; line <= last; line += 1) lines[line - 1].follows = first - 1;
    }
    from = token.end;
  }
  if (!splices) return;
  for (let line = file.lineOf(start); line < file.lineOf(end); line += 1) {
    if (file.lineText(line).endsWith("\\")) lines[line].follows ??= lines[line - 1].follows ?? line - 1;
  }
}

/** The macros that open a part closed by another macro, by the offset of the first. */
function macroPairs(tokens: readonly Token[]): Map<number, string> {
  const pairs = new Map<number, string>();
  let waiting: { closer: string; start: number }[] = [];
  for (const { text, start, atLineStart, kind } of tokens) {
    if (!atLineStart || kind !== "identifier") continue;
    const closer = text.replace(/(^|_)(?:BEGIN|START)(?=_|$)/, "$1END");
    if (closer !== text) waiting.push({ closer, start });
    else {
      // GLOBAL_CBUFFER_START is also closed by CBUFFER_END.
      const at = waiting.map(({ closer: other }) => other === text || other.endsWith(`_${text}`)).lastIndexOf(true);
      if (at < 0) continue;
      pairs.set(waiting[at].start, text);
      waiting = waiting.slice(0, at);
    }
  }
  return pairs;
}

/** Whether what a statement has so far can stand alone without `;`: a macro name, calls of macros, attributes. */
const standsAlone = ({ first, words }: Statement) => first !== "return" && /^(?:\[\])*(?:w|(?:w\(\))*)$/.test(words);
const innermost = (scopes: readonly Scope[], closer: string) => scopes.map((scope) => scope.closer).lastIndexOf(closer);

/** Sets the columns of the lines from `start` to `end`, which hold HLSL, at the column of the line above them. */
function indentHlsl(file: SourceFile, lines: Line[], columns: (number | null)[], start: number, end: number, unit: number): void {
  const tokens = lex(file, { start, end });
  markFollowing(file, lines, tokens, start, end, true);
  const pairs = macroPairs(tokens);
  const firstLine = file.lineOf(start) - 1;
  const lastLine = file.lineOf(Math.max(start, end - 1)) - 1;
  const open = (kind: Scope["kind"], closer: string, at: number, inner: number | null, shift: number, written: number): Scope =>
    ({ kind, closer, at, inner, shift, written, from: null, either: false, label: null, statement: null, heads: [], ifs: [] });
  const base = columns[firstLine - 1] ?? 0;
  let state: State = { scopes: [open("file", "", base, base, 0, (lines[firstLine - 1]?.column ?? 0) - 1)], frozen: null };
  if (!isShaderFile(file.fileId)) state.scopes[0].from = 0;
  const conditions: Condition[] = [];
  let comments: number[] = [];
  let aside = null as { line: number; column: number; shift: number } | null;
  const top = () => state.scopes.at(-1)!;
  /** Where a statement of the innermost scope begins that was written at a column. Code inside of a conditional
   *  stands beside the code around it or one step in, which the first line of each scope and conditional tells. */
  const contentOf = (scope: Scope, written: number): number => {
    if (scope.inner === null) return written + scope.shift;
    if (scope.either) {
      scope.either = false;
      if (written > scope.written) scope.inner += unit;
    }
    const around = conditions.filter(({ depth }) => depth === state.scopes.length);
    scope.from ??= around.length ? Math.min(written, around[0].written > scope.written ? around[0].written : Infinity, scope.written + unit) : written;
    let from = scope.from;
    let steps = 0;
    for (const [index, condition] of around.entries()) {
      const next = around[index + 1]?.written ?? written;
      if (condition.step === null) {
        condition.step = next > from + 1 ? unit : 0;
        condition.from = Math.max(from, next);
      }
      // Functions often stand with the code around a conditional whose declarations step in.
      if (written === from) break;
      from = condition.from;
      steps += condition.step;
    }
    return (scope.label ? scope.label.at + unit : scope.inner) + steps;
  };

  const finish = (scope: Scope) => {
    scope.ifs = scope.heads.flatMap(({ kind, at }, index) => kind === "if" ? [{ at, outer: scope.heads.slice(0, index) }] : []);
    scope.heads = [];
    scope.statement = null;
  };

  const directive = (index: number, name: string): void => {
    const line = lines[index];
    const scope = top();
    const parent = conditions.at(-1);
    if (/^(?:elif|else|endif)/.test(name) && parent) {
      columns[index] = state.frozen ? line.column : parent.column;
      parent.ends.push(state);
      if (name !== "endif") {
        parent.otherwise ||= name === "else";
        state = copy(parent.before);
        return;
      }
      conditions.pop();
      if (!parent.otherwise) parent.ends.push(parent.before);
      const shapes = parent.ends.map(shapeOf);
      if (shapes.every((shape) => shape === shapes[0])) state = parent.ends.at(-1)!; // an `else` before the #endif says nothing of what follows without it
      else {
        const { before } = parent;
        const back = before.frozen && parent.ends.find((end) => shapeOf(end) === before.frozen!.shape);
        state = back ? { scopes: back.scopes, frozen: null } : {
          scopes: parent.ends.reduce((a, b) => b.scopes.length > a.scopes.length ? b : a).scopes,
          frozen: before.frozen ?? { depth: before.scopes.length, shape: shapeOf(before) },
        };
        if (!before.frozen) for (let at = parent.line; at <= index; at += 1) columns[at] = lines[at].column;
      }
      return;
    }
    const outer = parent?.depth === state.scopes.length ? parent : undefined;
    const conditional = /^if/.test(name);
    /** Conditionals stand at the left edge, under the bracket or with the code, and what is inside of them steps in or
     *  does not. None of these is wrong, so a directive moves only together with the lines around it. */
    const directiveColumn = (): number => {
      if (state.frozen || line.column === 0) return line.column;
      if (outer && outer.written > 0) {
        const step = line.column - outer.written;
        return outer.column + (outer.column === outer.written ? step : Math.sign(step) * unit);
      }
      if (scope.inner === null || (!outer && !conditional)) return contentOf(scope, line.column);
      if (outer && scope.from === null) return line.column;
      const from = scope.from ?? (line.column > scope.written ? line.column : scope.written + unit);
      if (line.column >= from) return outer ? scope.inner + line.column - from : contentOf(scope, line.column);
      return outer || scope.inner === from ? line.column : line.column <= scope.written ? scope.at : scope.inner;
    };
    const column = Math.max(0, directiveColumn());
    columns[index] = column;
    if (conditional) {
      conditions.push({ line: index, column, written: line.column, step: null, from: 0, depth: state.scopes.length, before: copy(state), ends: [], otherwise: false });
    }
  };

  /** The column of a line of code, by its first token and what is open before it. */
  const place = (token: Token, line: Line): number => {
    let scope = top();
    const { text } = token;
    if (text === "}") {
      const at = innermost(state.scopes, "}");
      if (state.frozen && at < state.frozen.depth) state.frozen = null;
      scope = state.scopes[at] ?? scope;
      return scope.inner === null || at < 0 ? line.column + scope.shift : scope.at;
    }
    if (scope.inner === null) return line.column + scope.shift;
    if (scope.kind === "macro" && text === scope.closer) return scope.at;
    const { statement } = scope;
    if (statement) {
      if (text === "{") return statement.at;
      if (!standsAlone(statement) || (token.kind === "punct" && !/^(?:\[|\+\+|--)$/.test(text))) return line.column + statement.shift;
      if (/^(?:\[\])+$/.test(statement.words)) scope.statement = null; // attributes belong to what follows
      else finish(scope);
    }
    if (text === "else" && scope.ifs.length) return scope.ifs.at(-1)!.at;
    const head = scope.heads.at(-1);
    // Loops over the dimensions of an array are often written below each other.
    if (head) return text === "{" || (text === "for" && head.kind === "for" && line.column <= head.written) ? head.at : head.at + unit;
    if (scope.kind === "switch") {
      if (text === "case" || text === "default") {
        scope.label ??= { at: line.column <= scope.written ? scope.at : scope.inner, written: line.column };
        return scope.label.at;
      }
      // The block of a case and the `break` after it stand under the label or one step in.
      if ((text === "{" || text === "break") && scope.label && line.column <= scope.label.written) return scope.label.at;
    }
    return contentOf(scope, line.column);
  };

  const advance = (token: Token, before: Token | undefined, column: number, line: Line): void => {
    const scope = top();
    const { text } = token;
    const shift = column - line.column;
    if (text === "(" || text === "[" || (text === "{" && (scope.inner === null || /^(?:=|,|return)$/.test(before?.text ?? "")))) {
      if (scope.inner !== null) {
        scope.statement ??= { first: text, at: column, shift, words: "" };
        scope.statement.words += text === "[" ? "[]" : text === "(" ? "()" : "{}";
      }
      state.scopes.push(open("values", text === "(" ? ")" : text === "[" ? "]" : "}", column, null, shift, line.column));
    } else if (text === "{") {
      const head = scope.heads.at(-1);
      const at = token.start === line.first ? column : scope.statement?.at ?? head?.at ?? column;
      const either = scope.statement?.first === "namespace";
      state.scopes.push({ ...open(head?.kind === "switch" ? "switch" : "block", "}", at, either ? at : at + unit, 0, line.column), either });
    } else if (text === ")" || text === "]" || text === "}") {
      const at = innermost(state.scopes, text);
      if (at < 0) throw new Unbalanced();
      const closed = state.scopes[at];
      if (state.scopes.slice(at + 1).some(({ kind }) => kind !== "macro")) throw new Unbalanced();
      state.scopes.length = at;
      const outer = top();
      if (closed.inner !== null) finish(outer);
      else if (text === ")" && outer.statement && HEADS.has(outer.statement.first)) {
        outer.heads.push({ kind: outer.statement.first, at: outer.statement.at, written: outer.statement.at - outer.statement.shift });
        outer.statement = null;
      }
    } else if (scope.inner === null) {
      return;
    } else if (text === ";") finish(scope);
    // Attributes and macros such as UNITY_BRANCH stand before the statement they are about.
    else if (scope.statement && !(HEADS.has(text) && standsAlone(scope.statement))) {
      if (text === ":" && scope.kind === "switch" && /^(?:case|default)$/.test(scope.statement.first)) scope.statement = null;
      else scope.statement.words += token.kind === "identifier" ? "w" : "_";
    } else if (text === "else") {
      const matching = scope.ifs.at(-1);
      scope.heads = [...matching?.outer ?? [], { kind: "else", at: matching?.at ?? column, written: line.column }];
      scope.ifs = [];
    } else if (text === "do") scope.heads.push({ kind: "do", at: column, written: line.column });
    else {
      scope.ifs = [];
      scope.statement = { first: text, at: column, shift, words: token.kind === "identifier" ? "w" : "_" };
    }
  };

  /** Lines may go on with the comment at the end of this one. `ends`: where its last line does. */
  const noteComment = (index: number, ends: number): void => {
    const { column } = lines[index];
    if (/^[ \t]*\/\//.test(file.text.slice(tokens[next - 1].end, ends))) aside = { line: index, column, shift: (columns[index] ?? column) - column };
  };
  const endOf = (index: number) => index + 1 < lines.length ? file.lineStartOffset(index + 2) : end;

  let next = 0;
  const readLine = (index: number) => { while (next < tokens.length && tokens[next].start < endOf(index)) next += 1; };
  for (let index = firstLine; index <= lastLine; index += 1) {
    const line = lines[index];
    if (line.blank && line.follows === null) continue;
    const from = next;
    readLine(index);
    const token = from < next ? tokens[from] : undefined;
    if (line.follows !== null) {
      columns[index] = null;
    } else if (!token || (token.start > line.first && file.text[line.first] === "/")) {
      // A comment stands with what it is written above, which is known at the next line.
      if (!token) {
        // Lines that go on with the comment at the end of a line of code stay beside it.
        if (aside?.line === index - 1 && line.column >= aside.column + 2 * unit) {
          columns[index] = line.column + aside.shift;
          aside.line = index;
        } else comments.push(index);
        continue;
      }
      columns[index] = state.frozen ? line.column : contentOf(top(), line.column);
    } else if (token.kind === "hash") {
      const beside = comments.filter((comment) => lines[comment].column === line.column);
      for (const comment of comments) {
        const { column } = lines[comment];
        if (column !== line.column) columns[comment] = state.frozen || column === 0 ? column : contentOf(top(), column);
      }
      directive(index, tokens[from + 1]?.atLineStart === false ? tokens[from + 1].text : "");
      for (const comment of beside) columns[comment] = columns[index];
      comments = [];
    }
    if (token?.kind === "hash") {
      const directiveLine = index;
      // The directive goes on to the last line that a `\` joins to it.
      while (lines[index + 1]?.follows === directiveLine) index += 1;
      readLine(index);
      noteComment(directiveLine, endOf(index));
      continue;
    }
    if (line.follows === null) {
      const scope = top();
      const continues = scope.inner === null || scope.statement !== null;
      const wasFrozen = state.frozen !== null;
      const placed = token ? place(token, line) : line.column;
      const column = state.frozen ? line.column : Math.max(0, placed);
      columns[index] = column;
      const closes = token?.text === "}" || (top().kind === "macro" && token?.text === top().closer);
      for (const comment of comments) {
        const written = lines[comment].column;
        columns[comment] = wasFrozen ? written : continues && scope.statement !== null ? written + column - line.column
          : closes || (/^(?:case|default)$/.test(token?.text ?? "") && written > line.column) ? contentOf(scope, written)
          : scope.inner === null ? written + scope.shift : column;
      }
      comments = [];
    }
    const column = columns[index] ?? line.column;
    if (!token) continue;
    noteComment(index, endOf(index));
    const opener = top().statement === null && top().inner !== null && pairs.get(token.start);
    if (top().kind === "macro" && token.text === top().closer) state.scopes.pop();
    for (let at = from; at < next; at += 1) advance(tokens[at], tokens[at - 1], column, line);
    if (opener && top().statement && standsAlone(top().statement!)) {
      finish(top());
      state.scopes.push({ ...open("macro", opener, column, column, 0, line.column), either: true });
    }
  }
  if (!state.frozen && state.scopes.some(({ kind }) => kind === "block" || kind === "switch" || kind === "values")) throw new Unbalanced();
  for (const comment of comments) columns[comment] = state.frozen ? lines[comment].column : contentOf(top(), lines[comment].column);
}

/** The brackets do not pair up, so no line's depth is known. */
class Unbalanced extends Error {}

/** Sets the columns of the ShaderLab lines, where each line is a statement and only brackets count. */
function indentShaderLab(file: SourceFile, lines: Line[], columns: (number | null)[], unit: number): void {
  const { tokens } = lexShaderLab(file.text);
  markFollowing(file, lines, tokens, 0, file.text.length, false);
  const scopes = [{ closer: "", at: 0, inner: 0 as number | null, shift: 0 }];
  let next = 0;
  for (const [index, line] of lines.entries()) {
    const ends = index + 1 < lines.length ? file.lineStartOffset(index + 2) : file.text.length;
    const from = next;
    while (next < tokens.length && tokens[next].start < ends && tokens[next].kind !== "eof") next += 1;
    const program = tokens[from - 1];
    if (line.blank || line.follows !== null || (program?.kind === "program" && line.first < program.end)) continue;
    const scope = scopes.at(-1)!;
    const closes = tokens[from]?.start === line.first && tokens[from].text === scope.closer;
    const column = scope.inner === null ? line.column + scope.shift : closes ? scope.at : scope.inner;
    columns[index] = Math.max(0, column);
    for (const { kind, text } of tokens.slice(from, next)) {
      if (kind !== "punct") continue;
      if (text === "{") scopes.push({ closer: "}", at: column, inner: column + unit, shift: 0 });
      else if (text === "(" || text === "[") scopes.push({ closer: text === "(" ? ")" : "]", at: column, inner: null, shift: column - line.column });
      else if (/[)\]}]/.test(text) && scopes.pop()!.closer !== text) throw new Unbalanced();
    }
  }
  if (scopes.length > 1) throw new Unbalanced();
}

/** By line number less one, the column each line belongs at, `null` for one to leave alone, and whether it goes on with a comment or a macro. */
export function lineColumns(file: SourceFile, tabSize: number): { columns: (number | null)[]; follows: boolean[] } {
  const lines = readLines(file, tabSize);
  const columns: (number | null)[] = lines.map(() => null);
  const attempt = (first: number, last: number, indent: () => void) => {
    try {
      indent();
    } catch (error) {
      if (!(error instanceof Unbalanced)) throw error;
      columns.fill(null, first, last);
    }
  };
  if (isShaderFile(file.fileId)) {
    attempt(0, lines.length, () => {
      indentShaderLab(file, lines, columns, tabSize);
      for (const { start, end } of parseShaderLab(file).programBlocks) {
        const first = file.lineOf(start) - 1;
        attempt(first, file.lineOf(end) - 1, () => indentHlsl(file, lines, columns, start, end, tabSize));
      }
    });
  } else attempt(0, lines.length, () => indentHlsl(file, lines, columns, 0, file.text.length, tabSize));
  for (const [index, { follows, column }] of lines.entries()) {
    const shift = follows === null ? null : (columns[follows] ?? lines[follows].column) - lines[follows].column;
    if (shift !== null) columns[index] = Math.max(0, column + shift);
  }
  return { columns, follows: lines.map(({ follows }) => follows !== null) };
}
