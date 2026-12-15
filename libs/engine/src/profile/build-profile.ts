// Keyword groups of a shader file.
//
// A `#pragma multi_compile*/shader_feature*/dynamic_branch*` line is one
// KeywordGroup. Exactly one option per group is enabled at a time ("_" = all
// off), so mutually exclusive keywords can never be enabled together.

import type { PragmaRecord } from "../preprocess/preprocessor";

export type KeywordGroupKind = "multi_compile" | "shader_feature" | "dynamic_branch";

export type KeywordGroup = {
  id: string; // `${fileId}:${line}`
  kind: KeywordGroupKind;
  directive: string; // e.g. "multi_compile_fragment", "shader_feature_local"
  local: boolean;
  stage: "all" | "vertex" | "fragment" | "hull" | "domain" | "geometry" | "raytracing";
  options: string[]; // "_" stands for "no keyword"
  fileId: string;
  line: number;
};

const SHORTCUTS: Record<string, string[]> = {
  multi_compile_fog: ["_", "FOG_LINEAR", "FOG_EXP", "FOG_EXP2"],
  multi_compile_instancing: ["_", "INSTANCING_ON"],
};

export function parseKeywordGroups(pragmas: PragmaRecord[]): KeywordGroup[] {
  const groups: KeywordGroup[] = [];
  for (const pragma of pragmas) {
    if (!pragma.honored) continue;
    const words = pragma.text.split(/\s+/).filter(Boolean);
    const directive = words[0] ?? "";
    const base = { id: `${pragma.fileId}:${pragma.line}`, directive, fileId: pragma.fileId, line: pragma.line };
    if (SHORTCUTS[directive]) {
      groups.push({ ...base, kind: "multi_compile", local: false, stage: "all", options: [...SHORTCUTS[directive]] });
      continue;
    }
    const m = /^(multi_compile|shader_feature|dynamic_branch)((?:_[a-z]+)*)$/.exec(directive);
    if (!m) continue;
    const suffixes = m[2].split("_").filter(Boolean);
    const stage = (suffixes.find((s) => ["vertex", "fragment", "hull", "domain", "geometry", "raytracing"].includes(s)) ?? "all") as KeywordGroup["stage"];
    let options = words.slice(1).map((w) => (/^_+$/.test(w) ? "_" : w)).filter((w) => w === "_" || /^[A-Za-z_][A-Za-z0-9_]*$/.test(w));
    const kind = m[1] as KeywordGroupKind;
    // `shader_feature X` (and dynamic_branch X) implicitly means `_ X`
    if (kind !== "multi_compile" && options.length === 1 && options[0] !== "_") options = ["_", options[0]];
    if (options.length === 0) continue;
    groups.push({ ...base, kind, local: suffixes.includes("local"), stage, options: [...new Set(options)] });
  }
  return groups;
}
