// Static declaration sites of macro names: the `#define`
// lines and the keywords of `#pragma multi_compile*/shader_feature*/
// dynamic_branch*` lines of the package sources, whether or not a line is
// active in any profile. A conditional-directive use of a name the analysis
// has no definition for (a keyword or macro that is off in the current
// profile) resolves to these sites, so it shows as a known macro that is off
// instead of an unknown name. Names never used in a conditional directive of
// the sources are left out (they never need it, and the table stays small).
//
// The index generator builds the table once from the package sources and
// stores it (`macro-declarations.json`); every analysis (generator, worker,
// check:file-view) uses that same table, so index rows and runtime views
// resolve alike.

import type { SourceFile } from "../text/source-file";
import { codeLines } from "../text/code-lines";
import { finishCooperatively, finishSteps } from "../unit/analysis-steps";
import { parseKeywordGroups } from "./build-profile";

export type MacroDeclaration = {
  name: string;
  kind: "define" | "keyword";
  fileId: string;
  line: number; // 1-based position of the name; a shortcut pragma's keyword
  col: number; //   (`multi_compile_instancing`): its directive word
  start: number; // offsets of that word in the file
  end: number;
  directive: string | null; // keyword: the pragma directive, e.g. "shader_feature_local"
  functionLike: boolean;
};

/** Declarations by name, in source order (files in the order scanned). */
export type MacroDeclarationTable = ReadonlyMap<string, readonly MacroDeclaration[]>;

export type KeywordSite = { name: string; col: number; length: number; directive: string; explicit: boolean };

const PRAGMA_RE = /^\s*#\s*pragma\s+(.*)$/;
const DEFINE_RE = /^(\s*#\s*define\s+)([A-Za-z_][A-Za-z0-9_]*)(\()?/;
const CONDITION_RE = /^\s*#\s*(?:if|ifdef|ifndef|elif)\b/;
const WORD_RE = /[A-Za-z_][A-Za-z0-9_]*/g;

/**
 * Keywords a pragma line declares, each at the column of its word. The
 * keywords of a shortcut directive (`multi_compile_fog`, ...) are not written
 * on the line: they sit at the directive word (`explicit: false`).
 */
export function keywordSitesOfPragmaLine(fileId: string, line: number, lineText: string): KeywordSite[] {
  return pragmaSites(fileId, line, codeLines(lineText)[0] ?? "");
}

function pragmaSites(fileId: string, line: number, code: string): KeywordSite[] {
  const m = PRAGMA_RE.exec(code);
  if (!m) return [];
  const afterPragma = code.length - m[1].length;
  const words = [...code.slice(afterPragma).matchAll(WORD_RE)].map((w) => ({ text: w[0], col: afterPragma + (w.index ?? 0) + 1 }));
  const sites: KeywordSite[] = [];
  for (const group of parseKeywordGroups([{ fileId, line, text: m[1].trim(), honored: true }])) {
    const directiveWord = words[0];
    for (const option of group.options) {
      if (option === "_") continue;
      const word = words.slice(1).find((w) => w.text === option);
      if (word) sites.push({ name: option, col: word.col, length: option.length, directive: group.directive, explicit: true });
      else if (directiveWord) sites.push({ name: option, col: directiveWord.col, length: directiveWord.text.length, directive: group.directive, explicit: false });
    }
  }
  return sites;
}

/** Declaration sites of the names used in conditional directives of `files`. */
export function scanMacroDeclarations(files: readonly SourceFile[]): MacroDeclaration[] {
  return finishSteps(macroSteps(files));
}

export function scanMacroDeclarationsCooperatively(files: readonly SourceFile[], yieldControl: () => Promise<void>, obsolete: () => boolean) {
  return finishCooperatively(macroSteps(files), yieldControl, obsolete);
}

// A condition and its declaration can live in different batches.
function* macroSteps(files: readonly SourceFile[]): Generator<void, MacroDeclaration[]> {
  const conditionNames = new Set<string>();
  const found: MacroDeclaration[] = [];
  for (const [index, file] of files.entries()) {
    if (index && index % 8 === 0) yield;
    codeLines(file.text).forEach((code, i) => {
      const line = i + 1;
      if (CONDITION_RE.test(code)) {
        for (const w of code.matchAll(WORD_RE)) conditionNames.add(w[0]);
        return;
      }
      const define = DEFINE_RE.exec(code);
      if (define) {
        const col = define[1].length + 1;
        const start = file.offsetOf({ line, col });
        found.push({ name: define[2], kind: "define", fileId: file.fileId, line, col, start, end: start + define[2].length, directive: null, functionLike: !!define[3] });
        return;
      }
      for (const site of pragmaSites(file.fileId, line, code)) {
        const start = file.offsetOf({ line, col: site.col });
        found.push({ name: site.name, kind: "keyword", fileId: file.fileId, line, col: site.col, start, end: start + site.length, directive: site.directive, functionLike: false });
      }
    });
  }
  return found.filter((d) => conditionNames.has(d.name));
}

export function macroDeclarationTable(declarations: readonly MacroDeclaration[]): MacroDeclarationTable {
  const table = new Map<string, MacroDeclaration[]>();
  for (const d of declarations) table.set(d.name, [...(table.get(d.name) ?? []), d]);
  return table;
}

// JSON form (`macro-declarations.json`): file ids once, then one row per
// declaration: [name, kind (0 define, 1 keyword), file, line, col, start, end, directive, functionLike (0/1)].
export type MacroDeclarationsJson = { files: string[]; rows: Array<[string, 0 | 1, number, number, number, number, number, string | null, 0 | 1]> };

export function encodeMacroDeclarations(declarations: readonly MacroDeclaration[]): MacroDeclarationsJson {
  const files: string[] = [];
  const fileIndex = new Map<string, number>();
  const rows: MacroDeclarationsJson["rows"] = declarations.map((d) => {
    if (!fileIndex.has(d.fileId)) {
      fileIndex.set(d.fileId, files.length);
      files.push(d.fileId);
    }
    return [d.name, d.kind === "define" ? 0 : 1, fileIndex.get(d.fileId)!, d.line, d.col, d.start, d.end, d.directive, d.functionLike ? 1 : 0];
  });
  return { files, rows };
}

export function decodeMacroDeclarations(json: MacroDeclarationsJson): MacroDeclarationTable {
  return macroDeclarationTable(json.rows.map(([name, kind, file, line, col, start, end, directive, functionLike]) => ({
    name, kind: kind === 0 ? "define" : "keyword", fileId: json.files[file], line, col, start, end, directive, functionLike: functionLike === 1,
  })));
}

/** Symbol id of a declaration site (the id the binder gives the same site). */
export function declarationSymbolId(d: Pick<MacroDeclaration, "name" | "kind" | "fileId" | "line">): string {
  return d.kind === "define" ? `${d.fileId}#macro:${d.name}` : `${d.fileId}#keyword:${d.name}@${d.line}`;
}
