import catalog from "../../data/unity-language-catalog.json" with { type: "json" };
import { fileTokens } from "../lexer/lexer";
import { parseKeywordGroups } from "../profile/build-profile";
import type { UnitServices } from "../services/services";
import { parseShaderLab } from "../shaderlab/shaderlab-parser";
import { passSegments } from "../unit/unity-pass-unit";
import type { CompletionItem } from "./completion";

const directives = ["define", "undef", "if", "ifdef", "ifndef", "elif", "else", "endif",
  "include", "include_with_pragmas", "pragma", "line", "error", "warning"];

/** Undefined means ordinary HLSL completion still owns this position. */
export function directiveCompletions(services: UnitServices, fileId: string, line: number, col: number): CompletionItem[] | undefined {
  const { result, pass } = services.unit;
  const file = result.files.get(fileId);
  if (!file) return;
  const before = file.lineText(line).slice(0, col - 1);
  const match = /^(\s*)#\s*([A-Za-z_][A-Za-z_0-9]*)?(.*)$/.exec(before);
  if (!match) return;
  const hash = file.offsetOf({ line, col: match[1].length + 1 });
  const tokens = fileTokens(file);
  // A # at the start of a line can still be inside a block comment.
  if (!tokens.some((token) => token.start === hash && token.kind === "hash")) return;
  if (fileId.endsWith(".shader") && (!pass || !passSegments(file, parseShaderLab(file), pass.subShader, pass.pass)
    ?.some((segment) => segment.file === file && hash >= (segment.start ?? 0) && hash < (segment.end ?? file.text.length)))) return;

  const directive = match[2] ?? "";
  const rest = match[3];
  const candidates = (names: Iterable<string>, word: string, kind: string): CompletionItem[] =>
    [...new Set(names)].filter((name) => name.toLowerCase().startsWith(word.toLowerCase())).sort()
      .map((label) => ({ label, kind, detail: "", sortText: label }));

  if (!rest) return candidates(directives, directive, "keyword");
  if (directive === "pragma") {
    const pragma = /^\s+([A-Za-z_0-9]*)$/.exec(rest);
    return pragma ? candidates(catalog.keywords.pragmaDirectives, pragma[1], "keyword") : [];
  }
  if (["if", "elif", "ifdef", "ifndef"].includes(directive)) {
    const word = /[A-Za-z_][A-Za-z_0-9]*$/.exec(rest)?.[0] ?? "";
    const keywords = parseKeywordGroups(result.pragmas.filter((pragma) => pragma.honored))
      .filter((group) => group.kind !== "dynamic_branch").flatMap((group) => group.options).filter((name) => name !== "_");
    const predefined = [...result.finalMacros].filter(([, macro]) => macro.predefined).map(([name]) => name);
    return candidates([...keywords, ...predefined], word, "macro");
  }
  return [];
}
