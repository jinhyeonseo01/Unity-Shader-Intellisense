// Where a modifier may stand, which ones exclude each other and what they are for.

import type { FunctionDecl, Param, VarDecl } from "../hlsl/ast";
import { message } from "../text/message";
import { isResource, objectTraits } from "../types/objects";
import { elementOf, isFloatBase, isNumeric, typeToString, type Type } from "../types/type";
import { tokenSpan, type Report, type Unit } from "./finding";

type Place = "global" | "local" | "field" | "parameter" | "function";
type Misplaced = `hlsl.${Place}Modifier`;
type Unfit = "hlsl.modifierMatrix" | "hlsl.modifierFloat" | "hlsl.modifierWritable";

const words = (list: string): ReadonlySet<string> => new Set(list.split(" "));
/** What neither compiler takes there. */
const NOT_THERE: Record<Place, { words: ReadonlySet<string>; text: Misplaced }> = {
  global: { words: words("volatile in out inout inline"), text: "hlsl.globalModifier" },
  local: { words: words("extern uniform groupshared in out inout inline shared"), text: "hlsl.localModifier" },
  field: { words: words("const uniform extern volatile groupshared in out inout inline shared"), text: "hlsl.fieldModifier" },
  parameter: { words: words("static extern inline shared"), text: "hlsl.parameterModifier" },
  function: { words: words("uniform extern in out inout"), text: "hlsl.functionModifier" },
};
const EXCLUSIVE: ReadonlyArray<readonly [string, string]> = [
  ["static", "uniform"], ["static", "extern"], ["row_major", "column_major"], ["snorm", "unorm"], ["uniform", "out"], ["out", "inout"], ["in", "in"],
  ["nointerpolation", "linear"], ["nointerpolation", "centroid"], ["nointerpolation", "noperspective"],
];

/** Whether the modifier is for values of the type. A type that was not asked for is. */
function appliesTo(word: string, type: Type, place: Place | "element"): boolean {
  const traits = type.k === "object" ? objectTraits(type.name) : undefined;
  switch (word) {
    case "row_major": case "column_major":
      return isNumeric(type) ? type.k === "matrix" : !traits || !isResource(traits);
    case "snorm": case "unorm":
      return isNumeric(type) ? isFloatBase(type.base) : !traits || !isResource(traits);
    case "globallycoherent":
      return place !== "global" || !(isNumeric(type) || traits?.access === "append" || traits?.access === "consume" || (traits?.family === "texture" && traits.access === "read"));
    default:
      return true;
  }
}
const MEANT_FOR: Record<string, Unfit> = {
  row_major: "hlsl.modifierMatrix", column_major: "hlsl.modifierMatrix", snorm: "hlsl.modifierFloat", unorm: "hlsl.modifierFloat", globallycoherent: "hlsl.modifierWritable",
};

export type ModifierRules = {
  variable: (decl: VarDecl, place: "global" | "local" | "field") => void;
  parameter: (param: Param) => void;
  function: (fn: FunctionDecl) => void;
  element: (words: readonly string[], type: Type, token: number) => void;
};

export function modifierRules({ tokens, bound: { tokenTypes } }: Unit, report: Report): ModifierRules {
  const check = (written: readonly string[], [first, end]: [number, number], type: Type | undefined, place: Place) => {
    if (!written.length) return;
    /** Where the word is written, the last time if it is there twice. */
    const at = (word: string) => {
      for (let token = end - 1; token >= first; token -= 1) if (tokens[token].text === word) return { code: "HLSL_DECLARATION", ...tokenSpan(token) };
      return null;
    };
    const say = (word: string, text: Parameters<Report>[0]["message"]) => {
      const where = at(word);
      if (where) report({ ...where, message: text });
    };
    const { words: refused, text } = NOT_THERE[place];
    // A `static` field is a variable of its own.
    const misplaced = place === "field" && written.includes("static") ? undefined : written.find((word) => refused.has(word));
    if (misplaced !== undefined) return say(misplaced, message(text, { modifier: misplaced }));
    const pair = EXCLUSIVE.find(([a, b]) => (a === b ? written.filter((word) => word === a).length > 1 : written.includes(a) && written.includes(b)));
    if (pair) return say(pair[1], pair[0] === pair[1] ? message("hlsl.modifierTwice", { modifier: pair[0] }) : message("hlsl.modifierPair", { modifier: pair[0], other: pair[1] }));
    const element = elementOf(type);
    const useless = element && written.find((word) => !appliesTo(word, element, place));
    if (useless !== undefined && element) say(useless, message(MEANT_FOR[useless], { modifier: useless, type: typeToString(element) }));
  };

  return {
    variable: ({ modifiers, first, declarators: [{ nameToken }] }, place) => check(modifiers, [first, nameToken], tokenTypes.get(nameToken), place),
    parameter: ({ modifiers, first, last, nameToken, type }) => check(modifiers, [first, nameToken ?? last + 1], nameToken === null ? type.type : tokenTypes.get(nameToken), "parameter"),
    function: ({ modifiers, first, nameToken, returnType }) => check(modifiers, [first, nameToken], returnType.type, "function"),
    element: (written, type, token) => {
      const useless = written.find((word) => !appliesTo(word, type, "element"));
      if (useless !== undefined) report({ code: "HLSL_DECLARATION", ...tokenSpan(token), message: message(MEANT_FOR[useless], { modifier: useless, type: typeToString(type) }) });
    },
  };
}
