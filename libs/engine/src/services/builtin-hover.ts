// The hover of a function the language has: an HLSL intrinsic or a method of
// a texture, buffer or ray query, with the types of the call it is in.
import { fileTokens } from "../lexer/lexer";
import { builtinDescription, intrinsicPage } from "../types/builtin-docs";
import { intrinsicSignatures, methodSignatures, type BuiltinSignature } from "../types/builtin-signatures";
import { isNumeric, typeToString, type Type } from "../types/type";
import type { HoverInfo, UnitServices } from "./services";
import { argumentTypes, fitsBuiltinParam } from "./signature-help";
import { symbolTitle, type TitleParam } from "./symbol-title";

/** `describedAs`: the name of `doc` in data/builtin-descriptions.json, by which a translation is found. */
export type BuiltinHover = Omit<HoverInfo, "location"> & { location: null; page?: string; describedAs?: string };

/** How the tables write a type that is not one of its own: `T`, `floatN`, `floatNxM`. */
const GENERIC = /^(?:T|[a-z]+[NMP](?:x[NMP])?)$/;

/** Null where no builtin function is called at the offset, as for a name the unit declares itself. */
export function builtinHover(services: UnitServices, fileId: string, offset: number): BuiltinHover | null {
  const { result, bound, rayTracing } = services.unit;
  const file = result.files.get(fileId);
  if (!file) return null;
  const written = fileTokens(file);
  const at = written.findIndex(({ start, end }) => start <= offset && offset < end);
  const name = written[at];
  if (name?.kind !== "identifier" || written[at + 1]?.text !== "(") return null;
  const method = written[at - 1]?.text === ".";
  // In code that is off, or a macro that is never used, the name is no token of the unit.
  const token = result.tokens.findIndex(({ fileId: from, start }) => from === fileId && start === name.start);
  const object = method && token > 0 ? bound.memberObjects.get(token - 1) : undefined;
  if (method && !object) return null;
  const signatures = signaturesOf(name.text, object, rayTracing);
  if (!signatures.length) return null;

  let end = at + 1;
  for (let depth = 0; end < written.length; end++) {
    if (written[end].text === "(") depth++;
    else if (written[end].text === ")" && --depth === 0) break;
  }
  const args = token >= 0 && written[end] ? argumentTypes(services, file, written[end].start) : [];
  const value = services.valueTypeAt(fileId, offset);
  return describe(name.text, object, signatures, args, value);
}

/** The function of the language with this name, a method of `object` if one is given, before it is called. */
export function describeBuiltin(name: string, object: Type | undefined, rayTracing: boolean): BuiltinHover | null {
  const signatures = signaturesOf(name, object, rayTracing);
  return signatures.length ? describe(name, object, signatures, [], null) : null;
}

const signaturesOf = (name: string, object: Type | undefined, rayTracing: boolean) =>
  object ? methodSignatures(object, name) : intrinsicSignatures(name, rayTracing);

function describe(name: string, object: Type | undefined, signatures: BuiltinSignature[], args: Array<Type | null>, value: Type | null): BuiltinHover {
  const index = Math.max(0, signatures.findIndex((signature) => fits(signature, args, value)));
  const titles = signatures.map((signature, i) => titleOf(signature, name, i === index ? args : [], i === index ? value : null));
  const described = builtinDescription(name);
  const page = object ? null : intrinsicPage(name);
  const { text: title, types: titleTypes } = titles[index];
  return {
    title, titleTypes, kind: "function", type: value ? typeToString(value) : null, location: null,
    ...(described ? { doc: described.text, describedAs: described.name } : {}), ...(page ? { page } : {}),
    ...(titles.length > 1 ? { overloads: titles.map(({ text, types }) => ({ title: text, titleTypes: types })), overloadIndex: index } : {}),
  };
}

function fits({ head, params }: BuiltinSignature, args: Array<Type | null>, value: Type | null): boolean {
  if (args.length && args.length !== params.length) return false;
  return args.every((type, i) => !type || fitsBuiltinParam(type, params[i])) && (!value || !isNumeric(value) || fitsBuiltinParam(value, head));
}

/** The signature with the types the call gives the generic ones, as far as they are known. */
function titleOf({ head, params }: BuiltinSignature, name: string, args: Array<Type | null>, value: Type | null) {
  const generic = head.slice(0, head.lastIndexOf(" "));
  const known = (type: Type | null | undefined) => (type && isNumeric(type) ? typeToString(type) : null);
  const result = GENERIC.test(generic) ? known(value) ?? generic : generic;
  return symbolTitle("function", name, result, params.map((param, i): TitleParam => {
    const [, modifier, type, label] = /^((?:in|out|inout) )?(\S+)(.*)$/.exec(param)!;
    const shown = !GENERIC.test(type) ? type : (type === generic ? known(value) : null) ?? known(args[i]) ?? type;
    const before = modifier ?? "";
    return [before + shown + label, before.length, shown.length];
  }));
}
