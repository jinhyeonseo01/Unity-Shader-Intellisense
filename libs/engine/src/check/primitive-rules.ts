// How the entry functions between the vertex and the fragment stage are
// declared: a geometry function, a hull function with the function of its
// patch constants, and a domain function.

import type { Attribute, Expr, FunctionDecl, Param, TypeRef } from "../hlsl/ast";
import { message, type Message } from "../text/message";
import { componentCount } from "../types/conversion";
import { isNumeric, typeToString, type Type } from "../types/type";
import { attributeOf } from "./entry-rules";
import type { Unit } from "./finding";
import type { Entry, Frame, LiveCode, LiveReport } from "./live-code";

/** How many vertices are in what a geometry function takes. */
const PRIMITIVES: Readonly<Record<string, number>> = { point: 1, line: 2, triangle: 3, lineadj: 4, triangleadj: 6 };
const STREAM = /^(?:Point|Line|Triangle)Stream$/;
const MOST_VERTICES = 1024;
const MOST_SCALARS = 1024;
const MOST_INSTANCES = 32;

/** The edges and the insides that a domain has factors for. */
const FACTORS: Readonly<Record<string, readonly [edges: number, insides: number]>> = { tri: [3, 1], quad: [4, 2], isoline: [2, 0] };
const DOMAINS = Object.keys(FACTORS);
const HULL_WORDS: Readonly<Record<string, readonly string[]>> = {
  domain: DOMAINS,
  partitioning: ["integer", "fractional_even", "fractional_odd", "pow2"],
  outputtopology: ["point", "line", "triangle_cw", "triangle_ccw"],
};
const MOST_POINTS = 32;

const stringOf = (expr: Expr | undefined) => (expr?.kind === "Literal" && expr.literalKind === "string" ? expr.text.slice(1, -1) : null);
const sizeOfPatch = ({ templateArgs }: TypeRef) => (templateArgs[1]?.kind === "IntArg" ? Number.parseInt(templateArgs[1].value, 10) : null);

/** `constant`: reports a value that is not one. */
export function primitiveRules(unit: Unit, live: LiveCode, constant: (expr: Expr, what: Message) => void, at: LiveReport): (entry: Entry, frame: Frame) => void {
  const { bound: { structs, tokenTypes, globals } } = unit;

  /** The one argument of an attribute that the function needs, or null when that is reported. */
  const needed = (entry: Entry, fn: FunctionDecl, name: string, shown: string): { attribute: Attribute; value: Expr } | null => {
    const attribute = attributeOf(unit, fn, name);
    const place = attribute?.nameToken ?? fn.nameToken;
    if (attribute?.args.length === 1) return { attribute, value: attribute.args[0] };
    at(entry, "HLSL_ENTRY", { first: place, last: place }, message("hlsl.attributeNeeded", { name: fn.name, stage: entry.stage, attribute: `[${shown}]` }));
    return null;
  };
  const oneOf = (entry: Entry, fn: FunctionDecl, name: string, words: readonly string[]): string | null => {
    const found = needed(entry, fn, name, `${name}("${words[0]}")`);
    if (!found) return null;
    const word = stringOf(found.value);
    if (word !== null && words.includes(word)) return word;
    at(entry, "HLSL_ENTRY", found.value, message("hlsl.attributeWord", { name, words: words.map((each) => `"${each}"`).join(", ") }));
    return null;
  };

  const geometry = (entry: Entry, fn: FunctionDecl) => {
    const nameOf = ({ nameToken, first }: Param) => ({ first: nameToken ?? first, last: nameToken ?? first });
    const returned = tokenTypes.get(fn.nameToken);
    if (returned && returned.k !== "void" && returned.k !== "unknown") at(entry, "HLSL_ENTRY", { first: fn.nameToken, last: fn.nameToken }, message("hlsl.entryReturns", { name: fn.name }));

    const most = needed(entry, fn, "maxvertexcount", "maxvertexcount(3)")?.value;
    if (most) constant(most, message("hlsl.vertexCount"));
    const count = most?.constant;
    if (most && count !== undefined && (count < 0 || count > MOST_VERTICES)) at(entry, "HLSL_ENTRY", most, message("hlsl.vertexCountRange", { most: MOST_VERTICES }));
    const instances = attributeOf(unit, fn, "instance")?.args[0];
    if (instances && (instances.constant ?? 0) > MOST_INSTANCES) at(entry, "HLSL_ENTRY", instances, message("hlsl.instanceCount", { most: MOST_INSTANCES }));

    for (const param of fn.params) {
      const { type, modifiers, name, arrayDims } = param;
      if (STREAM.test(type.name)) {
        const [element] = type.templateArgs;
        const vertex = element?.kind === "TypeRef" ? element.type : undefined;
        if (!modifiers.includes("inout")) at(entry, "HLSL_ENTRY", nameOf(param), message("hlsl.streamInout", { name: name ?? type.name }));
        if (!element || (vertex && isNumeric(vertex))) at(entry, "HLSL_ENTRY", { first: type.first, last: type.last }, message("hlsl.streamElement", { type: type.name }));
        const scalars = vertex?.k === "struct" && !live.hasUnlikeFields(entry, vertex) ? componentCount(vertex, structs) : null;
        if (most && count !== undefined && count <= MOST_VERTICES && scalars !== null && count * scalars > MOST_SCALARS) {
          at(entry, "HLSL_ENTRY", most, message("hlsl.vertexScalars", { count, scalars, most: MOST_SCALARS }));
        }
        continue;
      }
      const primitives = modifiers.filter((word) => Object.hasOwn(PRIMITIVES, word));
      if (!primitives.length && !arrayDims.length) continue;
      const wanted = PRIMITIVES[primitives[0]];
      const given = arrayDims[0]?.constant;
      if (primitives.length !== 1) at(entry, "HLSL_ENTRY", nameOf(param), message("hlsl.primitiveMissing", { name: name ?? "", words: Object.keys(PRIMITIVES).join(", ") }));
      else if (!arrayDims.length || (given !== undefined && given !== wanted)) at(entry, "HLSL_ENTRY", nameOf(param), message("hlsl.primitiveCount", { name: name ?? "", primitive: primitives[0], count: wanted }));
      const element = tokenTypes.get(nameOf(param).first);
      if (name !== null && element?.k === "array" && isNumeric(element.elem) && !param.semantic) at(entry, "HLSL_SEMANTIC", nameOf(param), message("hlsl.parameterSemantic", { entry: entry.symbol.name, name }));
    }
  };

  /** How many factors the fields have, by their semantic. Null: not all are known. */
  const factorsIn = (type: Type | undefined): { edges: number; insides: number } | null => {
    const members = type?.k === "struct" ? structs.get(type.symbolId) : undefined;
    if (!members || members.partial) return null;
    const count = { edges: 0, insides: 0 };
    for (const { type: field, semantic = "" } of members.fields.values()) {
      const kind = /^SV_TessFactor\d*$/i.test(semantic) ? "edges" : /^SV_InsideTessFactor\d*$/i.test(semantic) ? "insides" : null;
      if (!kind) {
        if (field.k === "struct") return null;
        continue;
      }
      const each = field.k === "array" && field.elem.k === "scalar" ? field.size : field.k === "scalar" ? 1 : null;
      if (each === null) return null;
      count[kind] += each;
    }
    return count;
  };
  const factors = (entry: Entry, domain: string, type: Type | undefined, token: number) => {
    const given = factorsIn(type);
    if (!given || !type || live.hasUnlikeFields(entry, type)) return;
    const [edges, insides] = FACTORS[domain];
    if (given.edges !== edges || given.insides !== insides) at(entry, "HLSL_ENTRY", { first: token, last: token }, message("hlsl.tessFactors", { domain, edges, insides, type: typeToString(type) }));
  };

  const inputPatch = ({ params }: FunctionDecl) => params.find(({ type }) => type.name === "InputPatch");

  const hull = (entry: Entry, fn: FunctionDecl) => {
    const domain = oneOf(entry, fn, "domain", HULL_WORDS.domain);
    oneOf(entry, fn, "partitioning", HULL_WORDS.partitioning);
    const topology = oneOf(entry, fn, "outputtopology", HULL_WORDS.outputtopology);
    if (domain !== null && domain !== "isoline" && topology === "line") {
      const { nameToken } = attributeOf(unit, fn, "outputtopology")!;
      at(entry, "HLSL_ENTRY", { first: nameToken, last: nameToken }, message("hlsl.lineTopology", { domain }));
    }
    const points = needed(entry, fn, "outputcontrolpoints", "outputcontrolpoints(3)")?.value;
    if (points?.constant !== undefined && (points.constant < 0 || points.constant > MOST_POINTS)) at(entry, "HLSL_ENTRY", points, message("hlsl.controlPoints", { most: MOST_POINTS }));

    const patch = inputPatch(fn);
    const size = patch && sizeOfPatch(patch.type);
    if (patch && (patch.type.templateArgs.length < 2 || (size !== null && size !== undefined && (size < 1 || size > MOST_POINTS)))) {
      at(entry, "HLSL_ENTRY", { first: patch.type.first, last: patch.type.last }, message("hlsl.patchSize", { most: MOST_POINTS }));
    }
    for (const { semantic, nameToken } of fn.params) {
      const type = nameToken === null ? undefined : tokenTypes.get(nameToken);
      if (nameToken !== null && type && isNumeric(type) && /^SV_OutputControlPointID$/i.test(semantic ?? "") && /^(?:float|half|double)$/.test(type.base)) {
        at(entry, "HLSL_SEMANTIC", { first: nameToken, last: nameToken }, message("hlsl.semanticType", { semantic: semantic!, type: typeToString(type) }));
      }
    }

    const constants = needed(entry, fn, "patchconstantfunc", 'patchconstantfunc("...")')?.value;
    const name = stringOf(constants);
    if (!constants || name === null) return;
    const functions = globals.get(name)?.filter(({ kind }) => kind === "function") ?? [];
    if (!functions.length) at(entry, "HLSL_ENTRY", constants, message("hlsl.patchConstants", { name }));
    const [decl, ...others] = functions.flatMap(({ declToken }) => live.functions.get(declToken) ?? []);
    if (!decl || others.length || live.isUnlike(entry, decl.nameToken)) return;
    if (domain !== null) factors(entry, domain, tokenTypes.get(decl.nameToken), constants.first);
    const other = inputPatch(decl);
    const otherSize = other && sizeOfPatch(other.type);
    if (patch && size && other && otherSize && size !== otherSize) at(entry, "HLSL_ENTRY", { first: patch.type.first, last: patch.type.last }, message("hlsl.patchDiffers", { name, size: otherSize }));
  };

  const domain = (entry: Entry, fn: FunctionDecl) => {
    const word = oneOf(entry, fn, "domain", DOMAINS);
    for (const { type, nameToken } of fn.params) {
      if (type.name === "InputPatch") at(entry, "HLSL_ENTRY", { first: type.first, last: type.last }, message("hlsl.domainPatch"));
      const given = nameToken === null ? undefined : tokenTypes.get(nameToken);
      if (word !== null && nameToken !== null && (factorsIn(given)?.edges ?? 0) > 0) factors(entry, word, given, nameToken);
    }
  };

  return (entry, { fn }) => {
    if (entry.stage === "geometry") geometry(entry, fn);
    else if (entry.stage === "hull") hull(entry, fn);
    else if (entry.stage === "domain") domain(entry, fn);
  };
}
