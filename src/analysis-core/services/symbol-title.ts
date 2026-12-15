// The one-line title of a declaration: hover in the editor (from a unit or
// from Index v6 rows), the symbol search and the static symbol pages all show
// it, so they say the same thing for the same declaration.

/**
 * Where a type is in a title: [start, length]. Hover colors these as types,
 * since the editor grammar alone cannot tell a struct's name from any other
 * name (in the editor the analyzer's semantic tokens do that).
 */
export type TitleSpan = [start: number, length: number];

/** A parameter as a title shows it (`inout float3 normalWS`) and where its type is in that label. */
export type TitleParam = [label: string, typeStart: number, typeLength: number];

export type SymbolTitle = { text: string; types: TitleSpan[] };

/**
 * `type`: the declared type (a keyword: its `#pragma` directive). `params`: a
 * function's parameters, or `(...)` for a function-like macro; null when
 * there are none.
 */
export function symbolTitle(kind: string, name: string, type: string | null, params: readonly TitleParam[] | "(...)" | null): SymbolTitle {
  if (kind === "function") {
    const types: TitleSpan[] = type ? [[0, type.length]] : [];
    let text = `${type} ${name}(`;
    (Array.isArray(params) ? params : []).forEach(([label, typeStart, typeLength], i) => {
      if (i > 0) text += ", ";
      if (typeLength > 0) types.push([text.length + typeStart, typeLength]);
      text += label;
    });
    return { text: `${text})`, types };
  }
  if (kind === "macro") return { text: `#define ${name}${params === "(...)" ? params : ""}`, types: [] };
  if (kind === "keyword") return { text: `#pragma ${type} ${name}`, types: [] };
  if (kind === "struct") return { text: `struct ${name}`, types: [["struct ".length, name.length]] };
  if (kind === "cbuffer") return { text: `cbuffer ${name}`, types: [] };
  return type ? { text: `${type} ${name}`, types: [[0, type.length]] } : { text: name, types: [] };
}
