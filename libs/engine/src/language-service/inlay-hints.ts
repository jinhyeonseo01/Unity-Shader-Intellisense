// Hints an editor draws in the text: the condition an #endif closes, and the
// type a macro such as `real3` stands for under the profile.
import type { UnitServices } from "../services/services";
import type { SourceFile } from "../text/source-file";
import { isObjectName } from "../types/objects";
import { isNumericTypeName } from "../types/type";
import { sourceTokens } from "./source-structure";

/** 1-based; the hint belongs after the character before `col`. */
export type InlayHint = { line: number; col: number; text: string };

/** Nearer, the #if is on the screen too. */
const MIN_ENDIF_LINES = 10;
const MAX_CONDITION = 60;

/** The #if that each #endif closes, but for one that a comment already explains. */
export function endifHints(file: SourceFile): InlayHint[] {
  const hints: InlayHint[] = [];
  const open: { line: number; text: string }[] = [];
  const tokens = sourceTokens(file);
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].kind !== "hash") continue;
    const start = tokens[i].start;
    const directive = tokens[i + 1]?.atLineStart ? undefined : tokens[i + 1];
    while (i + 1 < tokens.length && !tokens[i + 1].atLineStart) i++;
    if (directive && /^(if|ifdef|ifndef)$/.test(directive.text)) {
      const text = file.text.slice(start, tokens[i].end).replace(/\\\r?\n/g, " ").replace(/\s+/g, " ");
      open.push({ line: file.lineOf(start), text: text.length > MAX_CONDITION ? `${text.slice(0, MAX_CONDITION - 1)}…` : text });
    } else if (directive?.text === "endif") {
      const from = open.pop();
      const { line, col } = file.positionOf(directive.end);
      if (from && line - from.line >= MIN_ENDIF_LINES && !file.lineText(line).slice(col - 1).trim()) hints.push({ line, col, text: from.text });
    }
  }
  return hints;
}

/** The types that macros of the file's lines stand for. */
export function macroTypeHints({ unit: { result } }: UnitServices, file: SourceFile, wanted: (line: number) => boolean): InlayHint[] {
  const made = new Map<number, { end: number; texts: string[] }>();
  for (const { expansion, text } of result.tokens) {
    if (expansion?.fileId !== file.fileId) continue;
    const known = made.get(expansion.start);
    if (known) known.texts.push(text);
    else made.set(expansion.start, { end: expansion.end, texts: [text] });
  }
  return [...made.values()].flatMap(({ end, texts }) => {
    if (texts.length !== 1 || !(isNumericTypeName(texts[0]) || isObjectName(texts[0]))) return [];
    const { line, col } = file.positionOf(end);
    return wanted(line) ? [{ line, col, text: texts[0] }] : [];
  });
}
