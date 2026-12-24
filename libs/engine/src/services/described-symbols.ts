// Which names the reviewed descriptions (data/symbol-descriptions.json) are
// about: those of Unity's own files.
import { fileIdRoot } from "../preprocess/include-resolver";

const DESCRIBED = new Set(["function", "struct", "macro", "variable"]);

/** Whether a name's reviewed description is of this declaration, and not of one of Unity's that only has the same name. `fileId`: where it is declared, if in a file; `global`: outside of functions and structs. */
export function isDescribedSymbol(kind: string, fileId: string | null, global: boolean): boolean {
  const root = fileId && fileIdRoot(fileId);
  const unitys = !root || root.startsWith("Packages/com.unity.") || !(root === "Assets" || root.startsWith("Packages/"));
  return unitys && DESCRIBED.has(kind) && (global || kind !== "variable");
}
