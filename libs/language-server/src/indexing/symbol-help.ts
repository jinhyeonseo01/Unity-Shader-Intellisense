// What helps to write a name that the project does not have: the names that it may stand for.
import { BUILT_IN_FUNCTIONS, dialectNames } from "@clerin/shader-engine/language-service/dialect-names";
import { similarNames } from "@clerin/shader-engine/language-service/similar-names";
import type { UnityProject } from "../protocol";
import type { ProjectIndex } from "./project-index";
import { symbolNames } from "./symbol-search";

export type SymbolHelpQuery = { kind: "symbolHelp"; name: string };
/**
 * `instead`: what HLSL or the Core package writes for a name of another
 * language or pipeline. `similar`: names the project has.
 */
export type SymbolHelp = { kind: "symbolHelp"; instead: string[]; similar: string[] };

const WORD_AT_END = /(?:[A-Z][a-z]+|[A-Z]+|_[a-z]+|_[A-Z]+|\d+)$/;

/** The name without its last words, one word less each time: what was meant can have an ending the project's name does not. */
function shortened(name: string): string[] {
  const names: string[] = [];
  for (let rest = name.replace(WORD_AT_END, ""); rest.length > 2 && rest !== names.at(-1); rest = rest.replace(WORD_AT_END, "")) names.push(rest);
  return names;
}

export function symbolHelp(index: ProjectIndex, project: UnityProject, { name }: SymbolHelpQuery): SymbolHelp {
  const names = symbolNames(index, project);
  const other = BUILT_IN_FUNCTIONS.get(name);
  const instead = [...dialectNames(name) ?? [], ...(other && names.has(other) ? [other] : [])];
  if (names.has(name)) return { kind: "symbolHelp", instead, similar: [] };
  const whole = shortened(name).find((shorter) => names.has(shorter));
  return { kind: "symbolHelp", instead, similar: [...new Set([...(whole ? [whole] : []), ...similarNames(name, names)])] };
}
