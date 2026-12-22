// Where a file names shader keywords: in its `#pragma` lines and in the
// conditions of its `#if` branches, compiled or not.

import { fileTokens } from "../lexer/lexer";
import type { SourceFile } from "../text/source-file";

/** 1-based, on one line. */
export type KeywordName = { name: string; line: number; col: number };

const NAMING = new Set(["pragma", "if", "ifdef", "ifndef", "elif"]);

/** The places in the file's directives that name one of `keywords`, in source order. */
export function keywordNames(file: SourceFile, keywords: ReadonlySet<string>): KeywordName[] {
  const names: KeywordName[] = [];
  const tokens = fileTokens(file);
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].kind !== "hash") continue;
    const directive = tokens[i + 1]?.atLineStart ? "" : tokens[i + 1]?.text;
    const naming = NAMING.has(directive);
    while (i + 1 < tokens.length && !tokens[i + 1].atLineStart) {
      const { kind, text, start } = tokens[++i];
      if (naming && kind === "identifier" && keywords.has(text)) names.push({ name: text, ...file.positionOf(start) });
    }
  }
  return names;
}
