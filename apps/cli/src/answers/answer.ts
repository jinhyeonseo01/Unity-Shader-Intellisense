// The shape of every answer. A command, a hook and a server for AI tools give
// the same answers and differ only in what they wrap them in.
import type { Gap, Place, ProjectState } from "@clerin/shader-language-server/offline";

/** Raised only when a field means something else than before, not when one is added. */
export const FORMAT = 1;

/**
 * clean: nothing was found to be wrong, or the question has its answer.
 * problems: an error or a warning, or the project does not have what was
 * asked for. incomplete: nothing was found, but not all could be checked.
 */
export type Status = "clean" | "problems" | "incomplete";
export type Answer = { format: typeof FORMAT; status: Status; project: { unity: string | null; urp: string | null }; notChecked: Gap[] };
/** `text`: the answer as short text for who reads it. */
export type Told<T extends Answer = Answer> = { answer: T; text: string };

export const EXIT_CODES: Record<Status, number> = { clean: 0, problems: 1, incomplete: 2 };

/** The path on disk only of a file that is not at the place its id says. */
export type ShortPlace = { file: string; path?: string; line: number; column: number };

export const shortPlace = ({ file, path, line, column }: Place): ShortPlace =>
  ({ file, ...(path !== null && file.startsWith("Packages/") ? { path } : {}), line, column });

export const base = (state: ProjectState, status: Status, notChecked: Gap[]): Answer =>
  ({ format: FORMAT, status, project: { unity: state.unity, urp: state.urp }, notChecked });

export const unanswered = (found: boolean, notChecked: readonly Gap[]): Status => (notChecked.length ? "incomplete" : found ? "clean" : "problems");
export const NO_INDEX: Gap = { what: "the names of the project", why: "the project index could not be made" };
export const notOfProject = (file: string): Gap => ({ what: file, why: "it is no shader or C# file of the project, or it is not on disk" });
