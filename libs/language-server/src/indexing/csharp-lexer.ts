// C# source as tokens, with the literal strings that hold no expression.
// Comments, directives and interpolated text are not code to look in.

/** `start` and `end`: the text between the quotes. */
export type CSharpLiteral = { name: string; start: number; end: number };
export type CSharpToken = { value: string; literal?: CSharpLiteral };

const TRIVIA = /(?:\s+|\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|#[^\n]*)/y;
const IDENTIFIER = /@?[\p{ID_Start}_][\p{ID_Continue}]*/uy;
const STRING = /(?:\$@|@\$|@|\$+)?"|'/y;
const ESCAPE = /\\(?:[uU][\da-fA-F]+|x[\da-fA-F]{1,4}|.)/y;
const ESCAPES = new Map(Object.entries({ "'": "'", '"': '"', "\\": "\\", "0": "\0", a: "\x07",
  b: "\b", f: "\f", n: "\n", r: "\r", t: "\t", v: "\v", e: "\x1b" }));

function escaped(text: string, offset: number): { value: string; end: number } {
  ESCAPE.lastIndex = offset;
  const match = ESCAPE.exec(text)?.[0] ?? "\\";
  const code = match[1];
  if (code === "u" || code === "U" || code === "x") {
    const digits = match.slice(2, code === "u" ? 6 : code === "U" ? 10 : undefined);
    const value = Number.parseInt(digits, 16);
    if (value <= 0x10ffff && digits.length >= (code === "u" ? 4 : code === "U" ? 8 : 1)) {
      return { value: String.fromCodePoint(value), end: offset + digits.length + 2 };
    }
  }
  return { value: ESCAPES.get(code) ?? "\0", end: offset + match.length };
}

function skipTrivia(text: string, offset: number): number {
  TRIVIA.lastIndex = offset;
  while (TRIVIA.exec(text)) offset = TRIVIA.lastIndex;
  return offset;
}

function stringAt(text: string, offset: number, opener: string): { end: number; literal?: CSharpLiteral } {
  const quote = opener.at(-1)!;
  const start = offset + opener.length;
  const interpolated = opener.includes("$");
  const verbatim = opener.includes("@");
  let at = start;
  let name = "";
  if (quote === '"' && !verbatim && text.startsWith('""', at)) {
    while (text[at] === '"') at++;
    const delimiter = text.slice(start - 1, at);
    const close = text.indexOf(delimiter, at);
    if (close < 0) return { end: text.length };
    const content = text.slice(at, close);
    return { end: close + delimiter.length, literal: !interpolated && !content.includes("\n")
      ? { name: content, start: at, end: close } : undefined };
  }
  while (at < text.length) {
    const char = text[at];
    if (char === quote) {
      if (verbatim && text[at + 1] === quote) {
        name += quote;
        at += 2;
        continue;
      }
      return { end: at + 1, literal: quote === '"' && !interpolated && !name.includes("\n")
        ? { name, start, end: at } : undefined };
    }
    if (!verbatim && char === "\\") {
      const escape = escaped(text, at);
      name += escape.value;
      at = escape.end;
    } else if (interpolated && char === "{") {
      at = text[at + 1] === "{" ? at + 2 : skipInterpolation(text, at + 1);
    } else if (!verbatim && char === "\n") {
      return { end: at };
    } else {
      name += char;
      at++;
    }
  }
  return { end: at };
}

function skipInterpolation(text: string, offset: number): number {
  let depth = 1;
  while (offset < text.length) {
    offset = skipTrivia(text, offset);
    STRING.lastIndex = offset;
    const opener = STRING.exec(text)?.[0];
    if (opener) {
      offset = stringAt(text, offset, opener).end;
      continue;
    }
    const char = text[offset++];
    if (char === "{") depth++;
    else if (char === "}" && --depth === 0) break;
  }
  return offset;
}

export function tokenizeCSharp(text: string): CSharpToken[] {
  const tokens: CSharpToken[] = [];
  let at = 0;
  while ((at = skipTrivia(text, at)) < text.length) {
    STRING.lastIndex = at;
    const opener = STRING.exec(text)?.[0];
    if (opener) {
      const { end, literal } = stringAt(text, at, opener);
      tokens.push({ value: "", literal });
      at = end;
      continue;
    }
    IDENTIFIER.lastIndex = at;
    const identifier = IDENTIFIER.exec(text)?.[0];
    const value = identifier ?? (text.startsWith("::", at) ? "::" : text[at]);
    tokens.push({ value: identifier?.replace(/^@/, "") ?? value });
    at += value.length;
  }
  return tokens;
}

/** Whether the offset is in a string that can be a name, or at an edge of its text. */
export const inCSharpString = (text: string, offset: number): boolean =>
  tokenizeCSharp(text).some(({ literal }) => literal && literal.start <= offset && offset <= literal.end);
