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
};

const isOutput = ({ modifiers }: Param) => modifiers.some((word) => word === "out" || word === "inout");
const threadsOf = ({ attributes }: FunctionDecl): Attribute | undefined => attributes.find(({ name }) => name.toLowerCase() === "numthreads");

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
    // A prototype can have it.
    const found = threadsOf(fn) ?? functionsOf(unit.ast.decls).filter(({ body, name }) => !body && name === fn.name).map(threadsOf).find(Boolean);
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

  return (entry, fn) => {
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
      const [data] = fn.params;
      if (fn.params.length !== parameters.length || (data && !isOutput(data))) {
        at("HLSL_ENTRY", fn.nameToken, message("hlsl.rayParameters", { name: fn.name, stage: entry.stage, parameters: `(${parameters.join(", ")})` }));
      }
    }
  };
}
