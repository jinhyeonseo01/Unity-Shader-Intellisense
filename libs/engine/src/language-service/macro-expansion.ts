// What a macro call becomes under the unit's profile, laid out to be read.
import type { UnitServices } from "../services/services";
import { spaceBetween } from "./preprocessed";

/**
 * The code the macro written at the offset puts there, a line for each
 * statement; for one a directive tests, the value it has. Null where it says
 * no more than the macro's own definition does, and for a call inside the
 * arguments of another, which is only seen in the other's expansion.
 */
export function macroExpansion({ unit: { result } }: UnitServices, fileId: string, offset: number): string | null {
  const use = result.macroUses.find(({ location }) => location.fileId === fileId && location.start <= offset && offset < location.end);
  if (!use?.definition) return null;
  const { body, predefined } = use.definition;
  if (use.inDirective) return predefined && body.length ? laidOut(body) : null;
  const made = result.tokens.filter(({ expansion }) => expansion?.fileId === fileId && expansion.start === use.location.start);
  if (!made.length || (!predefined && made.map(({ text }) => text).join(" ") === body.map(({ text }) => text).join(" "))) return null;
  return laidOut(made);
}

type Tokens = UnitServices["unit"]["result"]["tokens"];

const INDENT = "    ";

function laidOut(tokens: Tokens): string {
  const lines: string[] = [];
  let line = "";
  let depth = 0;
  let parens = 0;
  const end = () => {
    if (line) lines.push(INDENT.repeat(Math.max(0, depth)) + line);
    line = "";
  };
  tokens.forEach((token, i) => {
    if (token.text === "}") {
      end();
      depth--;
    }
    line += (line ? spaceBetween(tokens[i - 1], token) : "") + token.text;
    if (token.text === "(") parens++;
    else if (token.text === ")") parens--;
    // The semicolons of a `for` stay on its line, and that of a struct with its brace.
    const next = tokens[i + 1]?.text;
    if ((token.text === ";" && parens <= 0) || token.text === "{" || (token.text === "}" && next !== ";" && next !== ",")) {
      end();
      if (token.text === "{") depth++;
    }
  });
  end();
  return lines.join("\n");
}
