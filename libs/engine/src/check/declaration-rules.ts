// What a declaration may be: the sizes of its arrays, its modifiers, what a
// struct holds and what the parameters of a function are.

import { isConstant } from "../bind/binder";
import type { Declarator, Expr, FunctionDecl, Param, StructDecl, TypeRef, VarDecl } from "../hlsl/ast";
import { message, type Message } from "../text/message";
import { isNumeric, type Type } from "../types/type";
import type { Report, Unit } from "./finding";
import { childrenOf } from "./walk";

// `Texture2D t;` holds float4, and so does a `Buffer`. These have to say what they hold.
const NEEDS_ELEMENT = /^(?:RWTexture(?:1D|2D|3D)(?:Array)?|Texture2DMS(?:Array)?|RWBuffer|(?:RW|Append|Consume)?StructuredBuffer|ConstantBuffer)$/;
const NOT_LOCAL = new Set(["extern", "uniform", "groupshared", "shared", "in", "out", "inout"]);

export type DeclarationRules = {
  type: (ref: TypeRef) => void;
  array: (declared: Pick<Declarator, "name" | "nameToken" | "arrayDims" | "init">, place: "variable" | "field") => void;
  local: (decl: VarDecl) => void;
  global: (decl: VarDecl) => void;
  struct: (decl: StructDecl) => void;
  parameters: (fn: FunctionDecl) => void;
  constant: (expr: Expr, text: Message) => void;
};

export function declarationRules({ ast, tokens, bound: { symbols, tokenTypes } }: Unit, report: Report): DeclarationRules {
  const at = (code: string, token: number, text: Message, earlier?: { token: number; name: string }) => report({
    code, first: token, last: token, message: text,
    ...(earlier && { related: [{ token: earlier.token, message: message("hlsl.declaredHere", { name: earlier.name }) }] }),
  });

  /** Whether the value depends on a variable. One the binder could not compute may still be constant. */
  const varies = (expr: Expr): boolean => {
    if (expr.constant !== undefined) return false;
    if (expr.kind !== "Ident") return ["Unary", "Binary", "Ternary", "Cast"].includes(expr.kind) && childrenOf(expr).some(varies);
    const symbol = expr.symbolId === undefined ? undefined : symbols.get(expr.symbolId);
    if (symbol?.kind !== "variable" && symbol?.kind !== "parameter") return false;
    return !isConstant(symbol) || (symbol.init !== undefined && varies(symbol.init));
  };
  const constant = (expr: Expr, text: Message) => {
    if (varies(expr)) report({ code: "HLSL_NOT_CONSTANT", first: expr.first, last: expr.last, message: text });
  };

  /** Reports each name that is there before. */
  const once = (names: ReadonlyArray<{ name: string | null; nameToken: number | null }>) => {
    const seen = new Map<string, number>();
    for (const { name, nameToken } of names) {
      if (name === null || nameToken === null) continue;
      const token = seen.get(name);
      if (token === undefined) seen.set(name, nameToken);
      else at("HLSL_REDEFINITION", nameToken, message("hlsl.declaredTwice", { name }), { token, name });
    }
  };

  /** Reports the first modifier that the declaration cannot have. */
  const modifiers = ({ modifiers: written, first, declarators: [{ nameToken }] }: VarDecl, wrong: (word: string) => boolean, key: "hlsl.localModifier" | "hlsl.globalModifier" | "hlsl.fieldModifier") => {
    const modifier = written.find(wrong);
    if (modifier === undefined) return;
    for (let i = first; i < nameToken; i += 1) {
      if (tokens[i].text !== modifier) continue;
      at("HLSL_DECLARATION", i, message(key, { modifier }));
      return;
    }
  };

  const elementOf = (type: Type | undefined): Type | undefined => (type?.k === "array" ? elementOf(type.elem) : type);

  return {
    constant,
    type: ({ name, nameToken, templateArgs }) => {
      if (NEEDS_ELEMENT.test(name) && !templateArgs.length && tokens[nameToken]?.text === name) at("HLSL_DECLARATION", nameToken, message("hlsl.elementType", { type: name }));
    },
    array: ({ name, nameToken, arrayDims, init }, place) => {
      for (const size of arrayDims) {
        if (!size) continue;
        constant(size, message("hlsl.arraySize"));
        if (size.constant !== undefined && size.constant < 0) report({ code: "HLSL_DECLARATION", first: size.first, last: size.last, message: message("hlsl.arrayNegative") });
      }
      const element = elementOf(tokenTypes.get(nameToken));
      const unsized = arrayDims.includes(null) && (place === "field" || !init || arrayDims.indexOf(null, 1) > 0);
      // An array of textures can be left open.
      if (unsized && element && (isNumeric(element) || element.k === "struct")) at("HLSL_DECLARATION", nameToken, message("hlsl.arrayUnsized", { name }));
    },
    local: (decl) => modifiers(decl, (word) => NOT_LOCAL.has(word), "hlsl.localModifier"),
    global: (decl) => modifiers(decl, (word) => word === "volatile", "hlsl.globalModifier"),
    struct: (decl) => {
      const { name, nameToken, fields, methods, bases } = decl;
      const declarators = fields.flatMap((field) => field.declarators);
      once(declarators);
      for (const method of methods) {
        const field = declarators.find((declarator) => declarator.name === method.name);
        if (field) at("HLSL_REDEFINITION", method.nameToken, message("hlsl.declaredTwice", { name: method.name }), { token: field.nameToken, name: method.name });
      }
      for (const field of fields) {
        const { modifiers: written, declarators: named } = field;
        if (written.includes("static")) continue;
        modifiers(field, (word) => word === "const", "hlsl.fieldModifier");
        for (const { init, nameToken: token } of named) {
          if (init) report({ code: "HLSL_DECLARATION", first: init.first, last: init.last, message: message("hlsl.fieldInitializer") });
          const type = elementOf(tokenTypes.get(token));
          if (name !== null && type?.k === "struct" && symbols.get(type.symbolId)?.declToken === nameToken) at("HLSL_DECLARATION", token, message("hlsl.containsItself", { name }));
        }
      }
      if (name === null || nameToken === null || bases.length < 2) return;
      const structs = bases.filter((base) => ast.decls.some((other) => other.kind === "StructDecl" && other.name === base.name && other.keyword !== "interface"));
      if (structs.length > 1) at("HLSL_DECLARATION", structs[1].nameToken, message("hlsl.twoBases", { name }));
    },
    parameters: ({ params }) => {
      once(params);
      const optional = params.findIndex(({ init }) => init);
      const missing = optional < 0 ? undefined : params.slice(optional).find((param): param is Param & { name: string; nameToken: number } => !param.init && param.nameToken !== null);
      if (missing) at("HLSL_DECLARATION", missing.nameToken, message("hlsl.defaultMissing", { name: missing.name }));
    },
  };
}

