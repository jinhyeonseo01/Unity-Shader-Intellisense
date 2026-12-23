import type { BoundSymbol } from "../bind/binder";
import type { FunctionDecl } from "../hlsl/ast";
import { fileTokens, lex } from "../lexer/lexer";
import type { Token } from "../lexer/tokens";
import type { Location } from "../preprocess/preprocessor";
import { defineNameOffsets, type UnitServices } from "../services/services";
import { isShaderFile, parseShaderLab } from "../shaderlab/shaderlab-parser";
import type { SourceFile } from "../text/source-file";

/** The pragmas that name a function Unity compiles for a stage. */
export const ENTRY_PRAGMAS = new Set(["vertex", "fragment", "hull", "domain", "geometry", "kernel"]);

/** The tokens the file writes as HLSL, in every branch. */
export function sourceTokens(file: SourceFile): readonly Token[] {
  return isShaderFile(file.fileId) ? parseShaderLab(file).programBlocks.flatMap(({ start, end }) => fileTokens(file, start, end))
    : fileTokens(file);
}

export function functionDeclarations(services: UnitServices): FunctionDecl[] {
  return services.unit.ast.decls.flatMap((decl) =>
    decl.kind === "FunctionDecl" ? [decl] : decl.kind === "StructDecl" ? decl.methods : []);
}

export function directLocation(services: UnitServices, index: number): Location | null {
  const token = services.unit.result.tokens[index];
  return token && !token.expansion ? { fileId: token.fileId, start: token.start, end: token.end } : null;
}

/** Whether any `#define` of these macros, in a branch taken or not, names `name` in its body. */
export function bodyMentions(files: readonly SourceFile[], macros: ReadonlySet<string>, name: string): boolean {
  const named = new RegExp(String.raw`\b${name}\b`);
  return files.some((file) => file.text.includes(name) && [...macros].some((macro) => defineNameOffsets(file, macro)
    .some((start) => named.test(/^(?:\\\r?\n|.)*/.exec(file.text.slice(start + macro.length))![0]))));
}

export function functionKey(symbol: BoundSymbol): string {
  return JSON.stringify([symbol.container, symbol.name, symbol.params?.types.map((type) => type.key)]);
}

export function hlslFolds(file: SourceFile, units: readonly UnitServices[]): Array<{ startLine: number; endLine: number }> {
  const result: Array<{ startLine: number; endLine: number }> = [];
  const add = (startLine: number, endLine: number) => {
    if (endLine > startLine) result.push({ startLine, endLine });
  };
  const blocks = isShaderFile(file.fileId) ? parseShaderLab(file).programBlocks : [{ start: 0, end: file.text.length }];
  for (const { start, end } of blocks) {
    const tokens = lex(file, { start, end });
    const conditions: number[] = [];
    for (const [index, token] of tokens.entries()) {
      if (token.kind !== "hash") continue;
      const directive = tokens[index + 1];
      if (directive?.atLineStart) continue;
      const line = file.lineOf(token.start);
      if (/^(if|ifdef|ifndef)$/.test(directive?.text ?? "")) conditions.push(line);
      else if (conditions.length && /^(elif|else|endif)$/.test(directive?.text ?? "")) {
        add(conditions.pop()!, line - 1);
        if (directive.text !== "endif") conditions.push(line);
      }
    }
  }
  for (const unit of units) {
    for (const fn of functionDeclarations(unit)) {
      if (!fn.body || unit.unit.result.tokens[fn.body.last]?.text !== "}") continue;
      const start = directLocation(unit, fn.nameToken);
      const end = directLocation(unit, fn.body.last);
      if (start?.fileId === file.fileId && end?.fileId === file.fileId) add(file.lineOf(start.start), file.lineOf(end.start) - 1);
    }
  }
  return result;
}
