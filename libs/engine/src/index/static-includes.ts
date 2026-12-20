import { INCLUDE_LINE_RE } from "../preprocess/include-resolver";
import type { PreprocessInput } from "../preprocess/preprocessor";
import type { SourceFile } from "../text/source-file";

export type StaticInclude = {
  line: number;
  col: number;
  literal: string;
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
      targetFileId: resolveInclude(literal, file.fileId, delimiter === "<"),
      withPragmas: directive === "include_with_pragmas",
    });
  }
  return includes;
}
