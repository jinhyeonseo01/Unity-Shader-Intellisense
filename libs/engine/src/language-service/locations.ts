import type { SourceFile } from "../text/source-file";

/** Where an answer points: a 1-based start and a length on that line. */
export type FileLocation = { fileId: string; line: number; col: number; length: number };
export type FileSpan = { fileId: string; line: number; col: number; endLine: number; endCol: number };

/** The text from `start` to `end`, offsets of the file, which is on one line. */
export const locationIn = (file: SourceFile, start: number, end: number): FileLocation =>
  ({ fileId: file.fileId, ...file.positionOf(start), length: end - start });
