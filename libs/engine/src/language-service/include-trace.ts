// The includes of one preprocessed program, line by line: which bring a file in,
// which find it already there, and which are in code that is not compiled.
import type { PreprocessInput } from "../preprocess/preprocessor";
import type { UnitServices } from "../services/services";
import { skippedIncludes } from "./cursor-profile";

export type TracedInclude = {
  from: string;
  /** 1-based. */
  line: number;
  literal: string;
  /** Null when the path finds no file. */
  target: string | null;
  /** `again`: an earlier include brought the file in, so its guard leaves nothing of it here. */
  state: "read" | "again" | "skipped";
  /** The directives that skip it. */
  condition?: string;
};

export type IncludeTrace = { files: string[]; includes: TracedInclude[] };

/** What Unity adds in front of the code is no file of the project, and has no line to show. */
const generated = (fileId: string) => fileId.startsWith("<unity>/");

export function includeTrace(unit: UnitServices, resolve: PreprocessInput["resolveInclude"]): IncludeTrace {
  const { files, includes } = unit.unit.result;
  const traced = new Map<string, TracedInclude>();
  for (const { fromFileId: from, line, literal, targetFileId: target, skippedByGuard } of includes) {
    if (generated(from)) continue;
    const key = `${from}|${line}`;
    // A file without a guard is read each time: its line counts as read when it once was.
    if (traced.get(key)?.state !== "read") traced.set(key, { from, line, literal, target, state: skippedByGuard ? "again" : "read" });
  }
  for (const file of files.values()) {
    if (generated(file.fileId)) continue;
    for (const { literal, line, angled, gates } of skippedIncludes(unit, { file, gates: [] })) {
      const key = `${file.fileId}|${line}`;
      if (traced.has(key)) continue;
      traced.set(key, {
        from: file.fileId, line, literal, target: resolve(literal, file.fileId, angled), state: "skipped",
        condition: gates.flatMap(({ tests }) => tests).join("\n"),
      });
    }
  }
  return { files: [...files.keys()].filter((fileId) => !generated(fileId)), includes: [...traced.values()] };
}
