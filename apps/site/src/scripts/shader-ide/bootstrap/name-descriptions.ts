// What a hover and parameter hints say about a name: the reviewed description, in the language of
// the page where it is translated, and the comment above its declaration.

import { isDescribedSymbol, type NameFacts } from "@clerin/shader-engine/services/described-symbols";
import type { ViewerLocale } from "../i18n-types";

type Descriptions = Readonly<Record<string, string>>;
type Load = () => Promise<{ default: Descriptions }>;

// Files of their own, fetched by the first name that needs one.
const SYMBOLS: Load = () => import("@clerin/shader-engine/data/symbol-descriptions.json");
const TRANSLATED: Partial<Record<ViewerLocale, { symbols: Load; builtins: Load }>> = {
  ko: {
    symbols: () => import("@clerin/shader-engine/data/symbol-descriptions.ko.json"),
    builtins: () => import("@clerin/shader-engine/data/builtin-descriptions.ko.json"),
  },
};

/** The name's text in the file; null without one, or when the file cannot be fetched: the rest is shown. */
async function lookUp(load: Load | undefined, name: string): Promise<string | null> {
  const descriptions = (await load?.().catch(() => null))?.default;
  return descriptions && Object.hasOwn(descriptions, name) ? descriptions[name] : null;
}

/** `fileId`: where the name is declared, since a workspace can have a name that Unity has too. */
export async function nameDescription({ kind, name, doc, describedAs, global }: NameFacts, fileId: string | null, locale: ViewerLocale): Promise<{ description: string | null; comment: string | null }> {
  const translated = TRANSLATED[locale];
  if (describedAs) return { description: await lookUp(translated?.builtins, describedAs) ?? doc ?? null, comment: null };
  const described = name && isDescribedSymbol(kind, fileId, global === true);
  return {
    description: described ? await lookUp(translated?.symbols, name) ?? await lookUp(SYMBOLS, name) : null,
    comment: doc ?? null,
  };
}
