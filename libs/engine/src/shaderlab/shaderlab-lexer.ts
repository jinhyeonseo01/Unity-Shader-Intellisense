// Tokens of ShaderLab, the block language of a .shader around its program
// blocks. Whitespace and comments are trivia: the text between two tokens, so
// the tokens and the source text give back the file exactly. The text of a
// program block (HLSLPROGRAM ... ENDHLSL) is one opaque token; the HLSL
// analysis reads it through the pass units.

import { message, type Message } from "../text/message";

export type ShaderLabTokenKind = "word" | "number" | "string" | "punct" | "program" | "eof";

export type ShaderLabToken = {
  kind: ShaderLabTokenKind;
  text: string; // a string token with its quotes
  start: number;
  end: number;
  newlineBefore: boolean; // the trivia before the token holds a line break
};

export type ShaderLabError = {
  start: number; end: number; message: Message;
  code?: "SL_UNKNOWN_COMMAND" | "SL_BAD_VALUE" | "SL_PROPERTY_DEFAULT";
  allowed?: readonly string[]; // what can be written there
};

const PROGRAM_OPENERS = new Set(["HLSLPROGRAM", "HLSLINCLUDE", "CGPROGRAM", "CGINCLUDE"]);
// A program block ends at the first line that starts with its closing keyword.
const PROGRAM_CLOSE_RE = /^[ \t]*(?:ENDHLSL|ENDCG)\b/;

const isDigit = (c: number) => c >= 48 && c <= 57;
const isWordStart = (c: number) => (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
const isWordPart = (c: number) => isWordStart(c) || isDigit(c);
// No exponent: Unity reads `1e2` as `1` and a name `e2`.
const NUMBER_RE = /\d+\.?\d*|\.\d+/y;
const WORD_TAIL_RE = /[A-Za-z0-9_]*/y;

export function lexShaderLab(text: string): { tokens: ShaderLabToken[]; errors: ShaderLabError[] } {
  const tokens: ShaderLabToken[] = [];
  const errors: ShaderLabError[] = [];
  const n = text.length;
  let i = 0;
  let newline = false;
  const push = (kind: ShaderLabTokenKind, start: number, end: number) => {
    tokens.push({ kind, text: text.slice(start, end), start, end, newlineBefore: newline });
    newline = false;
  };
  const lineEnd = (from: number) => {
    const at = text.indexOf("\n", from);
    return at < 0 ? n : at;
  };

  while (i < n) {
    const c = text.charCodeAt(i);
    if (c === 10) {
      newline = true;
      i += 1;
      continue;
    }
    if (c === 32 || c === 9 || c === 13 || c === 11 || c === 12 || c === 0xfeff) {
      i += 1;
      continue;
    }
    if (c === 47 && text[i + 1] === "/") {
      i = lineEnd(i);
      continue;
    }
    if (c === 47 && text[i + 1] === "*") {
      const close = text.indexOf("*/", i + 2);
      const end = close < 0 ? n : close + 2;
      if (close < 0) errors.push({ start: i, end: i + 2, message: message("sl.unterminatedComment") });
      if (text.slice(i, end).includes("\n")) newline = true;
      i = end;
      continue;
    }
    const start = i;
    if (c === 34) {
      i += 1;
      while (i < n && text[i] !== '"' && text[i] !== "\n") i += text[i] === "\\" ? 2 : 1;
      if (text[i] === '"') i += 1;
      else errors.push({ start, end: i, message: message("sl.unterminatedString") });
      push("string", start, i);
      continue;
    }
    if (isDigit(c) || (c === 46 && isDigit(text.charCodeAt(i + 1)))) {
      NUMBER_RE.lastIndex = i;
      NUMBER_RE.exec(text);
      i = NUMBER_RE.lastIndex;
      // Property types start with a digit: 2D, 2DArray, 3D.
      if (isWordStart(text.charCodeAt(i))) {
        WORD_TAIL_RE.lastIndex = i;
        WORD_TAIL_RE.exec(text);
        i = WORD_TAIL_RE.lastIndex;
        push("word", start, i);
      } else push("number", start, i);
      continue;
    }
    if (isWordStart(c)) {
      while (i < n && isWordPart(text.charCodeAt(i))) i += 1;
      push("word", start, i);
      if (PROGRAM_OPENERS.has(text.slice(start, i))) i = lexProgram(i);
      continue;
    }
    i += 1;
    push("punct", start, i);
  }
  tokens.push({ kind: "eof", text: "", start: n, end: n, newlineBefore: newline });
  return { tokens, errors };

  // The program token runs from the opening keyword to the start of the line
  // that closes it; the closing keyword is the next word token.
  function lexProgram(from: number): number {
    let lineStart = lineEnd(from) + 1;
    while (lineStart < n) {
      const end = lineEnd(lineStart);
      if (PROGRAM_CLOSE_RE.test(text.slice(lineStart, end))) {
        push("program", from, lineStart);
        return lineStart;
      }
      lineStart = end + 1;
    }
    const opener = tokens[tokens.length - 1];
    errors.push({ start: opener.start, end: opener.end, message: message("sl.unclosedProgram", { opener: opener.text, closer: opener.text.startsWith("CG") ? "ENDCG" : "ENDHLSL" }) });
    push("program", from, n);
    return n;
  }
}
