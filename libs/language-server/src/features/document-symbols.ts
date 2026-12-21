// The outline: a .shader's SubShaders and passes, and the file's top-level
// declarations in every unit it is analyzed in. A declaration sits in the
// SubShader or pass whose block holds it, so that the breadcrumbs read
// `SubShader 0 › ForwardLit › frag`.
import { SymbolKind, type DocumentSymbol, type Position } from "vscode-languageserver/node";
import type { DocumentContext } from "../project/project-analyses";
import { lspRange } from "./positions";

const KINDS: Record<string, SymbolKind> = {
  subshader: SymbolKind.Namespace,
  pass: SymbolKind.Class,
  function: SymbolKind.Function,
  struct: SymbolKind.Struct,
  typedef: SymbolKind.TypeParameter,
  cbuffer: SymbolKind.Module,
  variable: SymbolKind.Variable,
  macro: SymbolKind.Constant,
  keyword: SymbolKind.Constant,
};
export const symbolKind = (kind: string): SymbolKind => KINDS[kind] ?? SymbolKind.Variable;

const before = (a: Position, b: Position) => a.line < b.line || (a.line === b.line && a.character < b.character);

export async function documentSymbols(context: DocumentContext, current?: () => boolean): Promise<DocumentSymbol[]> {
  const rows = await context.service.documentSymbols(context.fileId, context.profile, current);
  const roots: DocumentSymbol[] = [];
  // The blocks that hold the row being placed, outermost first. Rows come in source order.
  const open: DocumentSymbol[] = [];
  for (const row of rows) {
    const name = lspRange({ line: row.line, col: row.col, length: Math.max(1, row.length) });
    while (open.length > 0 && !before(name.start, open[open.length - 1].range.end)) open.pop();
    const range = row.end ? { start: name.start, end: { line: row.end.line - 1, character: row.end.col - 1 } } : name;
    const symbol: DocumentSymbol = { name: row.name, kind: symbolKind(row.kind), range, selectionRange: name, children: [] };
    (open.length > 0 ? open[open.length - 1].children! : roots).push(symbol);
    if (row.end) open.push(symbol);
  }
  return roots;
}
