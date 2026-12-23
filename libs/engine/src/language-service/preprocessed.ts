// The text a program is after preprocessing, laid out as its sources are, and
// the source line each line of it came from.
import { tokenLocation } from "../bind/binder";
import { PUNCTUATORS, type Token } from "../lexer/tokens";
import type { PreprocessResult } from "../preprocess/preprocessor";
import type { FileLocation } from "./language-service";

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

/** What the compiler reads: no directives, comments or skipped code, and every macro expanded. */
export function preprocessedText({ tokens, files }: Pick<PreprocessResult, "tokens" | "files">): Preprocessed {
  const text: string[] = [];
  const sources: Preprocessed["sources"] = [];
  const first: Preprocessed["first"] = new Map();
  const made = (fileId: string, line: number) => {
    if (!first.has(fileId)) first.set(fileId, new Map());
    if (!first.get(fileId)!.has(line)) first.get(fileId)!.set(line, text.length - 1);
  };
  let current = null as Preprocessed["sources"][number];
  let previous: Token | null = null;
  for (const token of tokens) {
    if (token.kind === "eof") continue;
    const at = tokenLocation(token);
    const file = files.get(at.fileId);
    const { line, col } = file?.positionOf(at.start) ?? { line: 1, col: 1 };
    const above: Preprocessed["sources"][number] = current?.fileId === at.fileId ? current : null;
    if (above?.line === line) {
      text[text.length - 1] += spaceBetween(previous!, token) + token.text;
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
  return { text: text.join("\n"), sources, first };
}
