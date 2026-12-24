import descriptions from "@clerin/shader-engine/data/symbol-descriptions.json" with { type: "json" };
import korean from "@clerin/shader-engine/data/symbol-descriptions.ko.json" with { type: "json" };
import { fileIdRoot } from "@clerin/shader-engine/preprocess/include-resolver";
import { currentLanguage } from "../messages";

const ENGLISH: Readonly<Record<string, string>> = descriptions;
/** By language and name. A name without a translation keeps the English text. */
export const TRANSLATIONS: Record<string, Record<string, string>> = { ko: korean };

const DESCRIBED = new Set(["function", "struct", "macro", "variable"]);

/** The reviewed sentence, in English and in the language of the editor, about a name of Unity's own files (`fileId`: where it is declared, if in a file), where the user's own declaration of that name is not meant. */
export function reviewedDescription(kind: string, name: string, fileId: string | null): { en: string; text: string } | null {
  const root = fileId && fileIdRoot(fileId);
  const unitys = !root || root.startsWith("Packages/com.unity.") || !(root === "Assets" || root.startsWith("Packages/"));
  if (!unitys || !DESCRIBED.has(kind) || !Object.hasOwn(ENGLISH, name)) return null;
  const translated = TRANSLATIONS[currentLanguage()];
  const en = ENGLISH[name];
  return { en, text: translated && Object.hasOwn(translated, name) ? translated[name] : en };
}
