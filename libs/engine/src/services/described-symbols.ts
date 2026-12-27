// Which names the reviewed descriptions (data/symbol-descriptions.json) are
// about: those of Unity's own files.
import { fileIdRoot } from "../preprocess/include-resolver";

const DESCRIBED = new Set(["function", "struct", "macro", "variable"]);

/**
 * What says which name is meant, so that its description can be found. `doc`:
 * the comment above its declaration or, with `describedAs`, what a word of the
 * language does and the name of that text in data/builtin-descriptions.json,
 * by which a translation is found. `global`: declared outside of functions and structs.
 */
export type NameFacts = { kind: string; name?: string; doc?: string; describedAs?: string; global?: boolean };

/** Whether a name's reviewed description is of this declaration, and not of one of Unity's that only has the same name. `fileId`: where it is declared, if in a file; `global`: outside of functions and structs. */
export function isDescribedSymbol(kind: string, fileId: string | null, global: boolean): boolean {
  const root = fileId && fileIdRoot(fileId);
  const unitys = !root || root.startsWith("Packages/com.unity.") || !(root === "Assets" || root.startsWith("Packages/"));
  return unitys && DESCRIBED.has(kind) && (global || kind !== "variable");
}
