import koreanBuiltins from "@clerin/shader-engine/data/builtin-descriptions.ko.json" with { type: "json" };
import descriptions from "@clerin/shader-engine/data/symbol-descriptions.json" with { type: "json" };
import korean from "@clerin/shader-engine/data/symbol-descriptions.ko.json" with { type: "json" };
import { isDescribedSymbol } from "@clerin/shader-engine/services/described-symbols";
import { currentLanguage } from "../messages";

const ENGLISH: Readonly<Record<string, string>> = descriptions;
/** By language and name. A name without a translation keeps the English text. */
export const TRANSLATIONS: Record<string, Record<string, string>> = { ko: korean };

const BUILTIN_TRANSLATIONS: Readonly<Record<string, Readonly<Record<string, string>>>> = { ko: koreanBuiltins };

/** What an HLSL intrinsic or method does in the language of the editor, by the name the engine describes it under; undefined where only the English text is there. */
export const translatedBuiltin = (name: string): string | undefined => BUILTIN_TRANSLATIONS[currentLanguage()]?.[name];

/** The reviewed sentence, in English and in the language of the editor, about a name of Unity's own files (`fileId`: where it is declared, if in a file; `global`: outside of functions and structs), where another declaration of that name is not meant. */
export function reviewedDescription(kind: string, name: string, fileId: string | null, global = true): { en: string; text: string } | null {
  if (!isDescribedSymbol(kind, fileId, global) || !Object.hasOwn(ENGLISH, name)) return null;
  const translated = TRANSLATIONS[currentLanguage()];
  const en = ENGLISH[name];
  return { en, text: translated && Object.hasOwn(translated, name) ? translated[name] : en };
}
