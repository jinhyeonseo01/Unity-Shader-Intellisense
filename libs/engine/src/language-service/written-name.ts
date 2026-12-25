import { fileTokens } from "../lexer/lexer";
import { isShaderFile, parseShaderLab } from "../shaderlab/shaderlab-parser";
import type { SourceFile } from "../text/source-file";

/**
 * The name written at the offset in HLSL code, and whether it is called. Null
 * in a directive, for a member, and for a name the file declares as a variable
 * or a parameter somewhere.
 */
export function writtenName(file: SourceFile, offset: number): { name: string; called: boolean } | null {
  if (isShaderFile(file.fileId) && !parseShaderLab(file).programBlocks.some(({ start, end }) => start <= offset && offset <= end)) return null;
  const tokens = fileTokens(file);
  const at = tokens.findIndex(({ kind, start, end }) => kind === "identifier" && start <= offset && offset <= end);
  if (at < 0 || /^(?:\.|::)$/.test(tokens[at - 1]?.text ?? "")) return null;
  let first = at;
  while (first > 0 && !tokens[first].atLineStart) first--;
  if (tokens[first].kind === "hash") return null;
  const name = tokens[at].text;
  const called = tokens[at + 1]?.text === "(";
  const variable = !called && tokens.some(({ text, kind }, i) => kind === "identifier" && text === name && tokens[i - 1]?.kind === "identifier"
    && !/^(?:return|else|in|out|inout|const|static|case)$/.test(tokens[i - 1].text) && /^[=;,):[]$/.test(tokens[i + 1]?.text ?? ""));
  return variable ? null : { name, called };
}
