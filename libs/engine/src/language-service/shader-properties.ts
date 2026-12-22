// The material properties of a shader and the HLSL variables they set, and
// what goes wrong between them. Unity reports none of it as an error: a
// variable of another type reads 0 or a gray texture, and a UnityPerMaterial
// that differs between passes only turns the SRP Batcher off. What Unity does
// with each case is measured (tests/shader-properties.unity.json).

import { tokenLocation, type BoundSymbol } from "../bind/binder";
import type { CBufferDecl } from "../hlsl/ast";
import type { Location } from "../preprocess/preprocessor";
import { parseKeywordGroups } from "../profile/build-profile";
import type { ReferenceTarget, UnitServices } from "../services/services";
import { propertySites, TEXTURE_HELPERS } from "../shaderlab/material-properties";
import { propertyKeywords } from "../shaderlab/property-keywords";
import { parseShaderLab, type PassNode, type PropertyDecl, type ShaderDocument } from "../shaderlab/shaderlab-parser";
import { message, type Message } from "../text/message";
import type { SourceFile } from "../text/source-file";
import { typeToString, type Type } from "../types/type";
import { unitShader } from "./cursor-profile";
import { diagnosticSpan, type Diagnostic, type DiagnosticFix, type DiagnosticSeverity, type RelatedLocation } from "./diagnostics";
import { functionDeclarations } from "./source-structure";

const MATERIAL_BUFFER = "UnityPerMaterial";
const ENTRY_STAGES = new Set(["vertex", "fragment", "hull", "domain", "geometry"]);

/** The variable a material or a script can set under this name in the unit. */
export function uniformNamed({ unit }: UnitServices, name: string): BoundSymbol | null {
  const [symbol] = unit.bound.globals.get(name) ?? [];
  if (symbol?.kind !== "variable") return null;
  const isStatic = unit.ast.decls.some((decl) => decl.kind === "VarDecl" && decl.modifiers.some((word) => word === "static" || word === "groupshared")
    && decl.declarators.some(({ nameToken }) => nameToken === symbol.declToken));
  return isStatic ? null : symbol;
}

/** Where the shader's ShaderLab writes the property that sets the target, for a unit that has the variable. */
export function propertyReferences(services: UnitServices, target: ReferenceTarget, includeDeclaration: boolean): Location[] {
  const shader = unitShader(services);
  const symbol = shader && uniformNamed(services, target.name);
  if (!symbol || services.boundReferenceTarget(symbol).key !== target.key) return [];
  const sites = propertySites(parseShaderLab(shader)).filter(({ name }) => name === target.name);
  if (!sites.some(({ declaration }) => declaration)) return [];
  return sites.filter(({ declaration }) => includeDeclaration || !declaration).map(({ start, end }) => ({ fileId: shader.fileId, start, end }));
}

const TEXTURE_DIMENSIONS: Readonly<Record<string, string>> = {
  Texture2D: "2D", sampler2D: "2D", Texture2DArray: "2DArray", Texture3D: "3D", sampler3D: "3D",
  TextureCube: "Cube", samplerCUBE: "Cube", TextureCubeArray: "CubeArray",
};
const NUMBERS = new Set(["Float", "Range", "Int", "Integer"]);
const VECTORS = new Set(["Color", "Vector"]);
const TEXTURES = new Set(Object.values(TEXTURE_DIMENSIONS));

/** What a variable of the type reads in place of the property's value; null when it reads the value, or that is not known. */
function misreads({ type }: PropertyDecl, variable: Type): "zero" | "gray" | null {
  if (variable.k === "object") {
    const dimension = TEXTURE_DIMENSIONS[variable.name];
    if (!dimension) return null;
    return NUMBERS.has(type) || VECTORS.has(type) || (TEXTURES.has(type) && type !== dimension) ? "gray" : null;
  }
  if (variable.k !== "scalar" && variable.k !== "vector" && variable.k !== "matrix") return null;
  if (NUMBERS.has(type)) return variable.k === "scalar" ? null : "zero";
  if (VECTORS.has(type)) return variable.k === "vector" ? null : "zero";
  return TEXTURES.has(type) ? "zero" : null;
}

type Member = { name: string; symbol: BoundSymbol; offset: number; size: number };
type MaterialBuffer = { decl: CBufferDecl; members: Member[]; size: number };
type PassFacts = {
  services: UnitServices;
  pass: PassNode;
  subShader: number;
  buffer: MaterialBuffer | null;
  /** Ids of the variables that code an entry point reaches reads. */
  reads: ReadonlySet<string>;
  /** Every include was found and the HLSL parsed, so that a name the unit lacks is not there. */
  whole: boolean;
};

// Bytes of a value in a constant buffer; null where the rules are not modeled.
function byteSize(type: Type): number | null {
  if (type.k === "array") {
    const element = byteSize(type.elem);
    return element === null || type.size === null ? null : (type.size - 1) * Math.ceil(element / 16) * 16 + element;
  }
  if (type.k !== "scalar" && type.k !== "vector" && type.k !== "matrix") return null;
  if (/64|double/.test(type.base)) return null;
  if (type.k === "matrix") return (type.cols - 1) * 16 + type.rows * 4;
  return type.k === "vector" ? type.n * 4 : 4;
}

/** The members with their places: a value does not cross a 16-byte register, and an array or a matrix starts one. */
function materialBuffer({ unit: { ast, bound } }: UnitServices): MaterialBuffer | null {
  const decl = ast.decls.find((candidate) => candidate.kind === "CBufferDecl" && candidate.name === MATERIAL_BUFFER) as CBufferDecl | undefined;
  if (!decl) return null;
  const members: Member[] = [];
  let end = 0;
  for (const member of decl.members) {
    if (member.kind !== "VarDecl") return null;
    for (const { name, nameToken, register } of member.declarators) {
      const symbol = bound.globals.get(name)?.find(({ declToken }) => declToken === nameToken);
      const size = symbol && !register ? byteSize(symbol.type) : null;
      if (!symbol || size === null) return null;
      const aligned = symbol.type.k === "array" || symbol.type.k === "matrix" || end % 16 + size > 16;
      const offset = aligned ? Math.ceil(end / 16) * 16 : end;
      members.push({ name, symbol, offset, size });
      end = offset + size;
    }
  }
  return { decl, members, size: Math.ceil(end / 16) * 16 };
}

function reachedReads(services: UnitServices): Set<string> {
  const { bound, result } = services.unit;
  const bodies = new Map(functionDeclarations(services).filter(({ body }) => body).map((fn) => [fn.nameToken, fn]));
  const occurrences = [...bound.occurrences].sort((a, b) => a.token - b.token);
  const firstFrom = (token: number) => {
    let low = 0;
    for (let high = occurrences.length; low < high;) {
      const middle = (low + high) >> 1;
      if (occurrences[middle].token < token) low = middle + 1;
      else high = middle;
    }
    return low;
  };
  const functions = new Set<BoundSymbol>();
  for (const pragma of result.pragmas) {
    const [stage, entry] = pragma.text.split(/\s+/, 2);
    if (pragma.honored && ENTRY_STAGES.has(stage)) for (const symbol of bound.globals.get(entry) ?? []) functions.add(symbol);
  }
  const reads = new Set<string>();
  // A Set visits what is added while it is iterated.
  for (const { declToken } of functions) {
    const body = bodies.get(declToken);
    if (!body) continue;
    for (let i = firstFrom(body.first); i < occurrences.length && occurrences[i].token <= body.last; i++) {
      const symbol = bound.symbols.get(occurrences[i].symbolId);
      if (symbol?.kind === "function") functions.add(symbol);
      else if (symbol?.kind === "variable" && occurrences[i].role !== "decl") reads.add(symbol.id);
    }
  }
  return reads;
}

const facts = new WeakMap<UnitServices, PassFacts | null>();

function passFacts(services: UnitServices, doc: ShaderDocument): PassFacts | null {
  const { unit } = services;
  let known = facts.get(services);
  if (known === undefined) {
    const pass = unit.pass && doc.subShaders[unit.pass.subShader]?.passes[unit.pass.pass];
    known = pass ? {
      services, pass, subShader: unit.pass!.subShader, buffer: materialBuffer(services), reads: reachedReads(services),
      whole: !unit.ast.errors.length && unit.result.includes.every(({ targetFileId }) => targetFileId !== null),
    } : null;
    facts.set(services, known);
  }
  return known;
}

const passTitle = ({ pass }: PassFacts) => pass.name ?? `Pass ${pass.index}`;

/**
 * Adds what is wrong between the shader's properties and its HLSL. For the
 * .shader, `units` are its passes; for a header, the pass it is seen in, and
 * only what the header itself declares is said.
 */
export function addPropertyDiagnostics(units: readonly UnitServices[], fileId: string, out: Diagnostic[]): void {
  const shader = units.map(unitShader).find((file) => file !== null);
  if (!shader) return;
  const doc = parseShaderLab(shader);
  // Unity reads no property of a shader with a syntax error.
  if (doc.errors.length) return;
  const passes = units.flatMap((services) => passFacts(services, doc) ?? []);
  const seen = new Set<string>();
  const sourceOf = (id: string) => passes.map(({ services }) => services.unit.result.files.get(id)).find((file) => file !== undefined);
  const related = (at: Location, text: Message): RelatedLocation[] => {
    const file = sourceOf(at.fileId);
    return file ? [{ fileId: at.fileId, ...diagnosticSpan(file, at), message: text }] : [];
  };
  const add = (code: string, severity: DiagnosticSeverity, at: Location, text: Message, near: RelatedLocation[] = [], fixes: DiagnosticFix[] = []) => {
    const key = `${code}:${at.start}:${JSON.stringify(text)}`;
    const file = at.fileId === fileId ? sourceOf(fileId) : undefined;
    if (!file || seen.has(key)) return;
    seen.add(key);
    out.push({ code, severity, message: text, ...diagnosticSpan(file, at), ...(near.length ? { related: near } : {}), ...(fixes.length ? { fixes } : {}) });
  };
  const inProperties = ({ nameStart, nameEnd }: PropertyDecl): Location => ({ fileId: shader.fileId, start: nameStart, end: nameEnd });

  // A name Unity finds twice keeps its first entry.
  const properties = new Map([...doc.properties].reverse().map((property) => [property.name, property]));
  for (const facts of passes) for (const property of properties.values()) {
    const symbol = uniformNamed(facts.services, property.name);
    const wrong = symbol && misreads(property, symbol.type);
    if (!symbol || !wrong) continue;
    const declared = facts.services.nameLocation(symbol.declToken);
    const args = { name: property.name, property: property.type, type: typeToString(symbol.type) };
    const text = wrong === "gray" ? message("sl.propertyReadsGray", args) : message("sl.propertyReadsZero", args);
    // Where the variable is in another file, the shader's own entry tells it.
    if (declared.fileId === fileId) add("SL_PROPERTY_TYPE", "warning", declared, text, related(inProperties(property), message("sl.propertyHere")));
    else add("SL_PROPERTY_TYPE", "warning", inProperties(property), text, related(declared, message("sl.variableHere")));
  }

  for (const facts of passes) if (usesBatcher(facts)) addBatcherDiagnostics(facts);
  if (fileId === shader.fileId) {
    for (const subShader of new Set(passes.map((facts) => facts.subShader))) {
      addLayoutDiagnostics(passes.filter((facts) => facts.subShader === subShader && usesBatcher(facts)));
    }
    addToggleDiagnostics();
  }

  /** The SRP Batcher takes what a pass reads of a material from UnityPerMaterial alone. */
  function addBatcherDiagnostics({ services, buffer, reads }: PassFacts) {
    const { bound } = services.unit;
    const inside = new Set(buffer?.members.map(({ symbol }) => symbol.id));
    const ofMaterial = (name: string) => properties.has(name) || TEXTURE_HELPERS.some((end) => name.endsWith(end)
      && TEXTURES.has(properties.get(name.slice(0, -end.length))?.type ?? ""));
    for (const id of reads) {
      const symbol = bound.symbols.get(id)!;
      // Textures are never in the buffer, and an array is never a property.
      if (symbol.type.k === "object" || symbol.type.k === "array" || uniformNamed(services, symbol.name) !== symbol) continue;
      const declared = services.nameLocation(symbol.declToken);
      const property = properties.get(symbol.name);
      if (inside.has(id) ? ofMaterial(symbol.name) : !ofMaterial(symbol.name)) continue;
      const text = message(inside.has(id) ? "sl.batcherNoProperty" : "sl.batcherOutside", { name: symbol.name });
      if (declared.fileId === fileId || !property) add("SL_SRP_BATCHER", "info", declared, text);
      else add("SL_SRP_BATCHER", "info", inProperties(property), text, related(declared, message("sl.variableHere")));
    }
  }

  /** Unity compares the buffers of a SubShader's passes with the first one that is read. */
  function addLayoutDiagnostics(group: readonly PassFacts[]) {
    const [first, ...others] = group.filter(({ buffer, reads }) => buffer?.members.some(({ symbol }) => reads.has(symbol.id)));
    for (const other of others) {
      const a = first.buffer!;
      const b = other.buffer!;
      const spell = ({ symbol }: Member) => `${typeToString(symbol.type)} ${symbol.name}`;
      const names = new Map(a.members.map((member) => [member.name, member]));
      // A name the first buffer lacks, where that one has another name.
      const moved = b.members.some(({ name, symbol, offset, size }) => other.reads.has(symbol.id) && !names.has(name)
        && a.members.some((member) => member.offset < offset + size && offset < member.offset + member.size));
      if (a.size === b.size && !moved) continue;
      const [has, lacks] = [[a, b], [b, a]].map(([from, to]) => {
        const written = new Set(to.members.map(spell));
        return from.members.map(spell).filter((member) => !written.has(member));
      });
      const difference = [...has.map((member) => `-${member}`), ...lacks.map((member) => `+${member}`)].join(", ");
      const at = tokenLocation(other.services.unit.result.tokens[b.decl.nameToken]);
      const firstAt = tokenLocation(first.services.unit.result.tokens[a.decl.nameToken]);
      const { nameToken, start } = other.pass;
      add("SL_SRP_BATCHER", "info", at.fileId === fileId ? at
        : { fileId, start: nameToken?.start ?? start, end: nameToken?.end ?? start + "Pass".length },
      message("sl.batcherDiffers", { pass: passTitle(other), first: passTitle(first), difference }),
      related(firstAt, message("sl.bufferHere", { pass: passTitle(first) })), copyBuffer(first, other));
    }
  }

  /** Makes the second buffer the first's text, where both are written in this file and the second reads nothing it would lose. */
  function copyBuffer(from: PassFacts, to: PassFacts): DiagnosticFix[] {
    const file = sourceOf(fileId)!;
    const inner = ({ services: { unit: { result: { tokens } } }, buffer }: PassFacts) => {
      const open = tokens.findIndex((token, i) => i > buffer!.decl.nameToken && token.text === "{");
      const close = tokens.findIndex((token, i) => i > open && token.text === "}");
      const start = tokenLocation(tokens[open]);
      const end = tokenLocation(tokens[close]);
      return start.fileId === fileId && end.fileId === fileId && start.end < end.start ? { start: start.end, end: end.start } : null;
    };
    const source = inner(from);
    const target = inner(to);
    const kept = new Set(from.buffer!.members.map(({ name }) => name));
    if (!source || !target || to.buffer!.members.some(({ name, symbol }) => to.reads.has(symbol.id) && !kept.has(name))) return [];
    return [{ title: message("fix.copyBuffer", { pass: passTitle(from) }), edits: [{ ...diagnosticSpan(file, target), text: file.text.slice(source.start, source.end) }] }];
  }

  /** `[Toggle(_KEYWORD)]` and `[KeywordEnum]` whose keywords no pass declares, so that they change nothing. */
  function addToggleDiagnostics() {
    // A pass of another shader, or HLSL not read whole, can declare them.
    if (!passes.length || passes.some(({ whole }) => !whole) || passes.length !== doc.programBlocks.filter(({ kind }) => kind === "program").length
      || doc.subShaders.some((sub) => sub.passes.some(({ usePass }) => usePass !== null))) return;
    const declared = new Set(passes.flatMap(({ services }) => parseKeywordGroups(services.unit.result.pragmas).flatMap(({ options }) => options)));
    const referenced = new Set(propertySites(doc).flatMap(({ name, declaration }) => (declaration ? [] : [name])));
    for (const property of properties.values()) {
      const drawer = propertyKeywords(property);
      if (!drawer?.keywords.length || drawer.keywords.some((keyword) => declared.has(keyword))) continue;
      // HLSL or a command (`ZWrite [_ZWrite]`) can read the number instead.
      if (referenced.has(property.name) || passes.some(({ services }) => uniformNamed(services, property.name))) continue;
      const keywords = drawer.keywords.join(", ");
      add("SL_TOGGLE_KEYWORD", "warning", { fileId, start: drawer.attribute.start, end: drawer.attribute.end },
        message("sl.toggleUndeclared", { name: property.name, keywords }), [], declareKeywords(drawer.keywords));
    }
  }

  function declareKeywords(keywords: readonly string[]): DiagnosticFix[] {
    const file = sourceOf(fileId)!;
    const [facts] = passes;
    const { program } = facts.pass;
    if (!program) return [];
    const lines = Array.from({ length: program.endLine - program.startLine + 1 }, (_, i) => program.startLine + i);
    const last = lines.filter((line) => /^\s*#\s*pragma\b/.test(file.lineText(line))).at(-1);
    if (last === undefined) return [];
    const indent = file.lineText(last).match(/^\s*/)![0];
    const at = { line: last + 1, col: 1 };
    return [{ title: message("fix.declareKeyword", { keywords: keywords.join(", "), pass: passTitle(facts) }),
      edits: [{ ...at, endLine: at.line, endCol: at.col, text: `${indent}#pragma shader_feature_local ${keywords.join(" ")}\n` }] }];
  }
}

/** The SRP Batcher draws only what a scriptable pipeline draws. */
const usesBatcher = ({ services }: PassFacts) =>
  [...services.unit.result.files.keys()].some((id) => id.startsWith("Packages/com.unity.render-pipelines."));
