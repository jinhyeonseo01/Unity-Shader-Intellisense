// Outline rows of a file: the top-level declarations of its units and, for a
// .shader, its SubShader / Pass structure.

import type { UnitServices } from "../services/services";
import type { Location } from "../preprocess/preprocessor";
import type { SourceFile } from "../text/source-file";
import { parseShaderLab } from "../shaderlab/shaderlab-parser";
import { shaderStructureOutline } from "../shaderlab/shaderlab-outline";

/** `end`: where a block row (SubShader, Pass) ends; the rows between its start and its end are inside it. */
export type OutlineRow = { symbolId: string; kind: string; name: string; line: number; col: number; length: number; end?: { line: number; col: number } };

/**
 * Adds the top-level declarations of `fileId` in one unit (container-less
 * symbols and the file's own macros), keyed by position so that same-named
 * functions of different passes stay separate.
 */
export function addTopLevelSymbols(services: UnitServices, fileId: string, out: Map<string, OutlineRow>): void {
  const file = services.unit.result.files.get(fileId);
  if (!file) return;
  const add = (symbolId: string, kind: string, name: string, loc: Location) => {
    const p = file.positionOf(loc.start);
    const key = `${p.line}:${p.col}`;
    if (!out.has(key)) out.set(key, { symbolId, kind, name, line: p.line, col: p.col, length: loc.end - loc.start });
  };
  for (const s of services.unit.bound.symbols.values()) {
    if (s.container === null && s.location.fileId === fileId) add(s.id, s.kind, s.name, s.location);
  }
  for (const m of services.unit.macros.symbols.values()) {
    if (!m.predefined && m.location.fileId === fileId) add(m.id, "macro", m.name, m.location);
  }
}

/** Adds the SubShader / Pass rows of a .shader. */
export function addShaderStructure(file: SourceFile, out: Map<string, OutlineRow>): void {
  for (const row of shaderStructureOutline(file, parseShaderLab(file))) out.set(`${row.line}:${row.kind}`, row);
}

export const sortedRows = (out: Map<string, OutlineRow>): OutlineRow[] => [...out.values()].sort((a, b) => a.line - b.line || a.col - b.col);
