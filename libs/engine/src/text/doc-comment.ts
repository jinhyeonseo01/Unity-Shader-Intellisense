// The comment written right above a declaration, as its documentation:
// hover and signature help show the same text.
//
// Only a comment that touches the declaration counts: `//` lines or one
// `/* ... */` block ending on the line above. A blank line, code or a
// directive in between means the comment is about something else.

/** The most lines of a comment that are read. */
export const MAX_DOC_LINES = 30;

// A line of only rule characters (`// -------`, `//=====`) says nothing.
const RULE = /^[\s\-=*/#~_+]*$/;
// Unity writes the names of sections between two lines of slashes: they are not about the declaration below.
const SECTION_END = /^\/{8,}$/;

/** The comment above the 1-based `line` of `text`, its markers removed; null if there is none. */
export function docCommentAbove(text: string, line: number): string | null {
  const lines = text.split(/\r?\n/);
  let k = line - 2; // the line above, 0-based
  if (k < 0) return null;
  const collected: string[] = [];
  const above = lines[k]?.trim() ?? "";
  if (SECTION_END.test(above)) return null;
  if (above.startsWith("//")) {
    while (k >= 0 && lines[k].trim().startsWith("//") && collected.length < MAX_DOC_LINES) {
      collected.unshift(lines[k].trim().replace(/^\/\/+!?\s?/, ""));
      k -= 1;
    }
  } else if (above.endsWith("*/")) {
    while (k >= 0 && collected.length < MAX_DOC_LINES) {
      const text = lines[k].trim();
      const start = text.indexOf("/*");
      const body = start >= 0 ? text.slice(start + 2).replace(/^[*!]?\s?/, "") : text.replace(/^\*+!?\s?/, "");
      collected.unshift(body.replace(/\s*\*+\/$/, ""));
      if (start >= 0) break;
      k -= 1;
    }
  } else {
    return null;
  }
  const kept = collected.map((l) => l.trimEnd()).filter((l) => !RULE.test(l) || l === "");
  while (kept.length && kept[0] === "") kept.shift();
  while (kept.length && kept[kept.length - 1] === "") kept.pop();
  return kept.length ? kept.join("\n") : null;
}
