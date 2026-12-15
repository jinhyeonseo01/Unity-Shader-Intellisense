// Hand-written HLSL/C lexer. Handles line splices (backslash-newline), both
// comment forms, numeric suffixes (h/f/u/l, hex, exponents) and punctuators.
// Token offsets always refer to the original source text.

import type { SourceFile } from "../text/source-file";
import { PUNCTUATORS, type Token, type TokenKind } from "./tokens";

const PUNCT_BY_FIRST = new Map<string, string[]>();
for (const p of PUNCTUATORS) {
  const list = PUNCT_BY_FIRST.get(p[0]) || [];
  list.push(p);
  PUNCT_BY_FIRST.set(p[0], list);
}

function isIdentStart(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95;
}

function isIdentPart(code: number): boolean {
  return isIdentStart(code) || (code >= 48 && code <= 57);
}

function isDigit(code: number): boolean {
  return code >= 48 && code <= 57;
}

export type LexOptions = {
  start?: number; // first offset to lex (default 0)
  end?: number; // exclusive end offset (default text length)
};

export function lex(file: SourceFile, options: LexOptions = {}): Token[] {
  const text = file.text;
  const end = options.end ?? text.length;
  let pos = options.start ?? 0;
  // A byte order mark at the start of the file is not a token.
  if (pos === 0 && text.charCodeAt(0) === 0xfeff) pos = 1;
  const tokens: Token[] = [];
  let atLineStart = true;
  let leadingSpace = false;

  // Skip line splices at `p`, returning the next real character offset.
  const skipSplices = (p: number): number => {
    while (p < end && text.charCodeAt(p) === 92 /* \ */ && text.charCodeAt(p + 1) === 10) p += 2;
    return p;
  };
  const charAt = (p: number): number => (p < end ? text.charCodeAt(p) : -1);

  while (pos < end) {
    pos = skipSplices(pos);
    if (pos >= end) break;
    const code = text.charCodeAt(pos);

    if (code === 10) {
      atLineStart = true;
      leadingSpace = false;
      pos += 1;
      continue;
    }
    if (code === 32 || code === 9 || code === 13 || code === 11 || code === 12) {
      leadingSpace = true;
      pos += 1;
      continue;
    }
    // Comments
    if (code === 47 /* / */) {
      const next = skipSplices(pos + 1);
      if (charAt(next) === 47) {
        // line comment: ends at an unspliced newline
        let p = next + 1;
        while (p < end) {
          p = skipSplices(p);
          if (p >= end || text.charCodeAt(p) === 10) break;
          p += 1;
        }
        pos = p;
        leadingSpace = true;
        continue;
      }
      if (charAt(next) === 42 /* * */) {
        const close = text.indexOf("*/", next + 1);
        pos = close < 0 || close >= end ? end : close + 2;
        leadingSpace = true;
        continue;
      }
    }

    const tokenStart = pos;
    let kind: TokenKind;
    let tokenText: string;

    if (isIdentStart(code)) {
      let p = pos;
      let out = "";
      while (p < end) {
        p = skipSplices(p);
        const c = charAt(p);
        if (c < 0 || !isIdentPart(c)) break;
        out += text[p];
        p += 1;
      }
      kind = "identifier";
      tokenText = out;
      pos = p;
    } else if (isDigit(code) || (code === 46 /* . */ && isDigit(charAt(skipSplices(pos + 1))))) {
      // pp-number: digits, letters, '.', and exponent signs
      let p = pos;
      let out = "";
      while (p < end) {
        p = skipSplices(p);
        const c = charAt(p);
        if (c < 0) break;
        const ch = text[p];
        if (isIdentPart(c) || ch === ".") {
          out += ch;
          p += 1;
          continue;
        }
        const isHex = /^0[xX]/.test(out);
        if ((ch === "+" || ch === "-") && ((!isHex && /[eE]$/.test(out)) || /[pP]$/.test(out))) {
          out += ch;
          p += 1;
          continue;
        }
        break;
      }
      kind = "number";
      tokenText = out;
      pos = p;
    } else if (code === 34 /* " */ || code === 39 /* ' */) {
      const quote = code;
      let p = pos + 1;
      let out = text[pos];
      while (p < end) {
        p = skipSplices(p);
        const c = charAt(p);
        if (c < 0 || c === 10) break;
        out += text[p];
        p += 1;
        if (c === 92 && p < end) {
          out += text[p];
          p += 1;
          continue;
        }
        if (c === quote) break;
      }
      kind = quote === 34 ? "string" : "char";
      tokenText = out;
      pos = p;
    } else {
      const ch = text[pos];
      const candidates = PUNCT_BY_FIRST.get(ch);
      let matched: string | null = null;
      if (candidates) {
        for (const candidate of candidates) {
          let p = pos;
          let ok = true;
          for (let i = 0; i < candidate.length; i += 1) {
            p = skipSplices(p);
            if (text[p] !== candidate[i] || p >= end) {
              ok = false;
              break;
            }
            p += 1;
          }
          if (ok) {
            matched = candidate;
            pos = p;
            break;
          }
        }
      }
      if (matched) {
        kind = matched === "#" && atLineStart ? "hash" : "punct";
        tokenText = matched;
      } else {
        kind = "other";
        tokenText = ch;
        pos += 1;
      }
    }

    tokens.push({
      kind,
      text: tokenText,
      fileId: file.fileId,
      start: tokenStart,
      end: pos,
      atLineStart,
      leadingSpace,
    });
    atLineStart = false;
    leadingSpace = false;
  }

  return tokens;
}

// A SourceFile's text never changes (an edit makes a new SourceFile), so its
// tokens stay valid for as long as the file object lives. The preprocessor
// reads the same unchanged headers in every analysis, every pass of a shader
// and every include-fetching round; keeping their tokens here lexes each one
// once. Tokens are shared between those runs, which is safe because nothing
// writes to a token after lexing (Token's fields are readonly; the
// preprocessor copies a token before giving it macro state).
const fileTokenCache = new WeakMap<SourceFile, Map<string, readonly Token[]>>();

/** Tokens of `file` (or of the range `start`..`end`), lexed once per file object and range. */
export function fileTokens(file: SourceFile, start = 0, end = file.text.length): readonly Token[] {
  let byRange = fileTokenCache.get(file);
  if (!byRange) {
    byRange = new Map();
    fileTokenCache.set(file, byRange);
  }
  const key = `${start}:${end}`;
  let tokens = byRange.get(key);
  if (!tokens) {
    tokens = lex(file, { start, end });
    byRange.set(key, tokens);
  }
  return tokens;
}
