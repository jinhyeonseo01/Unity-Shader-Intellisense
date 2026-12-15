// Diagnostics of one file from its analyzed units: names the binder could not
// resolve, parse errors and preprocessor problems that fall in the file.

import type { UnitServices } from "../services/services";

export type DiagnosticRow = { severity: string; code: string; message: string; line: number; col: number; endLine: number; endCol: number };

/**
 * Adds the diagnostics of `fileId` in one unit to `out`. `seen` is shared
 * between the units of a file (every pass of a .shader), so a problem in code
 * several passes compile is reported once.
 */
export function addUnitDiagnostics(services: UnitServices, fileId: string, out: DiagnosticRow[], seen: Set<string>): void {
  const file = services.unit.result.files.get(fileId);
  if (!file) return;
  const tokens = services.unit.result.tokens;
  const add = (key: string, row: DiagnosticRow) => {
    if (seen.has(key)) return;
    seen.add(key);
    out.push(row);
  };
  for (const i of services.unit.bound.unresolved) {
    const t = tokens[i];
    if (t.fileId !== fileId) continue;
    const p = file.positionOf(t.start);
    add(`${t.start}`, { severity: "warning", code: "CORE_UNRESOLVED", message: `'${t.text}' is not declared in this unit.`, line: p.line, col: p.col, endLine: p.line, endCol: p.col + (t.end - t.start) });
  }
  for (const e of services.unit.ast.errors) {
    const t = tokens[e.token];
    if (!t || t.fileId !== fileId) continue;
    const p = file.positionOf(t.start);
    add(`${t.start}`, { severity: "warning", code: "CORE_PARSE", message: e.message, line: p.line, col: p.col, endLine: p.line, endCol: p.col + Math.max(1, t.end - t.start) });
  }
  for (const d of services.unit.result.diagnostics) {
    if (d.fileId !== fileId) continue;
    const a = file.positionOf(d.start);
    const b = file.positionOf(Math.max(d.start + 1, d.end));
    add(`${d.start}:${d.message}`, { severity: d.severity, code: "CORE_PREPROCESS", message: d.message, line: a.line, col: a.col, endLine: b.line, endCol: b.col });
  }
}
