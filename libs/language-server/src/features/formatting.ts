// Formatting of a shader file. It needs the text alone, so a file in no Unity
// project is formatted too.
import type { FormattingOptions, Range, TextEdit } from "vscode-languageserver/node";
import type { TextDocument } from "vscode-languageserver-textdocument";
import { formatEdits } from "@clerin/shader-engine/language-service/format";
import { SourceFile } from "@clerin/shader-engine/text/source-file";
import { isSourceFile } from "../project/project-files";
import { lspSpan } from "./positions";

/** The edits that format the document, or the lines of the range alone. */
export function documentFormatting(document: TextDocument | undefined, { tabSize, insertSpaces }: FormattingOptions, maxEmptyLines: number, range?: Range): TextEdit[] {
  if (!document || !isSourceFile(document.uri)) return [];
  const file = new SourceFile(document.uri, document.getText());
  const lineBreak = document.getText().includes("\r\n") ? "\r\n" : "\n";
  // A selection of whole lines ends before the first character of the next one.
  const last = range && (range.end.character === 0 && range.end.line > range.start.line ? range.end.line - 1 : range.end.line);
  return (formatEdits(file, { tabSize, insertSpaces, maxEmptyLines }) ?? []).flatMap(({ start, end, text }) => {
    const from = file.positionOf(start);
    const to = file.positionOf(end);
    if (range && (from.line - 1 < range.start.line || from.line - 1 > last!)) return [];
    return [{ range: lspSpan({ ...from, endLine: to.line, endCol: to.col }), newText: text.replace("\n", lineBreak) }];
  });
}
