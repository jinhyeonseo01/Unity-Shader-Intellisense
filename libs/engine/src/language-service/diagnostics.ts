// Diagnostics of one file from its analyzed units. Each has a stable code;
// severity "error" only for what HLSL compilers reject, so package shaders
// have none (build-index checks every pass). Quick fixes are text edits in
// the same file, ready for an editor's code action.

import { tokenLocation, visibleSymbols, type BindIssue, type BoundSymbol } from "../bind/binder";
import { checkUnit } from "../check/checker";
import { entriesOf, ENTRY_PRAGMAS } from "../check/entries";
import type { Finding } from "../check/finding";
import { hiddenDeclaration } from "../check/scope-rules";
import type { ParseError, Span } from "../hlsl/ast";
import type { IncludeRecord, PragmaRecord } from "../preprocess/preprocessor";
import { lineOwnership } from "../services/file-view";
import { declarationRank, type UnitServices } from "../services/services";
import { parseShaderLab, type PropertyDecl } from "../shaderlab/shaderlab-parser";
import type { SourceFile } from "../text/source-file";
import { message, type Message } from "../text/message";
import { typeToString } from "../types/type";
import { methodNames } from "../types/builtin-signatures";
import { intrinsicNames } from "../types/builtins";
import { CSHARP_MEMBERS, CSHARP_TYPES } from "./csharp-habits";
import { BUILT_IN_FUNCTIONS, dialectNames } from "./dialect-names";
import { unitShader } from "./cursor-profile";
import { similarNames } from "./similar-names";
import { bodyMentions, directLocation, functionDeclarations, reached, sourceTokens } from "./source-structure";
import { headerNeeds } from "./undeclared-names";

export type DiagnosticSeverity = "error" | "warning" | "info";
export type TextEdit = { line: number; col: number; endLine: number; endCol: number; text: string };
export type DiagnosticFix = { title: Message; edits: TextEdit[] };
export type RelatedLocation = { fileId: string; line: number; col: number; endLine: number; endCol: number; message: Message };
export type Diagnostic = {
  code: string;
  severity: DiagnosticSeverity;
  message: Message;
  line: number;
  col: number;
  endLine: number;
  endCol: number;
  related?: RelatedLocation[];
  fixes?: DiagnosticFix[];
};

type Range = { start: number; end: number };

// Looking for the name that was meant goes through every name in sight. More
// unknown names than this are a missing include, not misspellings.
const MISSPELLED_LIMIT = 20;

// The variable for each type of property, URP's way: colors as `half4`.
const MATERIAL_TYPES: Readonly<Record<string, string | undefined>> = {
  Float: "float", Range: "float", Int: "float", Integer: "int", Color: "half4", Vector: "float4",
};
const TEXTURE_TYPES: Readonly<Record<string, { macro: string; type: string; combined?: string } | undefined>> = {
  "2D": { macro: "TEXTURE2D", type: "Texture2D", combined: "sampler2D" },
  "3D": { macro: "TEXTURE3D", type: "Texture3D", combined: "sampler3D" },
  Cube: { macro: "TEXTURECUBE", type: "TextureCube", combined: "samplerCUBE" },
  "2DArray": { macro: "TEXTURE2D_ARRAY", type: "Texture2DArray" },
  CubeArray: { macro: "TEXTURECUBE_ARRAY", type: "TextureCubeArray" },
};

/**
 * Adds the diagnostics of `fileId` in one unit to `out`. `seen` is shared
 * between the units of a file (every pass of a .shader), so a problem in code
 * several passes compile is reported once.
 */
export function addUnitDiagnostics(services: UnitServices, fileId: string, out: Diagnostic[], seen: Set<string>): void {
  const file = services.unit.result.files.get(fileId);
  if (!file) return;
  const tokens = services.unit.result.tokens;
  const bound = services.unit.bound;
  // A header that was not found can declare, define or change anything.
  const complete = services.unit.result.includes.every(({ targetFileId }) => targetFileId !== null);
  const program = complete && services.unit.program !== null;
  // Tokens a more specific diagnostic already explains.
  const explained = new Set<number>();
  let misspelled = 0;

  // Where tokens `first`..`last` are written in this file (a macro's tokens at its invocation).
  const rangeOf = (first: number, last = first): Range | null => {
    const a = tokens[first] && tokenLocation(tokens[first]);
    const b = tokens[last] && tokenLocation(tokens[last]);
    return a && b && a.fileId === fileId && b.fileId === fileId && a.start <= b.end ? { start: a.start, end: b.end } : null;
  };
  // Only tokens written here as they are can be edited.
  const editable = (...indexes: number[]) => indexes.every((i) => tokens[i] && !tokens[i].expansion && tokens[i].fileId === fileId);
  const edit = (range: Range, text: string): TextEdit => ({ ...diagnosticSpan(file, range), text });

  const add = (code: string, severity: DiagnosticSeverity, range: Range, text: Message, extra: Pick<Diagnostic, "related" | "fixes"> = {}) => {
    const key = `${code}:${range.start}:${JSON.stringify(text)}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ code, severity, message: text, ...diagnosticSpan(file, range), ...extra });
  };
  const replace = (title: Message, range: Range, text: string): Pick<Diagnostic, "fixes"> => ({ fixes: [{ title, edits: [edit(range, text)] }] });

  const rewrite = (range: Range, names: readonly string[]): Pick<Diagnostic, "fixes"> => (file ? rewriteFixes(file, range, names) : {});

  for (const e of services.unit.ast.errors) parseDiagnostic(e);
  for (const issue of bound.issues) issueDiagnostic(issue);
  for (const finding of checkUnit({ ast: services.unit.ast, tokens, bound }, {
    declarations: services.unit.ast.decls.filter(isShown), entries: program ? entriesOf(services.unit) : null,
  })) findingDiagnostic(finding);
  for (const i of bound.unresolved) unresolvedDiagnostic(i);
  if (program) includeDiagnostics();
  for (const pragma of services.unit.result.pragmas) entryDiagnostic(pragma);
  missingReturns();
  for (const d of services.unit.result.diagnostics) {
    if (d.fileId !== fileId) continue;
    add("PP_DIRECTIVE", d.severity === "error" ? "error" : "warning", { start: d.start, end: Math.max(d.start + 1, d.end) }, d.message);
  }

  /**
   * What an included file uses and nothing declares, at the line that includes
   * it: the header alone is fine, and what has to come before it is written
   * here. The first name of each include tells; the others follow from it.
   */
  function includeDiagnostics() {
    if (!file) return;
    for (const [include, [{ token, name, type }]] of headerNeeds(services, fileId)) {
      add("HLSL_HEADER_NEEDS", type ? "error" : "warning", includeRange(file, include), message("hlsl.headerNeeds", { header: include.literal.replace(/^.*[\\/]/, ""), name }),
        { related: locationOf(token, message("hlsl.usedHere", { name })) });
    }
  }

  function parseDiagnostic(e: ParseError) {
    const range = rangeOf(e.token);
    if (!range) return;
    if (e.code !== "csharpNew") {
      // Text that a missing macro stands for reads as an error, and so does a header out of its program.
      add("HLSL_PARSE", program ? "error" : "warning", range, e.message);
      return;
    }
    // `new Vector3(...)`: one fix for both C# words.
    const type = tokens[e.token + 1];
    const hlslType = CSHARP_TYPES[type.text];
    const both = rangeOf(e.token, e.token + 1);
    if (hlslType && both && editable(e.token, e.token + 1)) {
      explained.add(e.token + 1);
      add("HLSL_CSHARP_HABIT", "error", both, message("hlsl.newType", { name: type.text, hlsl: hlslType }), replace(message("fix.write", { text: hlslType }), both, hlslType));
      return;
    }
    const next = rangeOf(e.token + 1);
    add("HLSL_CSHARP_HABIT", "error", range, e.message, next && editable(e.token) ? replace(message("fix.removeNew"), { start: range.start, end: next.start }, "") : {});
  }

  /** Whether some of the declaration is written in this file. */
  function isShown({ first, last }: Span): boolean {
    return [first, last].some((token) => tokens[token] && tokenLocation(tokens[token]).fileId === fileId);
  }

  function findingDiagnostic({ code, severity, first, last, message: text, related = [], fixes = [] }: Finding) {
    const range = rangeOf(first, last);
    if (!range) return;
    const places = related.flatMap(({ token, message: text }) => locationOf(token, text));
    const written = fixes.filter(({ edits }) => editable(first, last, ...edits.map(({ token }) => token))).map(({ title, edits }) => ({
      title, edits: edits.map(({ token, at, text }) => {
        const offset = at === "before" ? tokens[token].start : tokens[token].end;
        return edit({ start: offset, end: offset }, text);
      }),
    }));
    add(code, severity ?? "error", range, text, { ...(places.length ? { related: places } : {}), ...(written.length ? { fixes: written } : {}) });
  }

  function issueDiagnostic(issue: BindIssue) {
    switch (issue.kind) {
      case "unknownType": {
        const range = rangeOf(issue.token);
        if (!range) return;
        const hlslType = CSHARP_TYPES[issue.name];
        if (hlslType) {
          add("HLSL_CSHARP_HABIT", "error", range, message("hlsl.csharpType", { name: issue.name, hlsl: hlslType }), editable(issue.token) ? replace(message("fix.write", { text: hlslType }), range, hlslType) : {});
          return;
        }
        if (hiddenDiagnostic(issue.token, range)) return;
        const names = editable(issue.token) ? dialectNames(issue.name) ?? similarNames(issue.name, typeNamesOf(services)) : [];
        add("HLSL_UNKNOWN_TYPE", "error", range, message("hlsl.unknownType", { name: issue.name }), rewrite(range, names));
        return;
      }
      case "noOverload": {
        const range = rangeOf(issue.token);
        if (!range) return;
        const args = issue.args.map((t) => (t.k === "unknown" ? "?" : typeToString(t))).join(", ");
        const related = issue.candidates.flatMap((id) => bound.symbols.get(id) ?? []).sort((a, b) => declarationRank(a) - declarationRank(b))
          .flatMap((s) => declaredAt(s, message("hlsl.candidate", { signature: `${typeToString(s.type)} ${s.name}(${s.params?.labels.join(", ") ?? ""})` })));
        add("HLSL_NO_OVERLOAD", "error", range, message("hlsl.noOverload", { name: issue.name, args }), related.length ? { related } : {});
        return;
      }
      case "swizzle": {
        const range = rangeOf(issue.token);
        if (range) add("HLSL_SWIZZLE_RANGE", "error", range, message("hlsl.swizzle", { name: issue.name, type: typeToString(issue.object) }));
        return;
      }
      case "unknownMember": {
        const range = rangeOf(issue.token);
        if (!range) return;
        const names = { name: issue.name, type: typeToString(issue.object) };
        const { struct } = issue;
        if (!struct) {
          const similar = editable(issue.token) ? similarNames(issue.name, methodNames(issue.object).map(({ name }) => name)) : [];
          add("HLSL_UNKNOWN_MEMBER", "error", range, message("hlsl.unknownMember", names), rewrite(range, similar));
          return;
        }
        const skipped = skippedMember(struct, issue.name);
        if (!skipped) return;
        if (skipped.inactive) {
          add("HLSL_UNKNOWN_MEMBER", "error", range, message("hlsl.inactiveMember", names), skipped.related ? { related: [skipped.related] } : {});
          return;
        }
        const called = tokens[issue.token + 1]?.text === "(";
        const members = bound.structs.get(struct.id);
        const similar = similarNames(issue.name, called ? members?.methods.map((method) => method.name) ?? [] : [...members?.fields.keys() ?? []]);
        add("HLSL_UNKNOWN_MEMBER", "error", range, message("hlsl.unknownMember", names),
          !similar.length ? { related: declaredAt(struct, message("hlsl.structHere", { type: struct.name })) } : editable(issue.token) ? rewrite(range, similar) : {});
        return;
      }
      case "notAValue": {
        const range = rangeOf(issue.token);
        const { kind, name } = issue.symbol;
        if (range) add("HLSL_NOT_A_VALUE", "error", range, message(kind === "function" ? "hlsl.functionAsValue" : kind === "cbuffer" ? "hlsl.bufferAsValue" : "hlsl.typeAsValue", { name }));
        return;
      }
      case "notAFunction": {
        const range = rangeOf(issue.token);
        const { name, type } = issue.symbol;
        if (range) add("HLSL_NOT_A_VALUE", "error", range, message("hlsl.notAFunction", { name, type: typeToString(type) }), { related: declaredAt(issue.symbol, message("hlsl.declaredHere", { name })) });
        return;
      }
    }
  }

  // A function that an entry point reaches and that returns nothing anywhere.
  // Measured in Unity 6000.7: FXC compiles one that is never called, and one
  // that returns only in a loop. Where a branch has no value needs the flow
  // of the code, which is not followed.
  function missingReturns() {
    const source = file && complete ? file : null;
    const silent = !source ? [] : functionDeclarations(services).filter(({ nameToken, returnType, body, first, last }) => {
      const [from, to] = [directLocation(services, first), directLocation(services, last)];
      if (!body || returnType.name === "void" || from?.fileId !== fileId || to?.fileId !== fileId || !rangeOf(nameToken)) return false;
      const inside = (token: number) => first <= token && token <= last;
      // A macro that is not defined, a skipped branch or what follows an error can have the return.
      return !bound.unresolved.some(inside) && !services.unit.ast.errors.some(({ token }) => inside(token))
        && !tokens.slice(body.first, body.last).some(({ text }) => text === "return")
        && !sourceTokens(source).some(({ text, start }) => text === "return" && from.start <= start && start < to.end);
    });
    if (!silent.length) return;
    const called = new Set([...reached(services).functions].map(({ declToken }) => declToken));
    for (const { nameToken, name, returnType } of silent) {
      if (called.has(nameToken)) add("HLSL_NO_RETURN", "error", rangeOf(nameToken)!, message("hlsl.noReturn", { name, type: returnType.name }));
    }
  }

  function declaredAt({ declToken }: BoundSymbol, text: Message): RelatedLocation[] {
    return locationOf(declToken, text);
  }

  function locationOf(nameToken: number, text: Message): RelatedLocation[] {
    const name = services.nameLocation(nameToken);
    const at = services.unit.result.files.get(name.fileId);
    return at ? [{ fileId: name.fileId, ...diagnosticSpan(at, name), message: text }] : [];
  }

  /**
   * Whether the struct declares the member in code this unit skips, and where.
   * Null: an include that was not found, or an error in the struct, can hide it.
   */
  function skippedMember({ declToken }: BoundSymbol, name: string): { inactive: boolean; related?: RelatedLocation } | null {
    const { ast, result } = services.unit;
    const struct = ast.decls.find((decl) => decl.kind === "StructDecl" && decl.nameToken === declToken);
    if (!struct || !complete
      || ast.errors.some(({ token }) => struct.first <= token && token <= struct.last)) return null;
    const first = directLocation(services, struct.first);
    const last = directLocation(services, struct.last);
    const source = first && first.fileId === last?.fileId ? result.files.get(first.fileId) : undefined;
    if (!first || !last || !source) return null;
    const inside = (at: { fileId: string; start: number }) => at.fileId === source.fileId && first.start <= at.start && at.start < last.end;
    const compiled = new Set(tokens.slice(struct.first, struct.last + 1).flatMap((token) => (token.fileId === source.fileId ? [token.start] : [])));
    const token = sourceTokens(source).find(({ kind, text, start }) => kind === "identifier" && text === name && inside({ fileId: source.fileId, start }) && !compiled.has(start));
    if (token) return { inactive: true, related: { fileId: source.fileId, ...diagnosticSpan(source, token), message: message("inactive.branch") } };
    const macros = result.macroUses.filter((use) => !use.inDirective && inside(use.expansion ?? use.location)).map((use) => use.name);
    return { inactive: bodyMentions([...result.files.values()], new Set(macros), name) };
  }

  // `#pragma vertex Vert` where nothing declares Vert. A header on its own does
  // not say which program its pragmas are for.
  function entryDiagnostic({ fileId: at, line, text, honored, otherPlatform }: PragmaRecord) {
    if (!file || at !== fileId || !honored || otherPlatform || !services.unit.program) return;
    const [stage, name] = text.trim().split(/\s+/, 2);
    // Another kernel can have macros that this one is read without.
    if (stage === "kernel" && !services.unit.program.kernels.includes(name)) return;
    if (!ENTRY_PRAGMAS.has(stage) || !/^[A-Za-z_]\w*$/.test(name ?? "") || bound.globals.get(name)?.some(({ kind }) => kind === "function")) return;
    // A skipped branch or a macro's body can have it.
    if (!complete || mentions(name)) return;
    const col = new RegExp(String.raw`^(\s*#\s*pragma\s+${stage}\s+)${name}\b`).exec(file.lineText(line))?.[1].length;
    if (col === undefined) return;
    const start = file.offsetOf({ line, col: col + 1 });
    const range = { start, end: start + name.length };
    const functions = [...new Set([...bound.globals.values()].flat().filter(({ kind, location }) => kind === "function" && location.fileId === fileId).map((s) => s.name))];
    const similar = similarNames(name, functions);
    add("HLSL_ENTRY_NOT_FOUND", "error", range, message("hlsl.entryNotFound", { stage, name }), rewrite(range, similar));
  }

  /** Whether the unit's files write the name anywhere but in the pragmas that name an entry function. */
  function mentions(name: string): boolean {
    const { program: unit, result } = services.unit;
    return [...result.files.values()].some((source) => {
      if (!source.text.includes(name)) return false;
      const owned = lineOwnership(source, unit?.pass ?? null)(services);
      return sourceTokens(source).some((token, i, all) => token.kind === "identifier" && token.text === name
        && !(ENTRY_PRAGMAS.has(all[i - 1]?.text) && all[i - 2]?.text === "pragma") && owned(source.lineOf(token.start)));
    });
  }

  /** Reports a name that is declared, but not where it is used. */
  function hiddenDiagnostic(i: number, range: Range): boolean {
    const hidden = program && tokens[i - 1]?.text !== "::" ? hiddenDeclaration(bound, i, tokens[i].text) : null;
    if (!hidden) return false;
    const { name, declToken } = hidden;
    add("HLSL_OUT_OF_SCOPE", "error", range, message(declToken > i ? "hlsl.declaredLater" : "hlsl.scopeEnded", { name }), { related: declaredAt(hidden, message("hlsl.declaredHere", { name })) });
    return true;
  }

  function unresolvedDiagnostic(i: number) {
    if (explained.has(i)) return;
    const t = tokens[i];
    const range = rangeOf(i);
    if (!range) return;
    // `Mathf.Lerp`, `Time.time`: a C# class and its member.
    const member = tokens[i + 1]?.text === "." && tokens[i + 2]?.kind === "identifier" ? CSHARP_MEMBERS[`${t.text}.${tokens[i + 2].text}`] : undefined;
    const whole = member ? rangeOf(i, i + 2) : null;
    if (member && whole) {
      add("HLSL_CSHARP_HABIT", "error", whole, message("hlsl.csharpMember", { name: `${t.text}.${tokens[i + 2].text}`, hlsl: member }), editable(i, i + 2) ? replace(message("fix.write", { text: member }), whole, member) : {});
      return;
    }
    const hlslType = CSHARP_TYPES[t.text];
    if (hlslType) {
      add("HLSL_CSHARP_HABIT", "error", range, message("hlsl.csharpType", { name: t.text, hlsl: hlslType }), editable(i) ? replace(message("fix.write", { text: hlslType }), range, hlslType) : {});
      return;
    }
    if (hiddenDiagnostic(i, range) || missingScaleOffset(i, range) || missingVariable(i, range)) return;
    add("HLSL_UNRESOLVED", "warning", range, message("hlsl.unresolved", { name: t.text }), namesMeant(i));
  }

  function namesMeant(i: number): Pick<Diagnostic, "fixes"> {
    const { text: name, expansion, start, end, fileId: at } = tokens[i];
    // A macro's argument is written after the macro's name; what its body names is written before.
    if (at !== fileId || (expansion && start < expansion.end)) return {};
    const dialect = dialectNames(name);
    if (dialect) return rewrite({ start, end }, dialect);
    const core = BUILT_IN_FUNCTIONS.get(name);
    if (core && file && bound.globals.get(core)?.some(({ kind }) => kind === "function")) {
      const position = fourComponents(i + 1);
      return { fixes: [{ title: message("fix.write", { text: core }), edits: [edit({ start, end }, core), ...(position ? [edit(position, ".xyz")] : [])] }] };
    }
    if (misspelled >= MISSPELLED_LIMIT) return {};
    misspelled += 1;
    const called = tokens[i + 1]?.text === "(";
    const visible = visibleSymbols(bound, i - 1).filter(({ kind }) => (called ? kind === "function" : kind === "variable" || kind === "parameter" || kind === "field"));
    const own = (at: { fileId: string }) => at.fileId === fileId;
    const near = visible.filter(({ container, location }) => container !== null || own(location));
    const macros = [...services.unit.macros.symbols.values()].filter(({ functionLike }) => functionLike === called);
    const names = [...near, ...visible, ...macros].map((symbol) => symbol.name).concat(called ? intrinsicNames(services.unit.rayTracing) : []);
    return rewrite({ start, end }, similarNames(name, names, name.length <= 2 ? 0 : name.length <= 5 ? 1 : 2));
  }

  /** The end of a call's only argument, where that is a variable or a member with four components. */
  function fourComponents(open: number): Range | null {
    let last = open + 1;
    while (tokens[last + 1]?.text === "." && tokens[last + 2]?.kind === "identifier") last += 2;
    const type = bound.tokenTypes.get(last);
    const at = tokens[open]?.text === "(" && tokens[last + 1]?.text === ")" && type?.k === "vector" && type.n === 4 && editable(last) ? rangeOf(last) : null;
    return at && { start: at.end, end: at.end };
  }

  // `_Map_ST`, which `TRANSFORM_TEX(uv, _Map)` writes, for the texture property `_Map`.
  function missingScaleOffset(i: number, range: Range): boolean {
    const name = tokens[i].text;
    const texture = name.endsWith("_ST") ? name.slice(0, -"_ST".length) : "";
    if (!texture || materialProperty(texture)?.property.default?.kind !== "texture") return false;
    add("SL_MISSING_ST", "error", range, message("sl.missingScaleOffset", { name, texture }), declaredBeside(i, name, [`float4 ${name};`], true));
    return true;
  }

  // `_Amount` or `sampler_Map` of the properties `_Amount` and `_Map`, with no variable for them.
  function missingVariable(i: number, range: Range): boolean {
    const name = tokens[i].text;
    const found = materialProperty(name) ?? materialProperty(name.replace(/^sampler/, ""));
    if (!found || services.unit.ast.errors.length || tokens[i + 1]?.text === "(") return false;
    const { property, shader } = found;
    if (property.name !== name && property.default?.kind !== "texture") return false;
    const number = MATERIAL_TYPES[property.type];
    const lines = number ? [`${number} ${name};`] : textureDeclarations(property);
    add("SL_MISSING_VARIABLE", "error", range, message(property.name === name ? "sl.missingVariable" : "sl.missingSampler", { name, texture: property.name }), {
      related: [{ fileId: shader.fileId, ...diagnosticSpan(shader, { start: property.nameStart, end: property.nameEnd }), message: message("sl.propertyHere") }],
      ...declaredBeside(i, name, lines, number !== undefined),
    });
    return true;
  }

  /** The property of the unit's shader, unless an include that was not found can declare its variable. */
  function materialProperty(name: string) {
    const shader = unitShader(services);
    const property = shader && parseShaderLab(shader).properties.find((candidate) => candidate.name === name);
    return property && complete ? { property, shader } : null;
  }

  /** What the unit lacks of the property's texture and sampler, written as the shader samples it. */
  function textureDeclarations({ name, type }: PropertyDecl): string[] {
    const forms = TEXTURE_TYPES[type];
    if (!forms) return [];
    const missing = bound.unresolved.filter((i) => [name, `sampler${name}`].includes(tokens[i].text));
    if (missing.some((i) => tokens[i - 1]?.text === "(" && /^tex(?:2D|3D|CUBE)/.test(tokens[i - 2]?.text))) return forms.combined ? [`${forms.combined} ${name};`] : [];
    const macros = [...services.unit.macros.symbols.values()];
    const written = (macro: string, type: string, variable: string) => (macros.some((symbol) => symbol.name === macro) ? `${macro}(${variable});` : `${type} ${variable};`);
    const lacks = (variable: string) => missing.some((i) => tokens[i].text === variable);
    return [...(lacks(name) ? [written(forms.macro, forms.type, name)] : []),
      ...(lacks(`sampler${name}`) ? [written("SAMPLER", "SamplerState", `sampler${name}`)] : [])];
  }

  /** A fix that writes the declarations at the end of UnityPerMaterial or before it, where that is in this file and above the use. */
  function declaredBeside(i: number, name: string, lines: readonly string[], inside: boolean): Pick<Diagnostic, "fixes"> {
    const buffer = services.unit.ast.decls.find((decl) => decl.kind === "CBufferDecl" && decl.name === "UnityPerMaterial");
    const place = buffer && buffer.last < i ? rangeOf(inside ? buffer.last : buffer.first) : null;
    if (!file || !place || !lines.length) return {};
    const line = file.lineOf(place.start);
    const indent = file.lineText(line).match(/^\s*/)![0] + (inside ? "    " : "");
    const at = { line, col: 1, endLine: line, endCol: 1 };
    return { fixes: [{ title: message(inside ? "fix.declareInBuffer" : "fix.declareVariable", { name }), edits: [{ ...at, text: lines.map((text) => `${indent}${text}\n`).join("") }] }] };
  }
}

/** One fix for each of `names`, written over the range. */
export function rewriteFixes(file: SourceFile, range: Range, names: readonly string[]): Pick<Diagnostic, "fixes"> {
  return names.length ? { fixes: names.map((text) => ({ title: message("fix.write", { text }), edits: [{ ...diagnosticSpan(file, range), text }] })) } : {};
}

export function diagnosticSpan(file: SourceFile, range: Range): { line: number; col: number; endLine: number; endCol: number } {
  const a = file.positionOf(range.start);
  const b = file.positionOf(range.end);
  return { line: a.line, col: a.col, endLine: b.line, endCol: b.col };
}

/** Where an include names its file, or its whole line where a macro does. */
function includeRange(file: SourceFile, { line, literal }: IncludeRecord): Range {
  const text = file.lineText(line);
  const at = text.indexOf(literal);
  const start = file.lineStartOffset(line) + (at > 0 ? at - 1 : text.search(/\S/));
  return { start, end: at > 0 ? start + literal.length + 2 : file.lineStartOffset(line) + text.trimEnd().length };
}

const BUILTIN_TYPES = ["bool", "int", "uint", "half", "float", "double"].flatMap((s) => [s, `${s}2`, `${s}3`, `${s}4`, `${s}2x2`, `${s}3x3`, `${s}4x4`])
  .concat(["void", "Texture2D", "Texture2DArray", "Texture3D", "TextureCube", "SamplerState", "StructuredBuffer", "RWTexture2D", "RWStructuredBuffer"]);

// Type names a misspelled one may have meant: common builtin ones and the unit's structs and typedefs.
function typeNamesOf(services: UnitServices): string[] {
  const user = [...services.unit.bound.symbols.values()].filter((s) => s.kind === "struct" || s.kind === "typedef").map((s) => s.name);
  return [...new Set([...BUILTIN_TYPES, ...user])];
}
