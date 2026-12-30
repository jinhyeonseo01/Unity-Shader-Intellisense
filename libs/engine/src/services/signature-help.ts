// Signature help at a cursor: the call the cursor is in, the
// overloads of the called name, the parameter being typed, and the overload
// that fits the arguments typed so far.
//
// The call is found on the lexed source text, not the preprocessed tokens:
// parentheses and commas in comments and strings do not count, and a call
// written through a macro is seen as written.

import { lex } from "../lexer/lexer";
import type { Token } from "../lexer/tokens";
import type { SourceFile } from "../text/source-file";
import type { BoundSymbol } from "../bind/binder";
import { conversionCost } from "../types/conversion";
import { isNumeric, parseNumericTypeName, typeToString, type Type } from "../types/type";
import { builtinFacts } from "../types/builtin-docs";
import { intrinsicSignatures, methodSignatures, type BuiltinSignature } from "../types/builtin-signatures";
import { argumentType } from "./argument-type";
import { docCommentAbove } from "../text/doc-comment";
import type { NameFacts } from "./described-symbols";
import { functionOverloads, type UnitServices } from "./services";

/** `parameters`: [start, end) of each parameter in `label`, so the editor
 *  highlights the right one even when two read the same (`float, float`).
 *  `source`: where it is declared; `inEffect: false` for a macro definition
 *  that the current profile skips (another platform's or keyword's branch).
 *  `builtin`: an HLSL intrinsic (`object: null`) or a method of that object type.
 *  The rest is what a hover says of the name; `fileId`: the file that declares it. */
export type SignatureInfo = NameFacts & {
  fileId: string | null;
  label: string;
  parameters: Array<[number, number]>;
  source?: { fileId: string; line: number; inEffect: boolean };
  builtin?: { object: string | null };
};
export type SignatureHelp = { signatures: SignatureInfo[]; activeSignature: number; activeParameter: number };

/** The call around `offset`: its name and the arguments typed so far (the last one is being typed).
 *  `method`: written `x.Name(`; `receiver`: the token of `x` when it is a plain name (null otherwise). */
type EnclosingCall = { name: string; args: Token[][]; method: boolean; receiver: Token | null };

const STATEMENT_END = new Set([";", "{", "}"]);

function enclosingCall(file: SourceFile, offset: number): EnclosingCall | null {
  const tokens = lex(file, { end: offset }).filter((t) => t.kind !== "eof" && t.end <= offset);
  let depth = 0;
  let open = -1;
  for (let i = tokens.length - 1; i >= 0; i -= 1) {
    const t = tokens[i];
    if (t.kind === "hash") return null; // a directive line
    if (t.kind !== "punct") continue;
    if (t.text === ")" || t.text === "]") depth += 1;
    else if (t.text === "(" || t.text === "[") {
      if (depth === 0) {
        if (t.text === "[") return null; // inside an index, not an argument list
        open = i;
        break;
      }
      depth -= 1;
    } else if (depth === 0 && STATEMENT_END.has(t.text)) return null;
  }
  const nameToken = tokens[open - 1];
  if (open < 0 || nameToken?.kind !== "identifier") return null;
  const args: Token[][] = [[]];
  depth = 0;
  for (const t of tokens.slice(open + 1)) {
    if (t.kind === "punct" && (t.text === "(" || t.text === "[")) depth += 1;
    else if (t.kind === "punct" && (t.text === ")" || t.text === "]")) depth -= 1;
    if (depth === 0 && t.kind === "punct" && t.text === ",") args.push([]);
    else args[args.length - 1].push(t);
  }
  const dot = tokens[open - 2];
  const method = dot?.kind === "punct" && dot.text === ".";
  const before = method ? tokens[open - 3] : undefined;
  const receiver = before?.kind === "identifier" && !(tokens[open - 4]?.kind === "punct" && tokens[open - 4].text === ".") ? before : null;
  return { name: nameToken.text, args, method, receiver };
}

function joinSignature(head: string, params: readonly string[]): Pick<SignatureInfo, "label" | "parameters"> {
  let label = `${head}(`;
  const parameters: Array<[number, number]> = [];
  params.forEach((p, k) => {
    if (k > 0) label += ", ";
    parameters.push([label.length, label.length + p.length]);
    label += p;
  });
  return { label: `${label})`, parameters };
}

function functionSignature(services: UnitServices, s: BoundSymbol): SignatureInfo {
  return { ...joinSignature(`${typeToString(s.type)} ${s.name}`, s.params!.labels), ...services.factsOf(s), fileId: services.nameLocation(s.declToken).fileId };
}

// Every `#define NAME(params)` of a function-like macro in the unit's files,
// skipped branches included: URP defines many API macros once per platform
// (`SAMPLE_TEXTURE2D` in D3D11.hlsl, Metal.hlsl, ...) and per keyword, and
// some get redefined (URP's Core.hlsl replaces `SAMPLE_TEXTURE2D` to add the
// global mip bias). The one in effect, and active, is the definition the
// preprocessor ended with.
function macroSignatures(services: UnitServices, name: string): { signatures: SignatureInfo[]; active: number; variadic: boolean[] } {
  const result = services.unit.result;
  const current = result.finalMacros.get(name);
  const currentFile = current && !current.predefined && current.params !== null ? result.files.get(current.location.fileId) : undefined;
  const inEffectAt = current && currentFile ? `${current.location.fileId}:${currentFile.lineOf(current.location.start)}` : null;
  // `name` is an identifier: nothing in it needs escaping.
  const pattern = new RegExp(`^[ \\t]*#[ \\t]*define[ \\t]+${name}\\(([^)]*)\\)`, "gm");
  const signatures: SignatureInfo[] = [];
  const variadic: boolean[] = [];
  let active = -1;
  for (const [fileId, file] of result.files) {
    for (const match of file.text.matchAll(pattern)) {
      const line = file.lineOf(match.index ?? 0);
      // A parameter list continued over lines (a \ at the end) reads as one line.
      const params = match[1].replace(/\\\r?\n/g, " ").split(",").map((p) => p.trim()).filter(Boolean);
      const inEffect = `${fileId}:${line}` === inEffectAt;
      if (inEffect) active = signatures.length;
      const doc = docCommentAbove(file.text, line);
      signatures.push({ ...joinSignature(name, params), kind: "macro", name, global: true, fileId, source: { fileId, line, inEffect }, ...(doc ? { doc } : {}) });
      variadic.push(params[params.length - 1] === "...");
    }
  }
  return { signatures, active: Math.max(0, active), variadic };
}

// Whether an argument of type `arg` fits a builtin parameter written in the
// table's notation (`T`, `floatN`, `floatNxM`, a concrete type). Only the
// shape decides: HLSL converts between scalar bases freely.
export function fitsBuiltinParam(arg: Type, param: string): boolean {
  const type = param.replace(/^(?:in|out|inout)\s+/, "").split(/\s+/)[0];
  if (type === "T") return isNumeric(arg);
  if (/^[a-z]+[NM]x[NMP]$/.test(type)) return arg.k === "matrix";
  if (/^[a-z]+[NM]$/.test(type)) return arg.k === "scalar" || arg.k === "vector";
  const concrete = parseNumericTypeName(type);
  if (!concrete) return true; // objects, strings: not judged here
  if (concrete.k === "scalar") return arg.k === "scalar";
  return isNumeric(arg) && arg.k !== "matrix";
}

function builtinHelp(name: string, list: BuiltinSignature[], object: string | null, argTypes: Array<Type | null>, activeParameter: number): SignatureHelp | null {
  if (list.length === 0) return null;
  const fits = (b: BuiltinSignature) => (b.params.length > activeParameter || b.params[b.params.length - 1] === "...")
    && argTypes.every((t, k) => !t || !b.params[k] || fitsBuiltinParam(t, b.params[k]));
  const variadic = (b: BuiltinSignature) => b.params[b.params.length - 1] === "...";
  const active = Math.max(0, list.findIndex(fits));
  const parameter = variadic(list[active]) ? Math.min(activeParameter, list[active].params.length - 1) : activeParameter;
  return {
    signatures: list.map((b) => ({ ...joinSignature(b.head, b.params), ...builtinFacts(name), fileId: null, builtin: { object } })),
    activeSignature: active,
    activeParameter: parameter,
  };
}

/** What tells the types of a call's arguments at `offset`; `typeOfName`: of a plain name declared before it. */
function callTypes(services: UnitServices, fileId: string, offset: number) {
  const symbols = [...services.unit.bound.symbols.values()];
  const typeOfName = (name: string) => {
    const decls = symbols.filter((s) => s.name === name && (s.kind === "variable" || s.kind === "parameter")
      && (s.location.fileId !== fileId || s.location.start < offset));
    return decls.length ? decls[decls.length - 1].type : null;
  };
  // Types of the arguments already typed (`a.xyz * 2`, `float3(0, 1, 0)`, ...).
  const context = {
    rayTracing: services.unit.rayTracing,
    valueTypeAt: (t: Token) => services.valueTypeAt(t.fileId, t.start),
    typeOfName,
    fieldType: (struct: Type, name: string) => (struct.k === "struct"
      ? symbols.find((s) => s.kind === "field" && s.container === struct.symbolId && s.name === name)?.type ?? null
      : null),
  };
  return { symbols, typeOfName, typesOf: (args: Token[][]) => args.map((arg) => argumentType(arg, context)) };
}

/** The types of all arguments of the call that ends at `offset`, its closing parenthesis. */
export function argumentTypes(services: UnitServices, file: SourceFile, offset: number): Array<Type | null> {
  const call = enclosingCall(file, offset);
  return call ? callTypes(services, file.fileId, offset).typesOf(call.args.filter((arg) => arg.length)) : [];
}

export function signatureHelp(services: UnitServices, fileId: string, offset: number): SignatureHelp | null {
  const file = services.unit.result.files.get(fileId);
  if (!file) return null;
  const call = enclosingCall(file, offset);
  if (!call) return null;
  const { symbols, typeOfName, typesOf } = callTypes(services, fileId, offset);
  const activeParameter = call.args.length - 1;
  const argTypes = typesOf(call.args.slice(0, -1));

  if (call.method) {
    // `tex.Sample(`: the methods of the receiver's object type.
    const object = call.receiver ? typeOfName(call.receiver.text) : null;
    if (!object || object.k !== "object") return null;
    return builtinHelp(call.name, methodSignatures(object, call.name), typeToString(object), argTypes, activeParameter);
  }
  const overloads = functionOverloads(symbols, call.name);
  if (overloads.length === 0) {
    // No function by that name: a function-like macro (`SAMPLE_TEXTURE2D(tex, sampler, uv)`),
    // else an intrinsic (`lerp(`).
    const macros = macroSignatures(services, call.name);
    if (macros.signatures.length === 0) return builtinHelp(call.name, intrinsicSignatures(call.name, services.unit.rayTracing), null, argTypes, activeParameter);
    // Past the last parameter of a variadic macro, `...` stays the current one.
    const last = macros.signatures[macros.active].parameters.length - 1;
    const parameter = macros.variadic[macros.active] ? Math.min(activeParameter, last) : activeParameter;
    return { signatures: macros.signatures, activeSignature: macros.active, activeParameter: parameter };
  }

  const fits = (s: BoundSymbol) => s.params!.types.length > activeParameter
    && argTypes.every((t, k) => !t || conversionCost(t, s.params!.types[k], services.unit.bound.structs) < Infinity);
  if (services.unit.rayTracing && !overloads.some(fits)) {
    const builtin = builtinHelp(call.name, intrinsicSignatures(call.name, true), null, argTypes, activeParameter);
    if (builtin) return builtin;
  }
  const exact = overloads.findIndex((s) => fits(s) && argTypes.every((t, k) => !t || conversionCost(t, s.params!.types[k], services.unit.bound.structs) === 0));
  const activeSignature = exact >= 0 ? exact : Math.max(0, overloads.findIndex(fits));
  return { signatures: overloads.map((s) => functionSignature(services, s)), activeSignature, activeParameter };
}
