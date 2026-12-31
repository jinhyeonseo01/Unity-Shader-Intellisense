// What a declaration may be: the sizes of its arrays, what a struct holds and what the parameters of a function are.

import { isConstant } from "../bind/binder";
import type { Declarator, Expr, FunctionDecl, Param, StructDecl, VarDecl } from "../hlsl/ast";
import { childrenOf } from "../hlsl/walk";
import { message, type Message } from "../text/message";
import { elementOf, isNumeric } from "../types/type";
import { declaredHere, tokenSpan, type Report, type Unit } from "./finding";

/** Reports the value with the text if it is not a constant. */
export type Constant = (expr: Expr, text: Message) => void;

export type DeclarationRules = {
  array: (declared: Pick<Declarator, "name" | "nameToken" | "arrayDims" | "init">, place: "variable" | "field") => void;
  local: (decl: VarDecl) => void;
  struct: (decl: StructDecl) => void;
  parameters: (fn: FunctionDecl) => void;
  constant: Constant;
};

export function declarationRules({ ast, tokens, bound: { symbols, tokenTypes } }: Unit, report: Report): DeclarationRules {
  const at = (code: string, token: number, text: Message, earlier?: { token: number; name: string }) => report({
    code, ...tokenSpan(token), message: text, ...(earlier && { related: declaredHere(earlier.name, earlier.token) }),
  });

  /** Whether the value depends on a variable. One the binder could not compute may still be constant. */
  const varies = (expr: Expr): boolean => {
    if (expr.constant !== undefined) return false;
    if (expr.kind !== "Ident") return ["Unary", "Binary", "Ternary", "Cast"].includes(expr.kind) && childrenOf(expr).some(varies);
    const symbol = expr.symbolId === undefined ? undefined : symbols.get(expr.symbolId);
    if (symbol?.kind !== "variable" && symbol?.kind !== "parameter") return false;
    return !isConstant(symbol) || (symbol.init !== undefined && varies(symbol.init));
  };
  const constant: Constant = (expr, text) => {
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

  return {
    constant,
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
    local: ({ declarators }) => {
      for (const { semantic, name, nameToken } of declarators) if (semantic) at("HLSL_SEMANTIC", nameToken, message("hlsl.localSemantic", { name }));
    },
    struct: (decl) => {
      const { name, nameToken, fields, methods, bases } = decl;
      const declarators = fields.flatMap((field) => field.declarators);
      once(declarators);
      for (const method of methods) {
        const field = declarators.find((declarator) => declarator.name === method.name);
        if (field) at("HLSL_REDEFINITION", method.nameToken, message("hlsl.declaredTwice", { name: method.name }), { token: field.nameToken, name: method.name });
      }
      for (const field of fields) {
        if (field.modifiers.includes("static")) continue;
        for (const { init, nameToken: token } of field.declarators) {
          if (init) report({ code: "HLSL_DECLARATION", first: init.first, last: init.last, message: message("hlsl.fieldInitializer") });
          const type = elementOf(tokenTypes.get(token));
          if (type?.k === "void") at("HLSL_DECLARATION", token, message("hlsl.voidVariable", { name: tokens[token].text }));
          if (name !== null && type?.k === "struct" && symbols.get(type.symbolId)?.declToken === nameToken) at("HLSL_DECLARATION", token, message("hlsl.containsItself", { name }));
        }
      }
      if (name === null || nameToken === null || bases.length < 2) return;
      const structs = bases.filter((base) => ast.decls.some((other) => other.kind === "StructDecl" && other.name === base.name && other.keyword !== "interface"));
      if (structs.length > 1) at("HLSL_DECLARATION", structs[1].nameToken, message("hlsl.twoBases", { name }));
    },
    parameters: ({ params }) => {
      once(params);
      const own = new Set(params.map(({ name }) => name));
      for (const { name, nameToken, arrayDims, init } of params) {
        if (name === null || nameToken === null) continue;
        const type = elementOf(tokenTypes.get(nameToken));
        if (type?.k === "void") at("HLSL_DECLARATION", nameToken, message("hlsl.voidVariable", { name }));
        if (arrayDims.indexOf(null, 1) > 0) at("HLSL_DECLARATION", nameToken, message("hlsl.arrayUnsized", { name }));
        if (init?.kind === "Ident" && own.has(init.name)) report({ code: "HLSL_DECLARATION", first: init.first, last: init.last, message: message("hlsl.defaultParameter", { name: init.name }) });
      }
      const optional = params.findIndex(({ init }) => init);
      const missing = optional < 0 ? undefined : params.slice(optional).find((param): param is Param & { name: string; nameToken: number } => !param.init && param.nameToken !== null);
      if (missing) at("HLSL_DECLARATION", missing.nameToken, message("hlsl.defaultMissing", { name: missing.name }));
    },
  };
}

