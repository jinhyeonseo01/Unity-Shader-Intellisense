// The text of one declaration, cut out of a file by its braces.
import { fileTokens } from "@clerin/shader-engine/lexer/lexer";
import type { Token } from "@clerin/shader-engine/lexer/tokens";
import type { SourceFile } from "@clerin/shader-engine/text/source-file";

/** The top-level declarations of a file, each from its first token to its last, without the directives. */
function* declarationsIn(file: SourceFile): Generator<Token[]> {
  let depth = 0;
  let tokens: Token[] = [];
  let directive = false;
  for (const token of fileTokens(file)) {
    if (token.atLineStart) directive = token.kind === "hash";
    if (directive || token.kind === "eof") continue;
    tokens.push(token);
    if (/^[({[]$/.test(token.text)) depth++;
    else if (/^[)}\]]$/.test(token.text)) depth--;
    // A struct goes on to its semicolon; one that stands alone after a function does no harm.
    if (depth > 0 || (token.text !== ";" && token.text !== "}")) continue;
    if (token.text === "}" && /^(?:struct|class|cbuffer|typedef|static|const)$/.test(tokens[0].text)) continue;
    yield tokens;
    depth = 0;
    tokens = [];
  }
}

/** The declaration with the line in it, and the line it starts at (both from 1); null between two. */
export function declarationAt(file: SourceFile, line: number): { text: string; line: number } | null {
  for (const tokens of declarationsIn(file)) {
    const [first, last] = [file.lineOf(tokens[0].start), file.lineOf(tokens.at(-1)!.end)];
    if (first > line) return null;
    if (last >= line) return { text: file.text.slice(file.offsetOf({ line: first, col: 1 }), tokens.at(-1)!.end), line: first };
  }
  return null;
}
