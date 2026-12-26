// The text a program is after preprocessing, laid out as its sources are, and
// the source line each line of it came from.
import { tokenLocation } from "../bind/binder";
import { PUNCTUATORS, type Token } from "../lexer/tokens";
import type { PPToken, PreprocessResult } from "../preprocess/preprocessor";
import { SourceFile } from "../text/source-file";
import { formattedText } from "./format";
import type { FileLocation } from "./locations";

export type Preprocessed = {
  text: string;
  /** Where each line of the text came from, a macro's from its call; null for a line that no source line made. */
  sources: (Omit<FileLocation, "length"> | null)[];
  /** By file and 1-based source line, the first line of the text with something written there: an argument is in its call, a `#define` in its first use. */
  first: Map<string, Map<number, number>>;
};

/** Farther apart, two lines of a file get a `#line` between them instead of blank lines. */
const MAX_BLANK_LINES = 8;

/** Whether two tokens would read as another one without a space, as those of different macros can. */
function wouldJoin(before: Token, after: Token): boolean {
  // The source has them side by side.
  if (before.fileId === after.fileId && before.end === after.start) return false;
  if (/\w$/.test(before.text) && /^\w/.test(after.text)) return true;
  if ((before.kind === "number" && after.text === ".") || (before.text === "." && after.kind === "number")) return true;
  const joined = before.text + after.text[0];
  return joined === "//" || joined === "/*" || PUNCTUATORS.includes(joined);
}

/** What stands between two tokens that follow each other on a line. */
export const spaceBetween = (before: Token, after: Token): string => (after.leadingSpace || after.atLineStart || wouldJoin(before, after) ? " " : "");

/** The tokens that get a line of their own when formatted: where a macro writes several statements after each other. */
function statementStarts(tokens: readonly PPToken[]): Set<PPToken> {
  const result = new Set<PPToken>();
  type Open = { text: string; first: PPToken | undefined; ends: boolean; starts: PPToken[] };
  const opened: Open[] = [];
  let ended = false;
  for (const [index, token] of tokens.entries()) {
    const { text, expansion } = token;
    const scope = opened.at(-1);
    if (ended && !/^(?:[;}]|else|while)$/.test(text)) {
      if (scope) scope.starts.push(token);
      else result.add(token);
    }
    ended = text === ";" && expansion !== null && (!scope || scope.text === "{");
    if (/^[{([]$/.test(text)) {
      // After a name there is a type or a buffer, which goes on behind its brace.
      opened.push({ text, first: tokens[index + 1], ends: /^(?:[){};]|else|do)?$/.test(tokens[index - 1]?.text ?? ""), starts: [] });
    } else if (/^[})\]]$/.test(text)) {
      const closed = opened.pop();
      if (text !== "}" || !closed) continue;
      ended = closed.ends && expansion !== null;
      // A block with one statement reads well on one line.
      if (closed.starts.length) for (const start of [closed.first!, ...closed.starts, token]) result.add(start);
    }
  }
  return result;
}

/** What the compiler reads: no directives, comments or skipped code, and every macro expanded. `format`: in the formatter's
 *  layout, with the statements of a macro on lines of their own; else each line as its source has it. */
export function preprocessedText({ tokens, files }: Pick<PreprocessResult, "tokens" | "files">, format = false): Preprocessed {
  const text: string[] = [];
  const sources: Preprocessed["sources"] = [];
  const first: Preprocessed["first"] = new Map();
  const made = (fileId: string, line: number) => {
    if (!first.has(fileId)) first.set(fileId, new Map());
    if (!first.get(fileId)!.has(line)) first.get(fileId)!.set(line, text.length - 1);
  };
  let current = null as Preprocessed["sources"][number];
  let previous: Token | null = null;
  const starts = format ? statementStarts(tokens) : null;
  for (const token of tokens) {
    if (token.kind === "eof") continue;
    const at = tokenLocation(token);
    const file = files.get(at.fileId);
    const { line, col } = file?.positionOf(at.start) ?? { line: 1, col: 1 };
    const above: Preprocessed["sources"][number] = current?.fileId === at.fileId ? current : null;
    if (above?.line === line && !starts?.has(token)) {
      text[text.length - 1] += spaceBetween(previous!, token) + token.text;
    } else if (above?.line === line) {
      text.push(token.text);
      sources.push(above);
    } else {
      const gap = above ? line - above.line - 1 : -1;
      const between = gap < 0 || gap > MAX_BLANK_LINES ? [`#line ${line} "${at.fileId}"`] : Array<string>(gap).fill("");
      text.push(...between, (file ? /^[ \t]*/.exec(file.text.slice(at.start - (col - 1), at.start))![0] : "") + token.text);
      current = { fileId: at.fileId, line, col };
      sources.push(...between.map(() => null), current);
      made(at.fileId, line);
    }
    const written = token.expansion && files.get(token.fileId);
    if (written) made(token.fileId, written.positionOf(token.start).line);
    previous = token;
  }
  const output = { text: text.join("\n"), sources, first };
  return format ? formatted(output) : output;
}

/** The same lines formatted, without the empty ones beside a brace that directives and comments leave. */
function formatted({ text, sources, first }: Preprocessed): Preprocessed {
  const result: Preprocessed = { text: "", sources: [], first: new Map() };
  const written = text.split("\n").flatMap((line, index) => (line.trim() ? [index] : []));
  const lines = formattedText(new SourceFile("", text)).trimEnd().split("\n");
  const kept = lines.filter((line, index) => line || !(lines[index - 1]?.endsWith("{") || lines[index + 1]?.trimStart().startsWith("}")));
  // Formatting only takes out empty lines, so the others are still in their order.
  const moved = new Map<number, number>();
  for (const [index, line] of kept.entries()) {
    const from = line ? written[moved.size] : undefined;
    if (from !== undefined) moved.set(from, index);
    result.sources.push(from === undefined ? null : sources[from]);
  }
  for (const [fileId, places] of first) result.first.set(fileId, new Map([...places].map(([line, index]) => [line, moved.get(index)!])));
  return { ...result, text: kept.join("\n") };
}
