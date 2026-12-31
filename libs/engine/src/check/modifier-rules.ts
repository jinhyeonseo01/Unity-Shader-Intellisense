// Errors for modifiers: where one may not stand, two that exclude each other, and types they are not for.

import type { FunctionDecl, Param, VarDecl } from "../hlsl/ast";
import { EXCLUSIVE_MODIFIERS, REFUSED_MODIFIERS, type ModifierPlace } from "../hlsl/modifiers";
import { message } from "../text/message";
import { isResource, objectTraits } from "../types/objects";
import { elementOf, isFloatBase, isNumeric, typeToString, type Type } from "../types/type";
import { tokenSpan, type Report, type Unit } from "./finding";

type Unfit = "hlsl.modifierMatrix" | "hlsl.modifierFloat" | "hlsl.modifierWritable";

/** Whether the modifier is for values of the type. A type that was not asked for is. */
function appliesTo(word: string, type: Type, place: ModifierPlace | "element"): boolean {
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
  const check = (written: readonly string[], [first, end]: [number, number], type: Type | undefined, place: ModifierPlace) => {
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
    // A `static` field is a variable of its own.
    const misplaced = place === "field" && written.includes("static") ? undefined : written.find((word) => REFUSED_MODIFIERS[place].has(word));
    if (misplaced !== undefined) return say(misplaced, message(`hlsl.${place}Modifier`, { modifier: misplaced }));
    const pair = EXCLUSIVE_MODIFIERS.find(([a, b]) => (a === b ? written.filter((word) => word === a).length > 1 : written.includes(a) && written.includes(b)));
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
