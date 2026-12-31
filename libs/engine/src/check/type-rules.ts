// What may be written between the `<` and `>` of a type: how large a vector is
// and what a texture or a buffer holds.

import type { Expr, Span, TypeRef } from "../hlsl/ast";
import { message, type Message } from "../text/message";
import { componentCount } from "../types/conversion";
import { holdsElements, isFormatted, objectTraits, type ObjectTraits } from "../types/objects";
import { isNumeric, isNumericTypeName, isWide, typeToString, type Type } from "../types/type";
import type { Constant } from "./declaration-rules";
import { tokenSpan, type Report, type Unit } from "./finding";
import type { ModifierRules } from "./modifier-rules";

/** Whether the brackets have to be there. `Texture2D t;` and `Buffer b;` hold float4. */
const needsElement = ({ family, access, texture }: ObjectTraits) =>
  family === "constants" || (family === "structured" && access !== "ordered") || (family === "buffer" && access === "write")
  || (texture !== undefined && (access === "write" || texture.samples));

// What a vector has at most, and an element that is read in one of the formats of a texture: four numbers of 32 bits.
const MOST_SIZE = 4;

export function typeRules({ tokens, bound: { structs } }: Unit, report: Report, constant: Constant, modifiers: ModifierRules): (ref: TypeRef) => void {
  /** Why the object cannot hold values of the type. A texture of textures compiles in one of the compilers. */
  const refused = (name: string, container: ObjectTraits, element: Type): Message | null => {
    const names = { type: name, element: typeToString(element) };
    const isSampler = element.k === "object" && objectTraits(element.name)?.family === "sampler";
    if (element.k === "void" || (container.family === "constants" ? isNumeric(element) : isSampler)) return message("hlsl.elementRefused", names);
    if (!isFormatted(container)) return null;
    const count = componentCount(element, structs);
    const size = isNumeric(element) && isWide(element.base) ? 2 : 1;
    // One of the compilers takes a matrix of four numbers.
    return count !== null && count * size > MOST_SIZE ? message("hlsl.elementTooLarge", names) : null;
  };

  return ({ name, nameToken, templateArgs, last }) => {
    if (tokens[nameToken]?.text !== name) return;
    const at = ({ first, last: end }: Span, text: Message) => report({ code: "HLSL_DECLARATION", first, last: end, message: text });
    const traits = objectTraits(name);
    if (!templateArgs.length) {
      if (traits && needsElement(traits)) at(tokenSpan(nameToken), message("hlsl.elementType", { type: name }));
      return;
    }
    const [element, ...rest] = templateArgs;
    const type = element.kind === "TypeRef" ? element.type : undefined;
    if (element.kind === "TypeRef" && element.modifiers && type) modifiers.element(element.modifiers, type, element.first);
    const dimensions = name === "vector" ? 1 : name === "matrix" ? 2 : null;
    const most = isNumericTypeName(name) ? 0 : dimensions !== null ? dimensions + 1 : traits?.texture?.samples ? 2 : traits && holdsElements(traits) ? 1 : Infinity;
    if (templateArgs.length > most) {
      at({ first: nameToken, last }, message("hlsl.typeArguments", { type: name, most, given: templateArgs.length }));
      return;
    }
    if (dimensions !== null) {
      if (type && type.k !== "scalar" && type.k !== "unknown") at(element, message("hlsl.notScalar", { type: name, element: typeToString(type) }));
      const sizes = rest.filter((size): size is Expr => size.kind !== "TypeRef");
      for (const size of sizes) constant(size, message("hlsl.dimensionConstant", { type: name }));
      const wrong = sizes.find((size) => size.constant !== undefined && (size.constant < 1 || size.constant > MOST_SIZE));
      if (wrong) at(wrong, message("hlsl.dimension", { type: name }));
      return;
    }
    const text = type && traits && holdsElements(traits) ? refused(name, traits, type) : null;
    if (text) at(element, text);
  };
}
