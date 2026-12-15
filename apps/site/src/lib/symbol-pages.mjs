// Build-time data for the symbol entry pages,
// read from the Index v6 output only:
//   search.json  rows [name, kind, fileIndex, line, col, detail]
//   manifest.json files (fileIndex -> fileId)
//   xref/*.json  symbolId -> occurrences [fileIndex, line, col, role]
//
// One page per name, ignoring case (all definitions of the name, every package and file, on
// one page). Thin pages are skipped: only functions, structs and
// macros, no include guards, and only names that are used somewhere or have a
// reviewed description.

import { comparePackageOrder } from "./package-order.mjs";
import fs from "node:fs";
import path from "node:path";
import { hasIdeFileRoute, toIdeFileRoutePath, toIdeSymbolRoutePath } from "./ide-file-routes.mjs";
import { DEFAULT_GENERATED_ROOT, readIndexV6 } from "./index-v6.mjs";
import { rowInProfile } from "../analysis-core/index-client/chunk.ts";
import { expandMacrosOfFile } from "./macro-expansion.mjs";

// 1-3 sentence descriptions of core symbols, name -> text. Only
// text checked against the definition code goes in (docs/reviews/symbol-descriptions-*).
const DESCRIPTIONS_PATH = path.resolve("src/data/symbol-descriptions.json"); // builds run from the repo root
const readDescriptions = () => (fs.existsSync(DESCRIPTIONS_PATH) ? JSON.parse(fs.readFileSync(DESCRIPTIONS_PATH, "utf8")) : {});

const PAGE_KINDS = new Set(["function", "struct", "macro"]);
// Include guards: `FOO_INCLUDED`, `FOO_HLSL`, `__FOO_HLSL__`, `__ACES__`.
const INCLUDE_GUARD_RE = /(_INCLUDED|_HLSL|_H)_*$|^__[A-Z0-9_]+__$/;
// Built-in headers are the API of CG shaders (UI, TextMesh Pro, Built-in
// pipeline), whose users are not in the index: their names get a page without
// any indexed use, except library internals.
const INTERNAL_NAME_RE = /^_|Private|^DEFAULT_|INTERNAL/i;
const VENDOR_LIBRARY_RE = /\/GraniteShaderLib\w*\.cginc$/;
const isBuiltinApi = (definition) => definition.package === "Built-in"
  && !INTERNAL_NAME_RE.test(definition.name) && !VENDOR_LIBRARY_RE.test(definition.fileId);
const ROLE_DECL = 0;
const USED_IN_LIMIT = 12; // files listed on a symbol page (most uses first)
// Pages search engines index: a reviewed description, a doc comment in the
// source, or uses in at least this many files (a shared API rather than one
// file's helper). The other pages stay for links and the IDE, marked noindex
// and left out of the sitemap, so thousands of code-only pages do not read as
// thin content.
const INDEXED_MIN_USED_IN_FILES = 3;

// Name part of a symbol id: `<file>#function:Name(args)~2` -> `Name`.
const nameOfSymbolId = (id) => id.replace(/^.*[#/:]([A-Za-z_][A-Za-z0-9_]*)(?:\(.*\))?(?:@\d+)?(?:~\d+)?$/, "$1");

function readSymbolIndex(generatedRoot) {
  const index = readIndexV6(generatedRoot);
  if (!index) return null;
  const xrefDir = path.join(index.dir, "xref");
  const xrefChunks = fs.existsSync(xrefDir)
    ? fs.readdirSync(xrefDir).filter((f) => f.endsWith(".json")).sort().map((f) => index.readJson(`xref/${f}`))
    : [];
  return { root: index.root, packageVersion: index.packageVersion, manifest: index.manifest, search: index.readJson("search.json"), xrefChunks, sourcePath: index.sourcePath };
}

const CODE_LINE_LIMIT = 60;

/**
 * Source text of one definition: a
 * macro with its `\` continuation lines; a function or struct from its line to
 * the brace closing its body (a prototype: to its `;`). At most
 * CODE_LINE_LIMIT lines; a longer body ends with `// ...`.
 */
export function definitionCode(lines, line, kind) {
  const start = line - 1;
  if (start < 0 || start >= lines.length) return "";
  const out = [];
  if (kind === "macro") {
    for (let i = start; i < lines.length && out.length < CODE_LINE_LIMIT; i += 1) {
      out.push(lines[i]);
      if (!/\\\s*$/.test(lines[i])) break;
    }
  } else {
    let depth = 0;
    let opened = false;
    for (let i = start; i < lines.length; i += 1) {
      if (out.length === CODE_LINE_LIMIT) {
        out.push("// ...");
        break;
      }
      out.push(lines[i]);
      const code = lines[i].replace(/\/\/.*$/, "").replace(/"(?:[^"\\]|\\.)*"/g, "");
      for (const ch of code) {
        if (ch === "{") { depth += 1; opened = true; }
        else if (ch === "}") depth -= 1;
        else if (ch === ";" && !opened && depth === 0) return trimIndent(out);
      }
      if (opened && depth <= 0) break;
    }
  }
  return trimIndent(out);
}

/**
 * Doc comment of a definition: the `//` lines or the `/* *\/`
 * block directly above its line, as plain text (markers removed). Separator
 * rules (`////`, `// ----`) and blank comment lines are dropped. "" if none.
 */
export function definitionDocComment(lines, line) {
  let i = line - 2;
  const out = [];
  if (i >= 0 && /\*\/\s*$/.test(lines[i])) {
    for (; i >= 0; i -= 1) {
      out.unshift(lines[i]);
      if (/\/\*/.test(lines[i])) break;
    }
    if (i < 0) return "";
    const text = out.join("\n").replace(/^\s*\/\*+/, "").replace(/\*+\/\s*$/, "");
    return cleanCommentLines(text.split("\n").map((l) => l.replace(/^\s*\*+ ?/, "")));
  }
  for (; i >= 0 && /^\s*\/\//.test(lines[i]); i -= 1) out.unshift(lines[i].replace(/^\s*\/\/+ ?/, ""));
  return cleanCommentLines(out);
}

const STRUCT_FIELD_RE = /^\s*(?:(?:linear|nointerpolation|centroid|noperspective|sample|precise)\s+)*([A-Za-z_][\w]*(?:<[^>]*>)?)\s+([A-Za-z_]\w*)\s*(\[[^\]]*\])?\s*(?::\s*([A-Za-z_]\w*))?\s*;/;

/**
 * Field rows of a struct definition: `type name[n] : SEMANTIC;`
 * lines at the top level of its body. Macro lines (`UNITY_VERTEX_INPUT_INSTANCE_ID`)
 * and `#if` lines are skipped; their fields still show in the definition code.
 */
export function structFields(code) {
  const fields = [];
  let depth = 0;
  for (const raw of code.split("\n")) {
    const line = raw.replace(/\/\/.*$/, "");
    if (depth === 1 && !line.trim().startsWith("#")) {
      const m = STRUCT_FIELD_RE.exec(line);
      if (m && m[1] !== "return") fields.push({ type: m[1], name: m[2] + (m[3] ?? ""), semantic: m[4] ?? "" });
    }
    for (const ch of line) depth += ch === "{" ? 1 : ch === "}" ? -1 : 0;
  }
  return fields;
}

function cleanCommentLines(lines) {
  return lines
    .map((l) => l.trim())
    .filter((l) => l && !/^[-=*/#~_\s]+$/.test(l))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function trimIndent(lines) {
  const indent = Math.min(...lines.filter((l) => l.trim()).map((l) => /^[ \t]*/.exec(l)[0].length));
  return lines.map((l) => l.slice(Number.isFinite(indent) ? indent : 0).trimEnd()).join("\n");
}

const PACKAGE_LABELS = { URP: "URP", CORE: "Core", BUILTIN: "Built-in" };
const packageOfFileId = (fileId) => {
  const scope = /^<([^>]+)>/.exec(fileId)?.[1] ?? "";
  return PACKAGE_LABELS[scope] ?? scope;
};

let pagesCache = null; // { root, pages, expanded }

/**
 * `line`/`col` are 1-based. `packageVersion`: the package version (e.g. "17.6"), or the
 * editor version (e.g. "6000.6") when every definition is a built-in CGInclude.
 * `usedIn`: the files with the most uses (internal links to their file pages).
 * `indexable`: whether search engines index the page (INDEXED_MIN_USED_IN_FILES).
 * @returns {Array<{ name: string, routePath: string, description: string, kinds: string[], packages: string[], packageVersion: string,
 *   useCount: number, usedInFiles: number, indexable: boolean,
 *   usedIn: Array<{ fileId: string, fileRoutePath: string, count: number }>,
 *   definitions: Array<{ name: string, kind: string, fileId: string, package: string, line: number, col: number, detail: string, fileRoutePath: string, code: string, doc: string,
 *     fields: Array<{ type: string, name: string, semantic: string }>, expansion: string }> }>}
 *
 * `expansions: false` leaves `expansion` empty: which pages exist does not
 * depend on it, and the macro expansions take most of the time (one
 * preprocess per file defining page macros). Checks that only need the page
 * list pass it; the site build fills them in.
 */
export function buildSymbolPages(generatedRoot = DEFAULT_GENERATED_ROOT, { expansions = true } = {}) {
  if (pagesCache?.root !== generatedRoot) pagesCache = { root: generatedRoot, pages: collectSymbolPages(generatedRoot), expanded: false };
  if (expansions && !pagesCache.expanded) {
    addMacroExpansions(pagesCache.pages);
    pagesCache.expanded = true;
  }
  return pagesCache.pages;
}

function collectSymbolPages(generatedRoot) {
  const index = readSymbolIndex(generatedRoot);
  if (!index) return []; // index not generated
  const packageVersion = /^(\d+\.\d+)/.exec(index.packageVersion)?.[1] ?? "";
  const editorVersion = /^(\d+\.\d+)/.exec(index.manifest.editorVersion ?? "")?.[1] ?? "";
  const files = index.manifest.files ?? [];

  // Uses per name (every non-declaration occurrence) and the files they are in.
  const useCount = new Map();
  const useFiles = new Map();
  for (const chunk of index.xrefChunks) {
    for (const [symbolId, occurrences] of Object.entries(chunk)) {
      const name = nameOfSymbolId(symbolId);
      for (const [fileIndex, , , role, mask] of occurrences) {
        if (role === ROLE_DECL || !rowInProfile(mask, [])) continue; // default profile (no keywords) only
        useCount.set(name, (useCount.get(name) ?? 0) + 1);
        if (!useFiles.has(name)) useFiles.set(name, new Map());
        const perFile = useFiles.get(name);
        perFile.set(fileIndex, (perFile.get(fileIndex) ?? 0) + 1);
      }
    }
  }

  const sourceLines = new Map(); // fileIndex -> source lines (v6 sources/)
  const sourceLinesOf = (fileIndex) => {
    if (!sourceLines.has(fileIndex)) {
      const key = files[fileIndex]?.key;
      const file = key ? index.sourcePath(key) : "";
      sourceLines.set(fileIndex, file && fs.existsSync(file) ? fs.readFileSync(file, "utf8").split(/\r?\n/) : []);
    }
    return sourceLines.get(fileIndex);
  };

  const byName = new Map();
  for (const [name, kind, fileIndex, line, col, detail] of index.search.rows ?? []) {
    if (!PAGE_KINDS.has(kind) || INCLUDE_GUARD_RE.test(name)) continue;
    const fileId = files[fileIndex]?.fileId;
    if (!fileId) continue;
    if (!byName.has(name)) byName.set(name, []);
    const code = definitionCode(sourceLinesOf(fileIndex), line, kind);
    byName.get(name).push({
      name, kind, fileId, package: packageOfFileId(fileId), line, col, detail, fileRoutePath: toIdeFileRoutePath(fileId),
      code,
      doc: definitionDocComment(sourceLinesOf(fileIndex), line),
      fields: kind === "struct" ? structFields(code) : [],
      expansion: "",
    });
  }

  // One page per name ignoring case: search ignores case, and two pages whose
  // paths differ only in case collide on case-insensitive file systems
  // (`perceptualRoughnessToMipmapLevel` in the built-ins, `PerceptualRoughness...`
  // in Core). The most used spelling names the page; it lists every definition.
  const byFoldedName = new Map();
  for (const name of byName.keys()) {
    const key = name.toLowerCase();
    byFoldedName.set(key, [...(byFoldedName.get(key) ?? []), name]);
  }

  const descriptions = readDescriptions();
  const pages = [];
  for (const spellings of byFoldedName.values()) {
    const uses = spellings.reduce((n, s) => n + (useCount.get(s) ?? 0), 0);
    // A reviewed description marks API that people call from their own shaders
    // (TransformViewToWorld), even when no packaged shader calls it.
    const described = spellings.some((s) => descriptions[s]);
    if (uses === 0 && !described && !spellings.some((s) => byName.get(s).some(isBuiltinApi))) continue;
    spellings.sort((a, b) => (useCount.get(b) ?? 0) - (useCount.get(a) ?? 0) || a.localeCompare(b));
    const name = spellings[0];
    const definitions = spellings.flatMap((s) => byName.get(s));
    definitions.sort((a, b) => comparePackageOrder(a.fileId, b.fileId) || a.fileId.localeCompare(b.fileId) || a.line - b.line || a.col - b.col);
    const perFile = new Map();
    for (const s of spellings) {
      for (const [fileIndex, count] of useFiles.get(s) ?? []) perFile.set(fileIndex, (perFile.get(fileIndex) ?? 0) + count);
    }
    const description = descriptions[name] ?? "";
    pages.push({
      name,
      routePath: toIdeSymbolRoutePath(name),
      description,
      kinds: [...new Set(definitions.map((d) => d.kind))],
      packages: [...new Set(definitions.map((d) => d.package))],
      packageVersion: definitions.every((d) => d.package === "Built-in") ? editorVersion : packageVersion,
      useCount: uses,
      usedInFiles: perFile.size,
      indexable: !!description || definitions.some((d) => d.doc) || perFile.size >= INDEXED_MIN_USED_IN_FILES,
      usedIn: [...perFile]
        .map(([fileIndex, count]) => ({ fileId: files[fileIndex]?.fileId, count }))
        .filter((u) => u.fileId && hasIdeFileRoute(u.fileId))
        .sort((a, b) => b.count - a.count || a.fileId.localeCompare(b.fileId))
        .slice(0, USED_IN_LIMIT)
        .map((u) => ({ ...u, fileRoutePath: toIdeFileRoutePath(u.fileId) })),
      definitions,
    });
  }
  return pages.sort((a, b) => a.name.localeCompare(b.name));
}

/** Fills `expansion` of the macro definitions: one preprocess per file that defines page macros. */
function addMacroExpansions(pages) {
  const macrosByFile = new Map(); // fileId -> macro definitions
  for (const page of pages) {
    for (const d of page.definitions) {
      if (d.kind === "macro") macrosByFile.set(d.fileId, [...(macrosByFile.get(d.fileId) ?? []), d]);
    }
  }
  for (const [fileId, definitions] of macrosByFile) {
    const expansions = expandMacrosOfFile(fileId, [...new Set(definitions.map((d) => d.name))]);
    for (const d of definitions) {
      const expansion = expansions.get(d.name);
      if (d.line === expansion?.line) d.expansion = expansion.text;
    }
  }
}

/** Symbol pages of the symbols defined in each file: fileId -> [{ name, kind, routePath }]. */
let byFileCache = null;
export function symbolPagesByFile(generatedRoot = DEFAULT_GENERATED_ROOT) {
  if (byFileCache && byFileCache.root === generatedRoot) return byFileCache.byFile;
  const byFile = new Map();
  for (const page of buildSymbolPages(generatedRoot)) {
    for (const definition of page.definitions) {
      const list = byFile.get(definition.fileId) ?? [];
      if (!list.some((entry) => entry.name === page.name)) {
        list.push({ name: page.name, kind: definition.kind, routePath: page.routePath });
      }
      byFile.set(definition.fileId, list);
    }
  }
  byFileCache = { root: generatedRoot, byFile };
  return byFile;
}
