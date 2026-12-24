// Lazy client over the Index v6 files (manifest, units, xref chunks).
// Answers definition / references / hover for package files, and serves the
// unit rows their default-profile file view is built from (file-view.ts),
// without any runtime analysis. Pure TS: the
// caller supplies `fetchJson` (fetch() in the browser, fs in Node).

import { declaringFileOf, rowInProfile, unitKey, xrefChunkOf, xrefChunkPath } from "./chunk";
import type { IndexSymbolRow } from "../index/unit-index";
import type { KeywordCatalogRow } from "../profile/keyword-selection";
import { symbolKindFromId } from "../services/semantic-tokens";
import { ROLE_CODE, type IndexUnitRows, type InactiveSpanRow } from "../services/file-view";
import { symbolTitle, type TitleSpan } from "../services/symbol-title";

export type Position1 = { line: number; col: number }; // 1-based
export type IndexLocation = { fileId: string; line: number; col: number; length: number };

// [id, kind, name, line, col, length, type, parameters (a function's, or
// `(...)` for a function-like macro), container, name position]. The line and
// column are where the declaration sits in this file; the name position,
// [line, col, length, fileId if another file], is where a macro wrote the
// name instead (services `nameLocation`), else null. Rows found in only some
// profiles end with a mask (`encodeProfileMask`).
type SymbolRow = [...IndexSymbolRow, mask?: string];
type OccurrenceRow = [number, number, number, number, number, string?];
type XrefEntry = [number, number, number, number, string?];
type UnitFile = IndexUnitRows & {
  fileId: string;
  context: Record<string, unknown>;
  symbols: SymbolRow[];
  occurrences: OccurrenceRow[];
  macroOccurrences: OccurrenceRow[];
  inactive: Array<[number, number]>;
  inactiveSpans?: InactiveSpanRow[]; // dropped macro arguments, default profile
  structure?: Array<[string, string, string, number, number, number, string | null]>; // .shader: SubShader/Pass entries (last: a pass's LightMode)
};
type Manifest = {
  files: Array<{ fileId: string; key: string; lineCount: number; language?: string }>;
  // bit 0 = no keywords, bit k = keyword k alone
  profiles?: Array<{ bit: number; id: string; keywords: string[] }>;
  xrefChunks: number;
  // static include graph: [fromFileIndex, line, targetFileId, literal, col, withPragmas (0|1)]
  includeGraph?: Array<[number, number, string, string, number, number]>;
};

const ROLE_NAME_OF_CODE = new Map(Object.entries(ROLE_CODE).map(([name, code]) => [code as number, name]));

/** Profile bits of the selected keywords ([] = bit 0, no keywords); see `rowInProfile`. */
export type ProfileSelection = readonly number[];
/** A profile selection, or "all": the rows of every profile (code inactive in one profile, active in another). */
export type RowSelection = ProfileSelection | "all";

const inSelection = (mask: string | undefined, selection: RowSelection) => selection === "all" || rowInProfile(mask, selection);

/** Where a symbol's name is written, as definition and hover answer: the row's name position, else the row's own. */
function nameOf({ row, fileId }: { row: SymbolRow; fileId: string }): IndexLocation {
  const name = row[9];
  return name ? { fileId: name[3] ?? fileId, line: name[0], col: name[1], length: name[2] } : { fileId, line: row[3], col: row[4], length: row[5] };
}

export { rowInProfile };

// Index files are cached per client; a load that failed is not kept, so the
// next call (e.g. a retry in the viewer) fetches it again.
export class IndexClient {
  private readonly fetchJson: (relPath: string) => Promise<unknown>;
  private readonly files = new Map<string, Promise<unknown>>();
  private readonly units = new Map<string, Promise<UnitFile | null>>();
  private readonly views = new Map<string, Promise<UnitFile | null>>();

  constructor(fetchJson: (relPath: string) => Promise<unknown>) {
    this.fetchJson = fetchJson;
  }

  private file<T>(relPath: string): Promise<T> {
    let loading = this.files.get(relPath);
    if (!loading) {
      loading = this.fetchJson(relPath);
      this.files.set(relPath, loading);
      loading.catch(() => {
        if (this.files.get(relPath) === loading) this.files.delete(relPath);
      });
    }
    return loading as Promise<T>;
  }

  // Declared keywords: [name, directives, shaderCount, exclusive keywords].
  keywordRows(): Promise<KeywordCatalogRow[]> {
    return this.file<{ keywords?: KeywordCatalogRow[] }>("keywords.json").then((j) => j.keywords ?? []);
  }

  // Symbol search rows: [name, kind, fileIndex (manifest order), line, col, detail].
  searchRows(): Promise<Array<[string, string, number, number, number, string]>> {
    return this.file<{ rows?: Array<[string, string, number, number, number, string]> }>("search.json").then((j) => j.rows ?? []);
  }

  manifest(): Promise<Manifest> {
    return this.file<Manifest>("manifest.json");
  }

  /** Profile bits of the keywords that have a profile in the index. */
  async profileSelection(keywords: readonly string[]): Promise<ProfileSelection> {
    if (keywords.length === 0) return [];
    const bitOf = new Map((await this.manifest()).profiles?.map((p) => [p.id, p.bit]) ?? []);
    return [...new Set(keywords.flatMap((k) => (bitOf.has(k) ? [bitOf.get(k)!] : [])))].sort((a, b) => a - b);
  }

  private rawUnit(fileId: string): Promise<UnitFile | null> {
    if (!this.units.has(fileId)) {
      this.units.set(fileId, this.file<UnitFile>(`units/${unitKey(fileId)}.json`).catch(() => {
        this.units.delete(fileId);
        this.views.forEach((_, key) => key.startsWith(`${fileId}|`) && this.views.delete(key));
        return null;
      }));
    }
    return this.units.get(fileId)!;
  }

  /** The file's unit with only the rows of a profile selection (default: no keywords; "all": every row). */
  unit(fileId: string, selection: RowSelection = []): Promise<UnitFile | null> {
    if (selection === "all") return this.rawUnit(fileId);
    const key = `${fileId}|${selection.join(",")}`;
    if (!this.views.has(key)) {
      this.views.set(key, this.rawUnit(fileId).then((unit) => unit && {
        ...unit,
        symbols: unit.symbols.filter((r) => rowInProfile(r[10], selection)),
        occurrences: unit.occurrences.filter((r) => rowInProfile(r[5], selection)),
        macroOccurrences: unit.macroOccurrences.filter((r) => rowInProfile(r[5], selection)),
        unknownMacros: unit.unknownMacros?.filter((r) => rowInProfile(r[3], selection)),
      }));
    }
    return this.views.get(key)!;
  }

  private chunk(n: number) {
    return this.file<Record<string, XrefEntry[]>>(xrefChunkPath(n));
  }

  // Occurrence covering a 1-based position (identifiers and macro names).
  private async occurrenceAt(fileId: string, pos: Position1, selection: RowSelection): Promise<{ id: string; role: number } | null> {
    const unit = await this.unit(fileId, selection);
    if (!unit) return null;
    const hit = (rows: OccurrenceRow[]) => rows.find(([line, col, len]) => line === pos.line && pos.col >= col && pos.col < col + len);
    const row = hit(unit.occurrences) ?? hit(unit.macroOccurrences);
    return row ? { id: unit.refs[row[3]], role: row[4] } : null;
  }

  async symbolIdAt(fileId: string, pos: Position1, selection: RowSelection = []): Promise<string | null> {
    return (await this.occurrenceAt(fileId, pos, selection))?.id ?? null;
  }

  async symbol(symbolId: string, selection: RowSelection = []): Promise<{ row: SymbolRow; fileId: string } | null> {
    const fileId = declaringFileOf(symbolId);
    const unit = await this.unit(fileId, selection);
    const row = unit?.symbols.find((s) => s[0] === symbolId);
    return row ? { row, fileId } : null;
  }

  async definition(fileId: string, pos: Position1, selection: RowSelection = []): Promise<IndexLocation[]> {
    const id = await this.symbolIdAt(fileId, pos, selection);
    if (!id) {
      const target = await this.includeTargetAt(fileId, pos);
      return target ? [{ fileId: target, line: 1, col: 1, length: 1 }] : [];
    }
    const s = await this.symbol(id, selection);
    return s ? [nameOf(s)] : [];
  }

  /** Target file of the `#include` literal (quotes included) at a 1-based position. */
  async includeTargetAt(fileId: string, pos: Position1): Promise<string | null> {
    const manifest = await this.manifest();
    const fileIndex = manifest.files.findIndex((f) => f.fileId === fileId);
    if (fileIndex < 0) return null;
    const edge = (manifest.includeGraph ?? []).find(([from, line, , literal, col]) =>
      from === fileIndex && line === pos.line && pos.col >= col - 1 && pos.col <= col + literal.length);
    return edge ? edge[2] : null;
  }

  async references(fileId: string, pos: Position1, selection: RowSelection = []): Promise<Array<IndexLocation & { role: string }>> {
    const id = await this.symbolIdAt(fileId, pos, selection);
    if (!id) return [];
    const [manifest, chunk] = await Promise.all([this.manifest(), this.chunk(xrefChunkOf(id))]);
    const name = id.replace(/^.*[#/:]([A-Za-z_][A-Za-z0-9_]*)(?:\(.*\))?(?:@\d+)?(?:~\d+)?$/, "$1");
    return (chunk[id] ?? []).filter((e) => inSelection(e[4], selection)).map(([fileIndex, line, col, role]) => ({
      fileId: manifest.files[fileIndex].fileId,
      line,
      col,
      length: name.length,
      role: ROLE_NAME_OF_CODE.get(role) ?? "read",
    }));
  }

  /** `off`: a macro name the profile does not define (role `off`). `unexpanded`: a name in a macro body the unit never expands (role `unexpanded`). */
  async hover(fileId: string, pos: Position1, selection: RowSelection = []): Promise<{ name: string; global?: boolean; title: string; titleTypes: TitleSpan[]; kind: string; location: IndexLocation; off?: boolean; unexpanded?: boolean } | null> {
    const hit = await this.occurrenceAt(fileId, pos, selection);
    if (!hit) return null;
    const s = await this.symbol(hit.id, selection);
    let kind = symbolKindFromId(hit.id) ?? "symbol";
    if (!s) return null;
    const [, , name, , , , type, sig, container] = s.row;
    const title = symbolTitle(kind, name, type, sig);
    if (kind === "keyword") kind = "macro"; // a shader keyword is a macro when enabled
    return {
      name, ...(container === null ? { global: true } : {}), title: title.text, titleTypes: title.types, kind, location: nameOf(s),
      ...(hit.role === ROLE_CODE.off ? { off: true } : {}),
      ...(hit.role === ROLE_CODE.unexpanded ? { unexpanded: true } : {}),
    };
  }
}
