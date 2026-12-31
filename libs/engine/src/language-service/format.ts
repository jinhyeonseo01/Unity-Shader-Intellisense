// Formats a shader file by its whitespace alone: indentation, the ends of
// lines, runs of empty lines and the spaces around operators. No line is
// broken or joined and no directive is written anew, so the code compiles to
// the same thing; the result is compared token by token before it is given.

import { lex } from "../lexer/lexer";
import type { Token } from "../lexer/tokens";
import { lexShaderLab } from "../shaderlab/shaderlab-lexer";
import { isShaderFile, parseShaderLab } from "../shaderlab/shaderlab-parser";
import { SourceFile } from "../text/source-file";
import { HEADS, lineColumns } from "./indentation";

/** `maxEmptyLines`: how many empty lines in a row are kept. */
export type FormatOptions = { tabSize: number; insertSpaces: boolean; maxEmptyLines: number };
/** Replaces the text from `start` to `end`, offsets of the file. */
export type FormatEdit = { start: number; end: number; text: string };

const SPACED = new Set(["=", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "<<=", ">>=", "==", "!=", "<=", ">=", "&&", "||", "+", "-", "*", "/", "%"]);
const SIGNS = new Set(["+", "-"]);
// After these an operator is a sign, not a subtraction.
const NOT_OPERANDS = new Set(["return", "case", "else", "do", "operator"]);

const programs = (file: SourceFile) => isShaderFile(file.fileId) ? parseShaderLab(file).programBlocks : [{ start: 0, end: file.text.length }];

/** Offsets of the HLSL from `start` to `end` where a space is missing. `<`, `>`, `&` and `|` have other
 *  meanings or no agreed style, and a directive keeps its text: a space can make another macro of it. */
function missingSpaces(file: SourceFile, { start, end }: { start: number; end: number }): number[] {
  const tokens = lex(file, { start, end });
  const result: number[] = [];
  const opened: number[] = [];
  let cast = false; // whether the last `)` closed what may be a cast, such as `(float)`
  let inDirective = false;
  for (const [index, token] of tokens.entries()) {
    if (token.atLineStart) inDirective = token.kind === "hash";
    if (inDirective) continue;
    const before: Token | undefined = tokens[index - 1];
    const after: Token | undefined = tokens[index + 1];
    const joined = after?.start === token.end;
    if (token.text === "(") opened.push(index);
    else if (token.text === ")") {
      const from = opened.pop();
      cast = from !== undefined && index - from === 2 && tokens[from + 1].kind === "identifier" && !/^(?:\w+|[)\]])$/.test(tokens[from - 1]?.text ?? "");
    }
    if (joined && HEADS.has(token.text) && after.text === "(") result.push(token.end);
    else if (joined && token.text === "," && !/^[,)]$/.test(after.text)) result.push(token.end);
    else if (SPACED.has(token.text) && before) {
      const operand = before.kind === "identifier" ? !NOT_OPERANDS.has(before.text)
        : before.kind === "number" || before.text === "]" || (before.text === ")" && !(cast && SIGNS.has(token.text)));
      if (!operand) continue;
      if (before.end === token.start) result.push(token.start);
      if (joined && !/^[,;)]$/.test(after.text)) result.push(token.end);
    }
  }
  return result;
}

const indentText = (column: number, { tabSize, insertSpaces }: FormatOptions) =>
  insertSpaces ? " ".repeat(column) : "\t".repeat(Math.floor(column / tabSize)) + " ".repeat(column % tabSize);

export function applyEdits(text: string, edits: readonly FormatEdit[]): string {
  let result = "";
  let from = 0;
  for (const { start, end, text: replacement } of edits) {
    result += text.slice(from, start) + replacement;
    from = end;
  }
  return result + text.slice(from);
}

/** A generated file's text in the layout formatting gives it. */
export const formattedText = (file: SourceFile): string => applyEdits(file.text, formatEdits(file, { tabSize: 4, insertSpaces: true, maxEmptyLines: 1 }) ?? []);

/** What the compiler reads of the file: every token, with the places where whitespace means something. */
function meaning(file: SourceFile): string {
  const outside = isShaderFile(file.fileId) ? lexShaderLab(file.text).tokens.filter(({ kind }) => kind !== "program").map(({ text }) => text) : [];
  const inside = programs(file).flatMap(({ start, end }) => {
    let inDirective = false;
    return lex(file, { start, end }).map((token) => {
      if (token.atLineStart) inDirective = token.kind === "hash";
      return (token.atLineStart ? "\n" : inDirective && token.leadingSpace ? " " : "\0") + token.text;
    });
  });
  return `${outside.join("\0")}\0${inside.join("")}\0${file.text.replace(/\s+/g, "")}`;
}

/** The edits that format the file, in order. `null`: the result would not be the same code, so nothing is to change. */
export function formatEdits(file: SourceFile, options: FormatOptions): FormatEdit[] | null {
  const { text } = file;
  const { columns, follows } = lineColumns(file, options.tabSize);
  const spaces = programs(file).flatMap((block) => missingSpaces(file, block));
  const edits: FormatEdit[] = [];
  let space = 0;
  let empty = 0;
  const change = (start: number, end: number, replacement: string) => {
    if (text.slice(start, end) !== replacement) edits.push({ start, end, text: replacement });
  };
  const last = text.trimEnd().length;
  for (let line = 1; line <= file.lineCount; line += 1) {
    const start = file.lineStartOffset(line);
    if (start >= last) break;
    const content = file.lineText(line);
    const end = start + content.length;
    const trimmed = content.trimEnd();
    if (!trimmed) {
      empty = follows[line - 1] ? 0 : empty + 1;
      if (empty > options.maxEmptyLines) edits.push({ start, end: end + 1, text: "" });
      else change(start, end, "");
      continue;
    }
    empty = 0;
    const indent = /^[ \t]*/.exec(content)![0].length;
    const column = columns[line - 1];
    if (column !== null) change(start, start + indent, indentText(column, options));
    for (; space < spaces.length && spaces[space] < end; space += 1) edits.push({ start: spaces[space], end: spaces[space], text: " " });
    // Without the space after it a `\` would join the next line.
    if (!trimmed.endsWith("\\")) change(start + trimmed.length, end, "");
  }
  if (last > 0 && !text.slice(0, last).endsWith("\\")) change(last, text.length, "\n");
  return edits.length && meaning(file) !== meaning(new SourceFile(file.fileId, applyEdits(text, edits))) ? null : edits;
}
