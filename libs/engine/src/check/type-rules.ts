// What may be written between the `<` and `>` of a type: how large a vector is
// and what a texture or a buffer holds.

import type { TypeRef } from "../hlsl/ast";
import { message, type Message } from "../text/message";
import { componentCount } from "../types/conversion";
import { isNumeric, parseNumericTypeName, typeToString, type Type } from "../types/type";
import type { Report, Unit } from "./finding";
import type { ModifierRules } from "./modifier-rules";

export const elementOf = (type: Type | undefined): Type | undefined => (type?.k === "array" ? elementOf(type.elem) : type);

// `Texture2D t;` holds float4, and so does a `Buffer`. These have to say what they hold.
const NEEDS_ELEMENT = /^(?:RWTexture(?:1D|2D|3D)(?:Array)?|Texture2DMS(?:Array)?|RWBuffer|(?:RW|Append|Consume)?StructuredBuffer|ConstantBuffer)$/;
// Their elements are read in one of the formats of a texture, which have at most four numbers of 32 bits.
const FORMATTED = /^(?:RW|RasterizerOrdered)?(?:Texture\w+|Buffer)$/;
const HOLDS = /^(?:(?:RW|RasterizerOrdered)?(?:Texture\w+|Buffer|StructuredBuffer)|(?:Append|Consume)StructuredBuffer|ConstantBuffer)$/;
const MOST_SIZE = 4;

export function typeRules({ tokens, bound: { structs } }: Unit, report: Report, modifiers: ModifierRules): (ref: TypeRef) => void {
  /** Why the object cannot hold values of the type. A texture of textures compiles in one of the compilers. */
  const refused = (container: string, element: Type): Message | null => {
    const names = { type: container, element: typeToString(element) };
    if (element.k === "void" || (container === "ConstantBuffer" ? isNumeric(element) : element.k === "object" && /^Sampler/i.test(element.name))) return message("hlsl.elementRefused", names);
    if (!FORMATTED.test(container)) return null;
    const count = componentCount(element, structs);
    const size = isNumeric(element) && /double|64/.test(element.base) ? 2 : 1;
    // One of the compilers takes a matrix of four numbers.
    return count !== null && count * size > MOST_SIZE ? message("hlsl.elementTooLarge", names) : null;
  };

  return ({ name, nameToken, templateArgs, last }) => {
    if (tokens[nameToken]?.text !== name) return;
    const at = (first: number, end: number, text: Message) => report({ code: "HLSL_DECLARATION", first, last: end, message: text });
    if (!templateArgs.length) {
      if (NEEDS_ELEMENT.test(name)) at(nameToken, nameToken, message("hlsl.elementType", { type: name }));
      return;
    }
    const [element, ...rest] = templateArgs;
    const type = element.kind === "TypeRef" ? element.type : undefined;
    if (element.kind === "TypeRef" && element.modifiers && type) modifiers.element(element.modifiers, type, element.first);
    const dimensions = name === "vector" ? 1 : name === "matrix" ? 2 : null;
    const most = parseNumericTypeName(name) ? 0 : dimensions !== null ? dimensions + 1 : /^Texture2DMS/.test(name) ? 2 : HOLDS.test(name) ? 1 : Infinity;
    if (templateArgs.length > most) {
      at(nameToken, last, message("hlsl.typeArguments", { type: name, most, given: templateArgs.length }));
      return;
    }
    if (dimensions !== null) {
      if (type && type.k !== "scalar" && type.k !== "unknown") at(element.first, element.last, message("hlsl.notScalar", { type: name, element: typeToString(type) }));
      const wrong = rest.find((size) => size.kind === "IntArg" && !["1", "2", "3", "4"].includes(size.value.replace(/[uUlL]+$/, "")));
      if (wrong) at(wrong.first, wrong.last, message("hlsl.dimension", { type: name }));
      return;
    }
    const text = type && HOLDS.test(name) ? refused(name, type) : null;
    if (text) at(element.first, element.last, text);
  };
}
