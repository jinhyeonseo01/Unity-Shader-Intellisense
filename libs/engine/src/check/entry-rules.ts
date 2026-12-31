// How a function that Unity compiles for a stage is declared: a kernel of a
// compute shader and a function of a ray tracing shader, whose rules are measured
// in tests/programs.unity.json, and which stages give nothing back.

import { isOutput, type FunctionDecl, type Param } from "../hlsl/ast";
import { message } from "../text/message";
import { ownFields } from "../types/conversion";
import { baseOf, isFloatBase, typeToString, type Type } from "../types/type";
import type { Constant } from "./declaration-rules";
import { attributeOf, stringOf, type Entry } from "./entries";
import { tokenSpan, type Unit } from "./finding";
import type { Frame, LiveReport } from "./live-code";
import { isRayStage, RAY_STAGES, SHADER_NAMES } from "./stage-rules";

const KERNEL_INPUTS = new Set(["SV_DISPATCHTHREADID", "SV_GROUPTHREADID", "SV_GROUPID", "SV_GROUPINDEX"]);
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

export function entryRules(unit: Unit, constant: Constant, at: LiveReport): (entry: Entry, frame: Frame) => void {
  const { bound: { structs, tokenTypes } } = unit;

  const returnsNothing = (entry: Entry, fn: FunctionDecl) => {
    const type = tokenTypes.get(fn.nameToken);
    if (type && type.k !== "void" && type.k !== "unknown") at(entry, "HLSL_ENTRY", tokenSpan(fn.nameToken), message("hlsl.entryReturns", { name: fn.name }));
  };

  const input = (entry: Entry, token: number, type: Type, semantic: string) => {
    const place = tokenSpan(token);
    const base = baseOf(type);
    const name = semantic.toUpperCase();
    if (!KERNEL_INPUTS.has(name)) at(entry, "HLSL_SEMANTIC", place, message("hlsl.kernelSemantic", { semantic }));
    else if (type.k === "matrix") at(entry, "HLSL_SEMANTIC", place, message("hlsl.semanticType", { semantic, type: typeToString(type) }));
    else if ((base && isFloatBase(base)) || (name === "SV_GROUPINDEX" && type.k === "vector")) {
      at(entry, "HLSL_SEMANTIC", place, message(name === "SV_GROUPINDEX" ? "hlsl.kernelIndexType" : "hlsl.kernelInputType", { semantic, type: typeToString(type) }));
    }
  };
  const inputsIn = (entry: Entry, token: number, type: Type) => {
    const struct = type.k === "struct" ? structs.get(type.symbolId) : undefined;
    for (const { type: fieldType, semantic } of struct ? ownFields(struct) : []) {
      if (semantic) input(entry, token, fieldType, semantic);
      else inputsIn(entry, token, fieldType);
    }
  };

  const threads = (entry: Entry, fn: FunctionDecl) => {
    const found = attributeOf(unit, fn, "numthreads");
    if (!found) return at(entry, "HLSL_ENTRY", tokenSpan(fn.nameToken), message("hlsl.threadsMissing", { name: fn.name }));
    const { nameToken, args } = found;
    if (args.length !== 3 || args.some((arg) => arg.kind === "Literal" && arg.text.includes("."))) return at(entry, "HLSL_ENTRY", tokenSpan(nameToken), message("hlsl.threadsCount"));
    args.forEach((arg) => constant(arg, message("hlsl.threads")));
    const [x, y, z] = args.map((arg) => arg.constant);
    if (x === undefined || y === undefined || z === undefined) return;
    if (Math.min(x, y, z) < 1 || z > MAX_DEPTH || x * y * z > MAX_THREADS) {
      at(entry, "HLSL_ENTRY", { first: args[0].first, last: args[2].last }, message("hlsl.threadsRange", { most: MAX_THREADS, depth: MAX_DEPTH }));
    }
  };

  /** `[shader("Miss")]` names no stage: the word is compared as it is. */
  const stageNamed = (entry: Entry, fn: FunctionDecl): boolean => {
    const word = attributeOf(unit, fn, "shader")?.args[0];
    const name = stringOf(word);
    if (!word || name === null || SHADER_NAMES.includes(name)) return true;
    at(entry, "HLSL_ENTRY", word, message("hlsl.shaderName", { names: RAY_STAGES.join(", ") }));
    return false;
  };

  /** `data`: the payload or the parameters of a call, which every stage gives back. */
  const rayStructs = (entry: Entry, [data, attributes]: readonly Param[]) => {
    for (const param of [data, attributes]) {
      const type = param?.nameToken ? tokenTypes.get(param.nameToken) : undefined;
      if (!type || param.nameToken === null || param.name === null) continue;
      if (type.k !== "struct" && type.k !== "object" && type.k !== "unknown") at(entry, "HLSL_ENTRY", tokenSpan(param.nameToken), message("hlsl.rayStruct", { name: param.name, type: typeToString(type) }));
      const direction = param === data ? "inout" : "in";
      if (param === data ? !param.modifiers.includes("inout") : isOutput(param)) at(entry, "HLSL_ENTRY", tokenSpan(param.nameToken), message("hlsl.rayDirection", { name: param.name, direction }));
    }
  };

  return (entry, { fn }) => {
    if (!stageNamed(entry, fn)) return;
    const parameters = RAY_PARAMETERS[entry.stage];
    if (entry.stage === "kernel" || entry.stage === "geometry" || isRayStage(entry.stage)) returnsNothing(entry, fn);
    if (entry.stage === "kernel") {
      threads(entry, fn);
      for (const param of fn.params) {
        const { nameToken, modifiers, name, semantic } = param;
        const type = nameToken === null ? undefined : tokenTypes.get(nameToken);
        if (!type || nameToken === null || name === null || modifiers.includes("uniform")) continue;
        if (isOutput(param)) at(entry, "HLSL_ENTRY", tokenSpan(nameToken), message("hlsl.kernelOutput", { name }));
        else if (semantic) input(entry, nameToken, type, semantic);
        else inputsIn(entry, nameToken, type);
      }
    } else if (parameters) {
      if (fn.params.length === parameters.length) rayStructs(entry, fn.params);
      else {
        at(entry, "HLSL_ENTRY", tokenSpan(fn.nameToken), message("hlsl.rayParameters", { name: fn.name, stage: entry.stage, parameters: `(${parameters.join(", ")})` }));
      }
    }
  };
}
