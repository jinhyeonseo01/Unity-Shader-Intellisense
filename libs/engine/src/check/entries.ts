// The functions of a program that Unity compiles for a stage, and the attributes they are declared with.

import type { BoundSymbol } from "../bind/binder";
import type { Attribute, Expr, FunctionDecl } from "../hlsl/ast";
import { functionsOf } from "../hlsl/walk";
import type { UnitServices } from "../services/services";
import { isShaderFile } from "../shaderlab/shaderlab-parser";
import type { Unit } from "./finding";

/** `unlike`: the files with code that this stage may not read as it is here. `derivatives`: the stage has them, as only the fragment stage does in most programs. */
export type Entry = { stage: string; symbol: BoundSymbol; unlike: ReadonlySet<string>; derivatives?: true };

/** The pragmas that name a function Unity compiles for a stage. */
export const ENTRY_PRAGMAS = new Set(["vertex", "fragment", "hull", "domain", "geometry", "kernel"]);

// Asking for these gives a compute shader model 6.6, which has derivatives (tests/programs.unity.json).
const SHADER_MODEL_6_6 = /^require\b.*\bint64\w*atomics\b/i;

/** The functions that Unity compiles for a stage of the unit. */
export function entriesOf({ ast, bound, program, result }: UnitServices["unit"]): Entry[] {
  // A pass is read as its fragment stage.
  const none = new Set<string>();
  if (program?.stage === "raytracing" && !isShaderFile(program.fileId)) {
    return functionsOf(ast.decls).flatMap((fn) => {
      const stage = fn.body && stringOf(attributeNamed(fn.attributes, "shader")?.args[0])?.toLowerCase();
      const symbol = stage && bound.globals.get(fn.name)?.find(({ declToken }) => declToken === fn.nameToken);
      return symbol ? [{ stage, symbol, unlike: none }] : [];
    });
  }
  if (program?.stage === "compute") {
    const derivatives = result.pragmas.some(({ honored, text }) => honored && SHADER_MODEL_6_6.test(text)) && { derivatives: true as const };
    return program.kernels.flatMap((name) => (bound.globals.get(name) ?? []).map((symbol) => ({ stage: "kernel", symbol, unlike: none, ...derivatives })));
  }
  const testing = new Set(result.macroUses.filter(({ inDirective, name }) => inDirective && name.startsWith("SHADER_STAGE_")).map(({ location }) => location.fileId));
  return result.pragmas.flatMap(({ honored, text }) => {
    const [stage, name] = text.split(/\s+/, 2);
    return honored && ENTRY_PRAGMAS.has(stage) ? (bound.globals.get(name) ?? []).map((symbol) => ({ stage, symbol, unlike: stage === "fragment" ? none : testing })) : [];
  });
}

/** `name` is in lower case, as the compilers compare it. */
export const attributeNamed = (attributes: readonly Attribute[], name: string): Attribute | undefined => attributes.find((attribute) => attribute.name.toLowerCase() === name);

/** An attribute of the function, which a prototype of it can have. */
export function attributeOf({ ast }: Unit, fn: FunctionDecl, name: string): Attribute | undefined {
  const own = ({ attributes }: FunctionDecl) => attributeNamed(attributes, name);
  return own(fn) ?? functionsOf(ast.decls).filter((other) => !other.body && other.name === fn.name).map(own).find(Boolean);
}

/** The text of a string literal. */
export const stringOf = (expr: Expr | undefined): string | null => (expr?.kind === "Literal" && expr.literalKind === "string" ? expr.text.slice(1, -1) : null);
