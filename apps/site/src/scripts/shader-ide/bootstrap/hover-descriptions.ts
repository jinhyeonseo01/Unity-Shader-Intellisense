// What a hover says about a name: the comment above its declaration, else the
// reviewed description, in the language of the page where it is translated.

import { isDescribedSymbol } from "@clerin/shader-engine/services/described-symbols";
import type { ViewerLocale } from "../i18n-types";
import type { CoreHover } from "./index-v6-bridge";

type Descriptions = Readonly<Record<string, string>>;
type Load = () => Promise<{ default: Descriptions }>;

// Files of their own, fetched by the first hover that needs one.
const SYMBOLS: Load = () => import("@clerin/shader-engine/data/symbol-descriptions.json", { with: { type: "json" } });
const TRANSLATED: Partial<Record<ViewerLocale, { symbols: Load; builtins: Load }>> = {
  ko: {
    symbols: () => import("@clerin/shader-engine/data/symbol-descriptions.ko.json", { with: { type: "json" } }),
    builtins: () => import("@clerin/shader-engine/data/builtin-descriptions.ko.json", { with: { type: "json" } }),
  },
};

/** The name's text in the file; null without one, or when the file cannot be fetched: the hover shows the rest. */
async function lookUp(load: Load | undefined, name: string): Promise<string | null> {
  const descriptions = (await load?.().catch(() => null))?.default;
  return descriptions && Object.hasOwn(descriptions, name) ? descriptions[name] : null;
}

export async function hoverDescription(hover: CoreHover, locale: ViewerLocale): Promise<string | null> {
  const translated = TRANSLATED[locale];
  if (hover.describedAs) return await lookUp(translated?.builtins, hover.describedAs) ?? hover.doc ?? null;
  if (hover.doc) return hover.doc;
  if (!hover.name || !isDescribedSymbol(hover.kind, hover.location?.fileId ?? null, hover.global === true)) return null;
  return await lookUp(translated?.symbols, hover.name) ?? lookUp(SYMBOLS, hover.name);
}
