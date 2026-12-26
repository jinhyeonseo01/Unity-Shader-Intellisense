import type { SourceFile } from "../text/source-file";
import { codeNameAt, sourceTokens } from "./source-structure";

/**
 * The name written at the offset in HLSL code, and whether it is called. Null
 * in a directive, for a member, and for a name the file declares as a variable
 * or a parameter somewhere.
 */
export function writtenName(file: SourceFile, offset: number): { name: string; called: boolean } | null {
  const tokens = sourceTokens(file);
  const at = codeNameAt(tokens, offset);
  if (at < 0) return null;
  const name = tokens[at].text;
  const called = tokens[at + 1]?.text === "(";
  const variable = !called && tokens.some(({ text, kind }, i) => kind === "identifier" && text === name && tokens[i - 1]?.kind === "identifier"
    && !/^(?:return|else|in|out|inout|const|static|case)$/.test(tokens[i - 1].text) && /^[=;,):[]$/.test(tokens[i + 1]?.text ?? ""));
  return variable ? null : { name, called };
}
