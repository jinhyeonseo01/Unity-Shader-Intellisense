// Completion at a position of an analyzed unit: the members of the name
// before a `.`, else the unit's names, macros and intrinsics that start with
// the word before the cursor.

import type { UnitServices } from "../services/services";
import { typeToString } from "../types/type";
import { intrinsicNames } from "../types/builtins";
import { methodNames } from "../types/builtin-signatures";

export type CompletionItem = { label: string; kind: string; detail: string };

const set4 = (n: number, letters: string) => letters.slice(0, n);

export function completionsAt(services: UnitServices, fileId: string, line: number, col: number): CompletionItem[] {
  const file = services.unit.result.files.get(fileId);
  if (!file) return [];
  const before = file.lineText(line).slice(0, Math.max(0, col - 1));
  const cursor = file.offsetOf({ line, col });
  const symbols = [...services.unit.bound.symbols.values()];
  const out = new Map<string, CompletionItem>();
  const add = (label: string, kind: string, detail: string) => { if (!out.has(label)) out.set(label, { label, kind, detail }); };
  const member = /([A-Za-z_][A-Za-z0-9_]*)\s*\.\s*([A-Za-z_0-9]*)$/.exec(before);
  if (member) {
    // nearest declaration of the object name visible at the cursor
    const candidates = symbols.filter((s) => s.name === member[1] && s.kind !== "function" && s.kind !== "struct"
      && (s.location.fileId !== fileId || s.location.start < cursor));
    const decl = candidates.sort((a, b) => (a.location.fileId === fileId ? 1 : 0) - (b.location.fileId === fileId ? 1 : 0) || a.location.start - b.location.start).pop();
    let type = decl?.type;
    while (type && type.k === "array") type = type.elem;
    if (type?.k === "struct") {
      for (const s of symbols) {
        if (s.container === type.symbolId && (s.kind === "field" || s.kind === "function")) add(s.name, s.kind === "field" ? "field" : "method", `${typeToString(s.type)}${s.params ? `(${s.params.labels.join(", ")})` : ""}`);
      }
    } else if (type && (type.k === "vector" || type.k === "scalar")) {
      const n = type.k === "vector" ? type.n : 1;
      for (const set of ["xyzw", "rgba"]) for (let k = 0; k < n; k += 1) add(set[k], "field", type.base);
      add(set4(n, "xyzw"), "field", typeToString(type));
    } else if (type?.k === "object") {
      // Only the methods this type has (no `Sample` on an RW texture), with the first overload's parameters.
      for (const { name, first } of methodNames(type)) add(name, "method", `${first.head.split(" ")[0]}(${first.params.join(", ")})`);
    }
    return [...out.values()].filter((c) => c.label.toLowerCase().startsWith(member[2].toLowerCase())).slice(0, 200);
  }
  const prefix = /([A-Za-z_][A-Za-z0-9_]*)$/.exec(before)?.[1] ?? "";
  const lower = prefix.toLowerCase();
  for (const s of symbols) {
    if (!s.name.toLowerCase().startsWith(lower) || s.kind === "field") continue;
    const local = s.id.includes("@");
    if (local && (s.location.fileId !== fileId || s.location.start >= cursor)) continue;
    if (s.kind === "function" && s.container) continue;
    add(s.name, s.kind, s.kind === "function" ? `${typeToString(s.type)}(${s.params?.labels.join(", ") ?? ""})` : typeToString(s.type));
  }
  for (const m of services.unit.macros.symbols.values()) if (m.name.toLowerCase().startsWith(lower)) add(m.name, "macro", "#define");
  for (const n of intrinsicNames()) if (n.toLowerCase().startsWith(lower)) add(n, "function", "intrinsic");
  return [...out.values()].slice(0, 300);
}
