// Semantic token types of resolved symbols: each identifier gets
// the kind of the symbol it resolves to. No weighting or guessing. The
// projection of occurrences into tokens is in file-view.ts.

export const SEMANTIC_TOKEN_TYPES = ["type", "struct", "parameter", "variable", "property", "function", "method", "macro"] as const;
// `inactive`: code the current profile does not compile.
// `disabled`: a macro name that is off in the current profile.
export const SEMANTIC_TOKEN_MODIFIERS = ["declaration", "readonly", "static", "defaultLibrary", "inactive", "disabled"] as const;

export type SemanticTokenType = (typeof SEMANTIC_TOKEN_TYPES)[number];

// Symbol id formats (binder.ts):
//   <fileId>#<kind>:<name>[(sig)][~n]            non-local
//   <container>/<kind>:<name>@<offset>           local (parameter / variable)
//   <fileId>#macro:<name>[~n]                    macro
//   <fileId>#keyword:<name>@<line>               shader keyword (a macro when enabled)
export function symbolKindFromId(id: string): string | null {
  const local = /\/(parameter|variable):[^/]*@\d+$/.exec(id);
  if (local) return local[1];
  const m = /#(\w+):/.exec(id);
  return m ? m[1] : null;
}

export function tokenTypeFor(id: string): SemanticTokenType | null {
  const kind = symbolKindFromId(id);
  switch (kind) {
    case "struct": return "struct";
    case "typedef":
    case "cbuffer": return "type";
    case "function": return /#function:[^(]*\./.test(id) ? "method" : "function";
    case "field": return "property";
    case "parameter": return "parameter";
    case "variable": return "variable";
    case "macro":
    case "keyword": return "macro";
    default: return null;
  }
}

export type SemanticToken = { line: number; col: number; length: number; type: SemanticTokenType; modifiers: number };

// Monaco / LSP relative encoding: [deltaLine, deltaStartChar, length, typeIndex, modifierBits]
// (lines and characters 0-based).
export function encodeSemanticTokens(tokens: SemanticToken[]): number[] {
  const data: number[] = [];
  let prevLine = 0;
  let prevChar = 0;
  for (const t of tokens) {
    const line = t.line - 1;
    const char = t.col - 1;
    const deltaLine = line - prevLine;
    data.push(deltaLine, deltaLine === 0 ? char - prevChar : char, t.length, SEMANTIC_TOKEN_TYPES.indexOf(t.type), t.modifiers);
    prevLine = line;
    prevChar = char;
  }
  return data;
}
