// Diagnostics of one file from its analyzed units. Each has a stable code;
// severity "error" only for what HLSL compilers reject, so package shaders
// have none (build-index checks every pass). Quick fixes are text edits in
// the same file, ready for an editor's code action.

import { tokenLocation, type BindIssue } from "../bind/binder";
import type { ParseError } from "../hlsl/ast";
import type { PragmaRecord } from "../preprocess/preprocessor";
import { unitLineFilter } from "../services/file-view";
import type { UnitServices } from "../services/services";
import { isShaderFile, parseShaderLab } from "../shaderlab/shaderlab-parser";
import type { SourceFile } from "../text/source-file";
import { message, type Message } from "../text/message";
import { typeToString } from "../types/type";
import { CSHARP_MEMBERS, CSHARP_TYPES } from "./csharp-habits";
import { isWholeFileProgram } from "../unit/package-units";
import { shaderLineOwners } from "../unit/unity-pass-unit";
import { unitShader } from "./cursor-profile";
import { ENTRY_PRAGMAS, sourceTokens } from "./source-structure";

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
  // Tokens a more specific diagnostic already explains.
  const explained = new Set<number>();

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

  for (const e of services.unit.ast.errors) parseDiagnostic(e);
  for (const issue of bound.issues) issueDiagnostic(issue);
  for (const i of bound.unresolved) unresolvedDiagnostic(i);
  for (const pragma of services.unit.result.pragmas) entryDiagnostic(pragma);
  for (const d of services.unit.result.diagnostics) {
    if (d.fileId !== fileId) continue;
    add("PP_DIRECTIVE", d.severity === "error" ? "error" : "warning", { start: d.start, end: Math.max(d.start + 1, d.end) }, d.message);
  }

  function parseDiagnostic(e: ParseError) {
    const range = rangeOf(e.token);
    if (!range) return;
    if (e.code !== "csharpNew") {
      add("HLSL_PARSE", "warning", range, e.message);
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
        const similar = editable(issue.token) ? similarNames(issue.name, typeNamesOf(services)) : [];
        add("HLSL_UNKNOWN_TYPE", "error", range, message("hlsl.unknownType", { name: issue.name }), similar.length ? { fixes: similar.map((name) => ({ title: message("fix.write", { text: name }), edits: [edit(range, name)] })) } : {});
        return;
      }
      case "constructorArity": {
        const range = rangeOf(issue.first, issue.last);
        if (!range) return;
        const missing = issue.expected - issue.given;
        const close = tokens[issue.last];
        const fixes = missing > 0 && close?.text === ")" && editable(issue.last)
          ? { fixes: [{ title: message(missing === 1 ? "fix.fillComponent" : "fix.fillComponents"), edits: [edit({ start: close.start, end: close.start }, ", 0".repeat(missing))] }] }
          : {};
        add("HLSL_CONSTRUCTOR_ARITY", "error", range, message("hlsl.constructorArity", { type: typeToString(issue.type), expected: issue.expected, given: issue.given }), fixes);
        return;
      }
      case "noOverload": {
        const range = rangeOf(issue.token);
        if (!range) return;
        const args = issue.args.map((t) => (t.k === "unknown" ? "?" : typeToString(t))).join(", ");
        const related = issue.candidates.flatMap((id) => {
          const s = bound.symbols.get(id);
          const name = s && services.nameLocation(s.declToken);
          const at = name && services.unit.result.files.get(name.fileId);
          if (!s || !name || !at) return [];
          return [{ fileId: name.fileId, ...diagnosticSpan(at, name), message: message("hlsl.candidate", { signature: `${typeToString(s.type)} ${s.name}(${s.params?.labels.join(", ") ?? ""})` }) }];
        });
        add("HLSL_NO_OVERLOAD", "error", range, message("hlsl.noOverload", { name: issue.name, args }), related.length ? { related } : {});
        return;
      }
      case "swizzle": {
        const range = rangeOf(issue.token);
        if (range) add("HLSL_SWIZZLE_RANGE", "error", range, message("hlsl.swizzle", { name: issue.name, type: typeToString(issue.object) }));
        return;
      }
      case "truncation": {
        const range = rangeOf(issue.first, issue.last);
        if (!range) return;
        const swizzle = `.${"xyzw".slice(0, issue.to.k === "vector" ? issue.to.n : 1)}`;
        const edits = issue.parenthesize
          ? [edit({ start: range.start, end: range.start }, "("), edit({ start: range.end, end: range.end }, `)${swizzle}`)]
          : [edit({ start: range.end, end: range.end }, swizzle)];
        add("HLSL_IMPLICIT_TRUNCATION", "warning", range, message("hlsl.truncation", { from: typeToString(issue.from), to: typeToString(issue.to) }),
          editable(issue.first, issue.last) ? { fixes: [{ title: message("fix.write", { text: swizzle }), edits }] } : {});
        return;
      }
    }
  }

  // `#pragma vertex Vert` where nothing declares Vert. A header on its own does
  // not say which program its pragmas are for.
  function entryDiagnostic({ fileId: at, line, text, honored, otherPlatform }: PragmaRecord) {
    if (!file || at !== fileId || !honored || otherPlatform || !(services.unit.pass || isWholeFileProgram(fileId))) return;
    const [stage, name] = text.trim().split(/\s+/, 2);
    if (!ENTRY_PRAGMAS.has(stage) || !/^[A-Za-z_]\w*$/.test(name ?? "") || bound.globals.get(name)?.some(({ kind }) => kind === "function")) return;
    // An include that was not found, a skipped branch or a macro's body can have it.
    if (services.unit.result.includes.some(({ targetFileId }) => targetFileId === null) || mentions(name)) return;
    const col = new RegExp(String.raw`^(\s*#\s*pragma\s+${stage}\s+)${name}\b`).exec(file.lineText(line))?.[1].length;
    if (col === undefined) return;
    const start = file.offsetOf({ line, col: col + 1 });
    const range = { start, end: start + name.length };
    const functions = [...new Set([...bound.globals.values()].flat().filter(({ kind, location }) => kind === "function" && location.fileId === fileId).map((s) => s.name))];
    const similar = similarNames(name, functions);
    add("HLSL_ENTRY_NOT_FOUND", "error", range, message("hlsl.entryNotFound", { stage, name }),
      similar.length ? { fixes: similar.map((other) => ({ title: message("fix.write", { text: other }), edits: [edit(range, other)] })) } : {});
  }

  /** Whether the unit's files write the name anywhere but in the pragmas that name an entry function. */
  function mentions(name: string): boolean {
    const { pass, result } = services.unit;
    return [...result.files.values()].some((source) => {
      if (!source.text.includes(name)) return false;
      const owned = unitLineFilter(pass, pass && isShaderFile(source.fileId) ? shaderLineOwners(parseShaderLab(source), pass) : null);
      return sourceTokens(source).some((token, i, all) => token.kind === "identifier" && token.text === name
        && !(ENTRY_PRAGMAS.has(all[i - 1]?.text) && all[i - 2]?.text === "pragma") && owned(source.lineOf(token.start)));
    });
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
    if (missingScaleOffset(t.text, range)) return;
    add("HLSL_UNRESOLVED", "warning", range, message("hlsl.unresolved", { name: t.text }));
  }

  // `_Map_ST`, which `TRANSFORM_TEX(uv, _Map)` writes, for the texture property `_Map`.
  function missingScaleOffset(name: string, range: Range): boolean {
    const texture = name.endsWith("_ST") ? name.slice(0, -"_ST".length) : "";
    const shader = texture ? unitShader(services) : null;
    const property = shader && parseShaderLab(shader).properties.find((candidate) => candidate.name === texture);
    if (property?.default?.kind !== "texture" || services.unit.result.includes.some(({ targetFileId }) => targetFileId === null)) return false;
    const buffer = services.unit.ast.decls.find((decl) => decl.kind === "CBufferDecl" && decl.name === "UnityPerMaterial");
    const end = buffer && rangeOf(buffer.last);
    const fixes: DiagnosticFix[] = [];
    if (file && end) {
      const line = file.lineOf(end.start);
      const indent = file.lineText(line).match(/^\s*/)![0];
      const at = { line, col: 1, endLine: line, endCol: 1 };
      fixes.push({ title: message("fix.declareScaleOffset", { name }), edits: [{ ...at, text: `${indent}    float4 ${name};\n` }] });
    }
    add("SL_MISSING_ST", "error", range, message("sl.missingScaleOffset", { name, texture }), fixes.length ? { fixes } : {});
    return true;
  }
}

export function diagnosticSpan(file: SourceFile, range: Range): { line: number; col: number; endLine: number; endCol: number } {
  const a = file.positionOf(range.start);
  const b = file.positionOf(range.end);
  return { line: a.line, col: a.col, endLine: b.line, endCol: b.col };
}

const BUILTIN_TYPES = ["bool", "int", "uint", "half", "float", "double"].flatMap((s) => [s, `${s}2`, `${s}3`, `${s}4`, `${s}2x2`, `${s}3x3`, `${s}4x4`])
  .concat(["void", "Texture2D", "Texture2DArray", "Texture3D", "TextureCube", "SamplerState", "StructuredBuffer", "RWTexture2D", "RWStructuredBuffer"]);

// Type names a misspelled one may have meant: common builtin ones and the unit's structs and typedefs.
function typeNamesOf(services: UnitServices): string[] {
  const user = [...services.unit.bound.symbols.values()].filter((s) => s.kind === "struct" || s.kind === "typedef").map((s) => s.name);
  return [...new Set([...BUILTIN_TYPES, ...user])];
}

// Up to three names within two edits of `name`, nearest first; a different case alone counts as half an edit.
function similarNames(name: string, names: readonly string[]): string[] {
  const lower = name.toLowerCase();
  return names
    .filter((n) => n !== name)
    .map((n) => ({ n, d: n.toLowerCase() === lower ? 0.5 : distance(lower, n.toLowerCase()) }))
    .filter((x) => x.d <= 2)
    .sort((a, b) => a.d - b.d || a.n.localeCompare(b.n))
    .slice(0, 3)
    .map((x) => x.n);
}

function distance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) row.push(Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    prev = row;
  }
  return prev[b.length];
}
