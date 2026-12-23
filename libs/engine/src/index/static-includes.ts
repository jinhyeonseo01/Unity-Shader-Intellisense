import { INCLUDE_LINE_RE } from "../preprocess/include-resolver";
import type { PreprocessInput } from "../preprocess/preprocessor";
import type { SourceFile } from "../text/source-file";
import { fileTokens } from "../lexer/lexer";

export type StaticInclude = {
  line: number;
  col: number;
  literal: string;
  angled: boolean;
  targetFileId: string | null;
  withPragmas: boolean;
};

/** Keep inactive and unresolved include lines so callers can track what might change. */
export function collectStaticIncludes(file: SourceFile, resolveInclude: PreprocessInput["resolveInclude"]): StaticInclude[] {
  const includes: StaticInclude[] = [];
  for (let line = 1; line <= file.lineCount; line += 1) {
    const text = file.lineText(line);
    const match = INCLUDE_LINE_RE.exec(text);
    if (!match) continue;
    const [, directive, delimiter, literal] = match;
    includes.push({
      line,
      col: match[0].length - literal.length,
      literal,
      angled: delimiter === "<",
      targetFileId: resolveInclude(literal, file.fileId, delimiter === "<"),
      withPragmas: directive === "include_with_pragmas",
    });
  }
  return includes;
}

/** A macro, splice or other directive the literal line scanner could not model. */
export function hasUnmodeledIncludes(file: SourceFile, includes: readonly StaticInclude[]): boolean {
  if (!file.text.includes("#")) return false;
  const lines = new Map(includes.map(({ line, literal }) => [line, literal]));
  const tokens = fileTokens(file);
  return tokens.some((token, i) => {
    const name = tokens[i + 1]?.text;
    if (token.kind !== "hash" || (name !== "include" && name !== "include_with_pragmas")) return false;
    const line = file.lineOf(token.start);
    const end = file.lineStartOffset(line) + file.lineText(line).length;
    const first = tokens[i + 2];
    const literal = lines.get(line);
    if (!literal || !first || first.end > end) return true;
    if (first.kind === "string") return first.text !== `"${literal}"`;
    if (first.text !== "<") return true;
    return file.text.slice(first.end, end).split(">", 1)[0] !== literal;
  });
}
