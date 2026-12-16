// Outline entries for the ShaderLab structure of a .shader file: one per
// SubShader and per Pass / UsePass, pointing at the keyword. Shared by the
// Index v6 generator (package files) and the analysis worker (workspace files)
// so both list the same entries. `passListLabel` is how every list of a
// shader's passes shows one (Graph, the analyzer's pass selector).

import type { SourceFile } from "../text/source-file";
import { parseShaderLab, type ShaderDocument } from "./shaderlab-parser";

export type StructureOutlineRow = {
  symbolId: string;
  kind: "subshader" | "pass";
  name: string; // a pass: its Name, else `Pass N`, or `UsePass "..."`; `#n` for the n-th of one name in a SubShader
  lightMode: string | null; // a pass's LightMode tag
  line: number; // 1-based
  col: number; // 1-based
  length: number;
  end: { line: number; col: number }; // just after the block's `}` (a UsePass: its name), for an outline that nests
};

export function shaderStructureOutline(file: SourceFile, structure: ShaderDocument = parseShaderLab(file)): StructureOutlineRow[] {
  const rows: StructureOutlineRow[] = [];
  // A node starts at its keyword.
  const colOf = (start: number) => file.positionOf(start).col;
  const endOf = (end: number) => file.positionOf(end);
  for (const sub of structure.subShaders) {
    rows.push({ symbolId: `${file.fileId}#subshader:${sub.index}`, kind: "subshader", name: `SubShader ${sub.index}`, lightMode: null, line: sub.line, col: colOf(sub.start), length: 9, end: endOf(sub.end) });
    const seen = new Map<string, number>();
    for (const pass of sub.passes) {
      const keyword = pass.usePass !== null ? "UsePass" : "Pass";
      const base = pass.usePass !== null ? `UsePass "${pass.usePass}"` : (pass.name ?? `Pass ${pass.index}`);
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      const name = n > 1 ? `${base} #${n}` : base;
      rows.push({ symbolId: `${file.fileId}#pass:${sub.index}.${pass.index}`, kind: "pass", name, lightMode: pass.lightMode, line: pass.line, col: colOf(pass.start), length: keyword.length, end: endOf(pass.end) });
    }
  }
  return rows;
}

/**
 * A pass in a flat list of the shader's passes: its outline name, then its
 * LightMode tag when that says something the name does not
 * (`ForwardLit (UniversalForward)`), after its SubShader when the shader has
 * more than one (`SubShader 1 · ForwardLit`).
 */
export function passListLabel(pass: { name: string; lightMode: string | null; subShader: number }, subShaderCount: number): string {
  const titled = pass.lightMode && pass.lightMode !== pass.name ? `${pass.name} (${pass.lightMode})` : pass.name;
  return subShaderCount > 1 ? `SubShader ${pass.subShader} · ${titled}` : titled;
}
