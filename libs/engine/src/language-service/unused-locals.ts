// Local variables nothing reads or writes. Only what is certain in every
// variant is reported: another pass, a skipped branch, an argument a macro
// drops and the other `#define`s of a macro the function uses can all name
// the variable without the unit at hand having a use of it.

import { defineNameOffsets, type UnitServices } from "../services/services";
import type { SourceFile } from "../text/source-file";
import { message } from "../text/message";
import { diagnosticSpan, type Diagnostic } from "./diagnostics";
import { directLocation, functionDeclarations, sourceTokens } from "./source-structure";

type Range = { start: number; end: number };

export function addUnusedLocals(units: readonly UnitServices[], fileId: string, out: Diagnostic[]): void {
  const unused = new Map<number, Range & { name: string }>();
  const used = new Set<number>();
  for (const services of units) {
    const { bound, result, ast } = services.unit;
    const file = result.files.get(fileId);
    if (!file) continue;
    const found = [...bound.symbols.values()].flatMap(({ id, kind, name, container, declToken }) => {
      const at = kind === "variable" && container !== null ? directLocation(services, declToken) : null;
      if (at?.fileId !== fileId) return [];
      if (!services.isUsed(id)) return [{ ...at, name }];
      used.add(at.start);
      return [];
    });
    if (!found.length) continue;
    const macros = result.macroUses.filter(({ inDirective }) => !inDirective).map(({ name, location, expansion }) => ({ name, ...(expansion ?? location) }));
    const bodies = functionDeclarations(services).flatMap(({ body }): Range[] => {
      const first = body && directLocation(services, body.first);
      const last = body && directLocation(services, body.last);
      return first?.fileId === fileId && last?.fileId === fileId ? [{ start: first.start, end: last.end }] : [];
    });
    const errors = ast.errors.flatMap(({ token }) => directLocation(services, token) ?? []);
    const compiled = new Set(result.tokens.flatMap((token) => (token.fileId === fileId ? [token.start] : [])));
    for (const local of found) {
      const body = bodies.find(({ start, end }) => start <= local.start && local.start < end);
      const inside = (at: { fileId: string; start: number }) => !!body && at.fileId === fileId && body.start <= at.start && at.start < body.end;
      // What the parser skipped after an error can hold the use.
      const certain = body && !errors.some(inside)
        && !sourceTokens(file).some((token) => token.text === local.name && inside({ fileId, start: token.start }) && !compiled.has(token.start))
        && !bodyMentions([...result.files.values()], new Set(macros.filter(inside).map(({ name }) => name)), local.name);
      if (certain) unused.set(local.start, local);
      else used.add(local.start);
    }
  }
  const file = units.find(({ unit }) => unit.result.files.has(fileId))?.unit.result.files.get(fileId);
  for (const [start, { end, name }] of file ? unused : []) {
    if (!used.has(start)) out.push({ code: "HLSL_UNUSED_LOCAL", severity: "warning", message: message("hlsl.unusedLocal", { name }), ...diagnosticSpan(file!, { start, end }) });
  }
}

/** Whether any `#define` of these macros, in a branch taken or not, names `name` in its body. */
function bodyMentions(files: readonly SourceFile[], macros: ReadonlySet<string>, name: string): boolean {
  const named = new RegExp(String.raw`\b${name}\b`);
  return files.some((file) => file.text.includes(name) && [...macros].some((macro) => defineNameOffsets(file, macro)
    .some((start) => named.test(/^(?:\\\r?\n|.)*/.exec(file.text.slice(start + macro.length))![0]))));
}
