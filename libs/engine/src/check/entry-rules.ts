// What Unity's compilers ask of the entry functions of a program without
// passes: how a kernel of a compute shader and a function of a ray tracing
// shader is declared. Measured in tests/programs.unity.json.

import type { BoundSymbol } from "../bind/binder";
import type { Attribute, Expr, FunctionDecl, Param } from "../hlsl/ast";
import { message, type Message } from "../text/message";
import { typeToString, type Type } from "../types/type";
import type { Report, Unit } from "./finding";
import type { Entry } from "./live-code";
import { functionsOf } from "./walk";

const KERNEL_INPUTS = new Set(["SV_DISPATCHTHREADID", "SV_GROUPTHREADID", "SV_GROUPID", "SV_GROUPINDEX"]);
const FLOATS = new Set(["float", "half", "double"]);
// The most that cs_5_0 takes.
const MAX_THREADS = 1024;
const MAX_DEPTH = 64;

/** What a function of the stage takes, as it is shown. The first one is written to. */
const RAY_PARAMETERS: Readonly<Record<string, readonly string[] | undefined>> = {
  raygeneration: [],
  miss: ["inout Payload payload"],
  closesthit: ["inout Payload payload", "Attributes attributes"],
  anyhit: ["inout Payload payload", "Attributes attributes"],
  callable: ["inout Parameters parameters"],
  intersection: [],
};
const SHADER_NAMES = ["compute", "vertex", "pixel", "hull", "domain", "geometry", "raygeneration", "intersection", "anyhit", "closesthit", "miss", "callable"];

const isOutput = ({ modifiers }: Param) => modifiers.some((word) => word === "out" || word === "inout");

/** An attribute of the function, which a prototype of it can have. `name` is in lower case, as the compilers compare it. */
export function attributeOf({ ast }: Unit, fn: FunctionDecl, name: string): Attribute | undefined {
  const own = ({ attributes }: FunctionDecl) => attributes.find((attribute) => attribute.name.toLowerCase() === name);
  return own(fn) ?? functionsOf(ast.decls).filter((other) => !other.body && other.name === fn.name).map(own).find(Boolean);
}

/** `constant`: reports a value that is not one. */
export function entryRules(unit: Unit, constant: (expr: Expr, what: Message) => void, report: Report): (entry: Entry, fn: FunctionDecl) => void {
  const { bound: { structs, tokenTypes } } = unit;
  const at = (code: string, token: number, text: Message, last = token) => report({ code, first: token, last, message: text });

  const returnsNothing = (fn: FunctionDecl) => {
    const type = tokenTypes.get(fn.nameToken);
    if (type && type.k !== "void" && type.k !== "unknown") at("HLSL_ENTRY", fn.nameToken, message("hlsl.entryReturns", { name: fn.name }));
  };

  const input = (token: number, type: Type, semantic: string) => {
    const name = semantic.toUpperCase();
    if (!KERNEL_INPUTS.has(name)) at("HLSL_SEMANTIC", token, message("hlsl.kernelSemantic", { semantic }));
    else if (type.k === "matrix") at("HLSL_SEMANTIC", token, message("hlsl.semanticType", { semantic, type: typeToString(type) }));
    else if (("base" in type && FLOATS.has(type.base)) || (name === "SV_GROUPINDEX" && type.k === "vector")) {
      at("HLSL_SEMANTIC", token, message(name === "SV_GROUPINDEX" ? "hlsl.kernelIndexType" : "hlsl.kernelInputType", { semantic, type: typeToString(type) }));
    }
  };
  const inputsIn = (token: number, type: Type) => {
    const fields: Iterable<BoundSymbol> = type.k === "struct" ? structs.get(type.symbolId)?.fields.values() ?? [] : [];
    for (const { type: fieldType, semantic, modifiers } of fields) {
      if (modifiers?.includes("static")) continue;
      if (semantic) input(token, fieldType, semantic);
      else inputsIn(token, fieldType);
    }
  };

  const threads = (fn: FunctionDecl) => {
    const found = attributeOf(unit, fn, "numthreads");
    if (!found) return at("HLSL_ENTRY", fn.nameToken, message("hlsl.threadsMissing", { name: fn.name }));
    const { nameToken, args } = found;
    if (args.length !== 3 || args.some((arg) => arg.kind === "Literal" && arg.text.includes("."))) return at("HLSL_ENTRY", nameToken, message("hlsl.threadsCount"));
    args.forEach((arg) => constant(arg, message("hlsl.threads")));
    const [x, y, z] = args.map((arg) => arg.constant);
    if (x === undefined || y === undefined || z === undefined) return;
    if (Math.min(x, y, z) < 1 || z > MAX_DEPTH || x * y * z > MAX_THREADS) {
      at("HLSL_ENTRY", args[0].first, message("hlsl.threadsRange", { most: MAX_THREADS, depth: MAX_DEPTH }), args[2].last);
    }
  };

  /** `[shader("Miss")]` names no stage: the word is compared as it is. */
  const stageNamed = (fn: FunctionDecl): boolean => {
    const word = attributeOf(unit, fn, "shader")?.args[0];
    if (word?.kind !== "Literal" || SHADER_NAMES.includes(word.text.slice(1, -1))) return true;
    at("HLSL_ENTRY", word.first, message("hlsl.shaderName", { names: SHADER_NAMES.slice(6).join(", ") }));
    return false;
  };

  /** `data`: the payload or the parameters of a call, which every stage gives back. */
  const rayStructs = ([data, attributes]: readonly Param[]) => {
    for (const param of [data, attributes]) {
      const type = param?.nameToken ? tokenTypes.get(param.nameToken) : undefined;
      if (!type || param.nameToken === null || param.name === null) continue;
      if (type.k !== "struct" && type.k !== "object" && type.k !== "unknown") at("HLSL_ENTRY", param.nameToken, message("hlsl.rayStruct", { name: param.name, type: typeToString(type) }));
      const direction = param === data ? "inout" : "in";
      if (param === data ? !param.modifiers.includes("inout") : isOutput(param)) at("HLSL_ENTRY", param.nameToken, message("hlsl.rayDirection", { name: param.name, direction }));
    }
  };

  return (entry, fn) => {
    if (!stageNamed(fn)) return;
    const parameters = RAY_PARAMETERS[entry.stage];
    if (entry.stage === "kernel") {
      returnsNothing(fn);
      threads(fn);
      for (const param of fn.params) {
        const { nameToken, modifiers, name, semantic } = param;
        const type = nameToken === null ? undefined : tokenTypes.get(nameToken);
        if (!type || nameToken === null || name === null || modifiers.includes("uniform")) continue;
        if (isOutput(param)) at("HLSL_ENTRY", nameToken, message("hlsl.kernelOutput", { name }));
        else if (semantic) input(nameToken, type, semantic);
        else inputsIn(nameToken, type);
      }
    } else if (parameters) {
      returnsNothing(fn);
      if (fn.params.length === parameters.length) rayStructs(fn.params);
      else {
        at("HLSL_ENTRY", fn.nameToken, message("hlsl.rayParameters", { name: fn.name, stage: entry.stage, parameters: `(${parameters.join(", ")})` }));
      }
    }
  };
}
