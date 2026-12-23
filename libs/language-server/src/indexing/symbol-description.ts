import descriptions from "@clerin/shader-engine/data/symbol-descriptions.json" with { type: "json" };
import { fileIdRoot } from "@clerin/shader-engine/preprocess/include-resolver";

const DESCRIBED = new Set(["function", "struct", "macro", "variable"]);

/** The reviewed sentence about a name of Unity's own files (`fileId`: where it is declared, if in a file), where the user's own declaration of that name is not meant. */
export function reviewedDescription(kind: string, name: string, fileId: string | null): string | null {
  const root = fileId && fileIdRoot(fileId);
  const unitys = !root || root.startsWith("Packages/com.unity.") || !(root === "Assets" || root.startsWith("Packages/"));
  return unitys && DESCRIBED.has(kind) && Object.hasOwn(descriptions, name) ? (descriptions as Record<string, string>)[name] : null;
}
