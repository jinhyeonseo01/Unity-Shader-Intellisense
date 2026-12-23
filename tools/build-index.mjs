#!/usr/bin/env node
// Index v6 generator. Reads Packages/ only — never a previous
// output — and writes a deterministic index:
//
//   <out>/manifest.json        packages, files, include graph, profiles
//   <out>/units/<key>.json     per file: declared symbols, occurrences, macro
//                              occurrences, inactive ranges, analysis context
//   <out>/xref/<nn>.json       symbolId -> [fileIndex, line, col, role][] (32 chunks)
//   <out>/search.json          { rows: [name, kind, fileIndex, line, col, detail] } (non-local symbols)
//   <out>/keywords.json        { keywords: [name, directives[], shaderCount, exclusive[]][] }
//                              (shaderCount: package shaders; analysis hosts not counted)
//                              keywords declared by `#pragma multi_compile*/shader_feature*/dynamic_branch*`
//                              in any pass. `exclusive`: keywords sharing a group with it (one at a time),
//                              unless some pass declares the two in separate groups
//
// Analysis context per file: .shader -> its own pass units; header -> its
// default host pass (host bridge); header without host -> standalone (a
// .cginc, e.g. the built-in CGIncludes <BUILTIN>, with the CGPROGRAM prologue).
// Profiles (d3d, fragment): bit 0 = no keywords; bit k = keyword k alone
// (manifest `profiles`, keywords in name order). Each pass unit is analyzed
// with no keywords and once per keyword it declares (single
// toggles); a unit that does not declare a keyword equals bit 0 there.
// Symbol and occurrence rows found in only some profiles carry a mask as
// their last element (`encodeProfileMask`, index-client/chunk.ts).
// Inactive ranges are those of bit 0 (a .shader: of all its passes), sorted.
//
//   node --import ./tools/_lib/ts-register.mjs tools/build-index.mjs [--out <dir>] [--parse-errors]
//
// Default output: apps/site/public/generated/v6/<URP version>-<digest>/, named by a
// digest of the output itself (`publishIndex`). A URL there always serves the
// same bytes, so the site can cache it as immutable (apps/site/public/_headers);
// `current.json` (revalidated) names the folder and the byte sizes of its
// top-level files (`sizes`: the viewer shows how much of a large one, e.g.
// search.json, has loaded; a compressed response has no usable length).
// `--out` writes to that folder as is.
//
// `--parse-errors` lists where package analyses fail to parse (one line per
// place of the first error); otherwise only their count is printed.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { collectStaticIncludes } from "../libs/engine/src/index/static-includes.ts";
import { collectUnitFileIndex } from "../libs/engine/src/index/unit-index.ts";
import { formatMessage } from "../libs/engine/src/text/message.ts";
import { isTaskWorker, runTasksInWorkers, serveTasks } from "./_lib/parallel-tasks.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const core = (rel) => import(pathToFileURL(path.join(repoRoot, "libs", "engine", "src", rel)).href);
const { PACKAGE_SOURCE_DIRS } = await core("preprocess/include-resolver.ts");
const { preprocess } = await core("preprocess/preprocessor.ts");
const { parseShaderLab } = await core("shaderlab/shaderlab-parser.ts");
const { shaderStructureOutline } = await core("shaderlab/shaderlab-outline.ts");
const { DEFAULT_UNITY_PLATFORM, preprocessUnityPass, standaloneInput } = await core("unit/unity-pass-unit.ts");
const { buildHostIndex, defaultHost } = await core("unit/host-bridge.ts");
const { ANALYSIS_HOST_FILE_IDS } = await core("unit/builtin-hosts.ts");
const { UnitServices } = await core("services/services.ts");
const { symbolTitle } = await core("services/symbol-title.ts");
const { XREF_CHUNKS, xrefChunkOf, xrefChunkPath, encodeProfileMask, unitKey } = await core("index-client/chunk.ts");
const { parseKeywordGroups } = await core("profile/build-profile.ts");
const { scanMacroDeclarations, macroDeclarationTable, encodeMacroDeclarations } = await core("profile/macro-declarations.ts");
const { addUnitDiagnostics } = await core("language-service/diagnostics.ts");

// Fingerprint of the inputs as they are when the build starts.
const { indexFingerprint, writeIndexStamp } = await import(pathToFileURL(path.join(repoRoot, "tools", "_lib", "index-build.mjs")).href);
const inputFingerprint = isTaskWorker() ? null : indexFingerprint();

const source = JSON.parse(fs.readFileSync(path.join(repoRoot, "Packages", "UNITY_PACKAGE_SOURCE.json"), "utf8"));
const urpVersion = source.packages.find((p) => p.name === "com.unity.render-pipelines.universal").version;
const v6Root = path.join(repoRoot, "apps", "site", "public", "generated", "v6");
// The build is staged outside the tree a running dev server watches: on
// Windows a watched folder cannot be renamed, and publishing renames it.
let outDir = path.join(repoRoot, "node_modules", ".cache", "index-v6-building");
let defaultOutput = true;
for (let i = 2; i < process.argv.length; i += 1) {
  if (process.argv[i] === "--out") {
    outDir = path.resolve(process.argv[++i]);
    defaultOutput = false;
  }
}
const listParseErrors = process.argv.includes("--parse-errors");

const DIRS = PACKAGE_SOURCE_DIRS;
const SHADER_RE = /\.(hlsl|hlsli|cginc|shader|compute)$/i;
const { createPackageSourceFiles } = await import(pathToFileURL(path.join(repoRoot, "tools", "_lib", "package-source-files.mjs")).href);
const { load, resolveInclude } = createPackageSourceFiles(repoRoot);

const fileIds = [];
for (const [root, dir] of Object.entries(DIRS)) {
  const walk = (abs, rel) => {
    for (const e of fs.readdirSync(abs, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const childRel = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(abs, e.name), childRel);
      else if (SHADER_RE.test(e.name)) fileIds.push(`${root}/${childRel}`);
    }
  };
  walk(path.join(repoRoot, dir), "");
}
fileIds.sort();
const fileIndex = new Map(fileIds.map((id, i) => [id, i]));
const keyOwners = new Map();
for (const id of fileIds) {
  const other = keyOwners.get(unitKey(id));
  if (other) throw new Error(`unit key collision: ${other} and ${id}`);
  keyOwners.set(unitKey(id), id);
}
// Macro declaration sites of all package sources: names that
// are off in a profile resolve to them. Stored for the runtime analyses.
const macroDeclarations = scanMacroDeclarations(fileIds.map((id) => load(id)).filter(Boolean));
const declarations = macroDeclarationTable(macroDeclarations);
// ---- child process: analyze one unit per task (pass 2 below) ----

/**
 * One analysis: its first parse error's place (or null), for a pass its first
 * HLSL error diagnostic's (or null), and the rows of each file it covers.
 */
function extractAnalysis(result, label, fileIdsOfUnit, isDefault, pass = null) {
  const services = UnitServices.analyze(result, declarations, pass);
  const errors = services.unit.ast.errors;
  let parseError = null;
  if (errors.length > 0) {
    const t = result.tokens[errors[0].token];
    const p = t ? result.files.get(t.fileId)?.positionOf(t.start) : null;
    parseError = `${formatMessage(errors[0].message)} at ${t?.fileId ?? "?"}:${p?.line ?? "?"}`;
  }
  let diagnosticError = null;
  for (const fileId of pass ? result.files.keys() : []) {
    const out = [];
    addUnitDiagnostics(services, fileId, out, new Set());
    const error = out.find((d) => d.severity === "error" && d.code.startsWith("HLSL_"));
    if (error) {
      diagnosticError = `${error.code} ${formatMessage(error.message)} at ${fileId}:${error.line}`;
      break;
    }
  }
  const files = fileIdsOfUnit.map((fileId) => collectUnitFileIndex(services, load(fileId), load, isDefault));
  return { label, parseError, diagnosticError, files };
}

/** One unit: the default analysis, then one per keyword it toggles (`toggles`, by name). */
function analyzeUnitTask(task, { profileKeywords }) {
  const toggleable = new Set(profileKeywords);
  let analyzeWith;
  let toggles;
  let label;
  if (task.kind === "pass") {
    const file = load(task.shaderFileId);
    const structure = parseShaderLab(file);
    analyzeWith = (keywords) => preprocessUnityPass({ file, structure, subShaderIndex: task.subShaderIndex, passIndex: task.passIndex, platform: DEFAULT_UNITY_PLATFORM, stage: "fragment", keywords, resolveInclude, loadFile: load });
    label = task.key;
    const pass = { subShader: task.subShaderIndex, pass: task.passIndex };
    const unit = analyzeWith([]);
    toggles = [...unit.facts.declaredKeywords].filter((k) => !unit.facts.dynamicKeywords.has(k) && toggleable.has(k)).sort();
    const analyses = [extractAnalysis(unit.result, `${label} []`, task.files, true, pass)];
    for (const keyword of toggles) analyses.push(extractAnalysis(analyzeWith([keyword]).result, `${label} [${keyword}]`, task.files, false, pass));
    return { toggles, analyses };
  }
  analyzeWith = (keywords) => preprocess(standaloneInput({ file: load(task.fileId), keywords, resolveInclude, loadFile: load }));
  label = task.fileId;
  const result = analyzeWith([]);
  toggles = [...new Set(parseKeywordGroups(result.pragmas)
    .filter((g) => !g.directive.startsWith("dynamic_branch"))
    .flatMap((g) => g.options.filter((o) => o !== "_" && toggleable.has(o))))].sort();
  const analyses = [extractAnalysis(result, `${label} []`, task.files, true)];
  for (const keyword of toggles) analyses.push(extractAnalysis(analyzeWith([keyword]), `${label} [${keyword}]`, task.files, false));
  return { toggles, analyses };
}

if (isTaskWorker()) {
  serveTasks(analyzeUnitTask);
  await new Promise(() => {}); // serveTasks exits the process when the parent is done
}

const started = Date.now();

// ---- pass 1: which pass units include which files (preprocess only) ----
const passList = [];
const keywordInfo = new Map(); // keyword -> { directives: Set, shaders: Set, sameGroup: Set, separate: Set }
const hostKey = ({ shaderFileId, subShaderIndex, passIndex }) => `${shaderFileId}#s${subShaderIndex}p${passIndex}`;
// Built-in analysis hosts give context to headers without becoming package files.
const hostIndex = buildHostIndex({
  shaderFileIds: [...fileIds.filter((id) => id.endsWith(".shader")), ...ANALYSIS_HOST_FILE_IDS],
  loadFile: load,
  resolveInclude,
  indexedFile: (id) => fileIndex.has(id),
  onPass: (host, pragmas) => {
    const { shaderFileId } = host;
    passList.push({ key: hostKey(host), shaderFileId, host });
    const groups = parseKeywordGroups(pragmas).map((g) => ({ directive: g.directive, options: g.options.filter((o) => o !== "_") }));
    for (const group of groups) {
      for (const option of group.options) {
        const info = keywordInfo.get(option) ?? { directives: new Set(), shaders: new Set(), sameGroup: new Set(), separate: new Set(), dynamicOnly: true };
        info.directives.add(group.directive);
        if (!group.directive.startsWith("dynamic_branch")) info.dynamicOnly = false;
        if (fileIndex.has(shaderFileId)) info.shaders.add(shaderFileId);
        for (const other of group.options) if (other !== option) info.sameGroup.add(other);
        for (const otherGroup of groups) {
          if (otherGroup !== group) for (const other of otherGroup.options) if (other !== option) info.separate.add(other);
        }
        keywordInfo.set(option, info);
      }
    }
  },
});

// ---- assign every file its analysis context ----
const filesByUnit = new Map(); // pass key -> fileIds analyzed in that unit
const contextOf = new Map();
for (const fileId of fileIds) {
  if (fileId.endsWith(".shader")) {
    const own = passList.filter((p) => p.shaderFileId === fileId);
    for (const p of own) filesByUnit.set(p.key, [...(filesByUnit.get(p.key) ?? []), fileId]);
    contextOf.set(fileId, own.length ? { kind: "own-passes", passes: own.length } : { kind: "none" });
    continue;
  }
  const host = defaultHost(hostIndex.get(fileId));
  if (host) {
    const key = hostKey(host);
    filesByUnit.set(key, [...(filesByUnit.get(key) ?? []), fileId]);
    contextOf.set(fileId, { kind: "host", shader: host.shaderFileId, subShader: host.subShaderIndex, pass: host.passIndex, passName: host.passName });
  } else {
    contextOf.set(fileId, { kind: "standalone" });
  }
}

// ---- pass 2: analyze each needed unit once, fold into per-file accumulators ----
// The analyses run in child processes (tools/_lib/parallel-tasks.mjs), one
// task per unit: its default analysis, then one per keyword it toggles. A
// task returns, per analysis and per file of the unit, the rows `accumulate`
// reads (`extractAnalysis`). The parent replays them in unit order (passes in
// pass order, then standalone files by fileId), default before keywords, as
// the serial loop did, so analysis order, ref numbering and the output are
// unchanged.
const acc = new Map(); // fileId -> accumulator
const accFor = (fileId) => {
  if (!acc.has(fileId)) acc.set(fileId, { symbols: new Map(), refs: [], refIndex: new Map(), occurrences: new Map(), macroOccurrences: new Map(), unknownMacros: new Map(), inactive: null, inactiveSpans: [], analyzedBits: new Set() });
  return acc.get(fileId);
};
// Each map entry: { row, slot, found, bases }. `found`: profile bit -> order
// of the first analysis that found the row. `bases`: [toggle set, order] of
// the default analyses that found it; such a unit's result equals its default
// in every profile it does not toggle, so the row is also present there.
// Slots (symbol id, occurrence position) get one row per profile at write
// time (`resolveRows`): the one found first, as with one profile.
let analysisOrder = 0;
const mark = (map, key, slot, bit, base, makeRow) => {
  let entry = map.get(key);
  if (!entry) map.set(key, (entry = { row: makeRow(), slot, found: new Map(), bases: [] }));
  if (!entry.found.has(bit)) entry.found.set(bit, analysisOrder);
  if (bit === 0 && !entry.bases.some(([t]) => t === base)) entry.bases.push([base, analysisOrder]);
};
// `toggles`: the unit's toggled profile bits (default analysis, bit 0). One
// Set per unit: `mark` tells units apart by it.
const NO_TOGGLES = new Set();
const accumulate = (fileId, extract, bit = 0, toggles = NO_TOGGLES) => {
  const a = accFor(fileId);
  analysisOrder += 1;
  for (const b of toggles) a.analyzedBits.add(b);
  const refOf = (id) => {
    if (!a.refIndex.has(id)) {
      a.refIndex.set(id, a.refs.length);
      a.refs.push(id);
    }
    return a.refIndex.get(id);
  };
  for (const [key, slot, row] of extract.symbols) mark(a.symbols, key, slot, bit, toggles, () => row);
  for (const [key, slot, line, col, length, symbolId, role] of extract.occurrences) {
    mark(a.occurrences, key, slot, bit, toggles, () => [line, col, length, refOf(symbolId), role]);
  }
  for (const m of extract.macroOccurrences) {
    mark(a.macroOccurrences, m.key, m.slot, bit, toggles, () => [...m.row, refOf(m.symbolId), m.role]);
    if (m.decl) mark(a.symbols, m.decl[0], m.decl[1], bit, toggles, () => m.decl[2]);
    // A declaration site outside the analysis (package sources table): its
    // symbol row goes to the declaring file, present in every profile, so the
    // index answers definition and hover for it.
    if (m.external) mark(accFor(m.external[0]).symbols, m.external[1], m.external[2], 0, NO_TOGGLES, () => m.external[3]);
  }
  for (const row of extract.unknownMacros) mark(a.unknownMacros, `${row[0]}:${row[1]}`, `${row[0]}:${row[1]}`, bit, toggles, () => row);
  // Default profile only; a .shader gets the ranges of all its passes, each on the lines it owns.
  if (bit === 0) {
    a.inactive = [...(a.inactive ?? []), ...extract.inactive];
    // Dropped macro arguments, default profile only, like the ranges.
    a.inactiveSpans.push(...extract.inactiveSpans);
  }
};

// Profile bits: 0 = no keywords, then every toggleable keyword by name.
const profileKeywords = [...keywordInfo.keys()].filter((k) => !keywordInfo.get(k).dynamicOnly).sort();
const profileBit = new Map(profileKeywords.map((k, i) => [k, i + 1]));
let analyzedUnits = 0;
let profileAnalyses = 0;
// Parse errors per analysis. Package code compiles in Unity, so an error is a
// gap of the analysis: a parser or preprocessor gap, or a standalone file
// analyzed without the includes that define its types and macros. One gap can
// shift every later declaration of the unit (a workspace file including it
// loses its own symbols), so the count is printed on every build.
// Grouped by the first error's place: one place is one gap.
// Pass units (.shader passes) have their full Unity context, so an error there
// is always an analyzer gap and fails the build. Standalone
// files may lack the includes that define their names and only warn.
const parseErrors = new Map(); // "message at file:line" -> analysis labels
const passParseErrors = new Map(); // parseErrors key -> first pass unit label
const recordParseError = (key, label, isPassUnit) => {
  if (!key) return;
  parseErrors.set(key, [...(parseErrors.get(key) ?? []), label]);
  if (isPassUnit && !passParseErrors.has(key)) passParseErrors.set(key, label);
};
// Error diagnostics (language-service/diagnostics.ts) mean code HLSL
// compilers reject, and package passes compile in Unity: one in a pass is an
// analyzer gap and fails the build, like a parse error there.
const passDiagnosticErrors = new Map(); // "code message at file:line" -> first pass unit label
const recordDiagnosticError = (key, label) => {
  if (key && !passDiagnosticErrors.has(key)) passDiagnosticErrors.set(key, label);
};

// Units in serial order: passes that analyze files, then standalone files
// (.compute, .hlsl or .cginc no pass includes). A standalone file gets no
// keywords, then each keyword its units declare (not dynamic_branch), defined
// as `#define K 1` like the runtime analyzer (WorkspaceAnalyzer).
const unitTasks = [
  ...passList.filter((p) => filesByUnit.has(p.key)).map((p) => ({
    kind: "pass", key: p.key, shaderFileId: p.shaderFileId, subShaderIndex: p.host.subShaderIndex, passIndex: p.host.passIndex, files: filesByUnit.get(p.key),
  })),
  ...fileIds.filter((id) => contextOf.get(id).kind === "standalone").map((fileId) => ({ kind: "standalone", fileId, files: [fileId] })),
];
await runTasksInWorkers(import.meta.url, unitTasks, {
  shared: { profileKeywords },
  onResult: ({ toggles, analyses: [base, ...variants] }, i) => {
    const task = unitTasks[i];
    const isPass = task.kind === "pass";
    const toggleBits = new Set(toggles.map((k) => profileBit.get(k)));
    recordParseError(base.parseError, base.label, isPass);
    recordDiagnosticError(base.diagnosticError, base.label);
    if (isPass) analyzedUnits += 1;
    task.files.forEach((fileId, j) => accumulate(fileId, base.files[j], 0, toggleBits));
    toggles.forEach((keyword, k) => {
      recordParseError(variants[k].parseError, variants[k].label, isPass);
      recordDiagnosticError(variants[k].diagnosticError, variants[k].label);
      profileAnalyses += 1;
      task.files.forEach((fileId, j) => accumulate(fileId, variants[k].files[j], profileBit.get(keyword)));
    });
  },
});

// ---- write ----
// Unique [startLine, endLine] pairs in line order.
const sortedSpans = (spans) => [...new Map(spans.map((r) => [r.slice(0, 4).join(":"), r])).values()]
  .sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2] || x[3] - y[3]);
const sortedRanges = (ranges) => [...new Map(ranges.map((r) => [`${r[0]}:${r[1]}`, r])).values()].sort((x, y) => x[0] - y[0] || x[1] - y[1]);
const xref = new Map(); // symbolId -> entries
const searchRows = []; // [name, kind, fileIndex (manifest order), line, col, detail]
const searchDetail = ([, kind, name, , , , type, sig]) => symbolTitle(kind, name, type, sig).text;
const manifestFiles = [];
// Static include graph: every #include / #include_with_pragmas line of a file
// (active or not in the default profile), resolved with the same rules as the
// preprocessor. Edge: [fromFileIndex, line, targetFileId, literal, col, withPragmas].
const staticIncludes = (file) => collectStaticIncludes(file, resolveInclude)
  .filter((edge) => fileIndex.has(edge.targetFileId))
  .map(({ line, col, literal, targetFileId, withPragmas }) => [fileIndex.get(file.fileId), line, targetFileId, literal, col, withPragmas ? 1 : 0]);
const includeGraph = [];
const write = (rel, data) => {
  const abs = path.join(outDir, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, `${JSON.stringify(data)}\n`, "utf8");
};
fs.rmSync(outDir, { recursive: true, force: true });
const byPos = (x, y) => x[0] - y[0] || x[1] - y[1];
// Mask suffix of a row present in `bits` among the file's analyzed profiles
// (profiles a unit did not analyze equal bit 0). Null = present in all.
// Rows of one accumulator map with their masks. Per profile, the row found
// first (analysis order, then map order) wins its slot.
let variantRows = 0;
const foundIn = (e, b) => {
  let order = e.found.get(b) ?? Infinity;
  if (b !== 0) for (const [t, o] of e.bases) if (!t.has(b) && o < order) order = o;
  return order;
};
const resolveRows = (map, fileBits) => {
  const finals = new Map(); // entry -> Set<bit>
  for (const b of [0, ...[...fileBits].sort((x, y) => x - y)]) {
    const winners = new Map(); // slot -> [entry, order]
    for (const e of map.values()) {
      const order = foundIn(e, b);
      if (order === Infinity) continue;
      const w = winners.get(e.slot);
      if (!w || order < w[1]) winners.set(e.slot, [e, order]);
    }
    for (const [e] of winners.values()) {
      if (!finals.has(e)) finals.set(e, new Set());
      finals.get(e).add(b);
    }
  }
  return [...finals].map(([e, bits]) => {
    const mask = encodeProfileMask(bits, fileBits);
    if (mask) variantRows += 1;
    return mask ? [...e.row, mask] : e.row;
  });
};
for (const fileId of fileIds) {
  const file = load(fileId);
  const a = accFor(fileId);
  const occurrences = resolveRows(a.occurrences, a.analyzedBits).sort(byPos);
  const macroOccurrences = resolveRows(a.macroOccurrences, a.analyzedBits).sort(byPos);
  const unknownMacros = resolveRows(a.unknownMacros, a.analyzedBits).sort(byPos);
  for (const list of [occurrences, macroOccurrences]) {
    for (const [line, col, , ref, role, mask] of list) {
      const id = a.refs[ref];
      const entries = xref.get(id) ?? [];
      entries.push(mask ? [fileIndex.get(fileId), line, col, role, mask] : [fileIndex.get(fileId), line, col, role]);
      xref.set(id, entries);
    }
  }
  const symbols = resolveRows(a.symbols, a.analyzedBits).sort((x, y) => x[3] - y[3] || x[4] - y[4] || x[0].localeCompare(y[0]));
  for (const s of symbols) {
    if (s[1] === "parameter" || s[0].includes("@")) continue; // locals are not searchable
    searchRows.push([s[2], s[1], fileIndex.get(fileId), s[3], s[4], searchDetail(s)]);
  }
  includeGraph.push(...staticIncludes(file));
  const context = contextOf.get(fileId);
  const key = unitKey(fileId);
  // .shader files: SubShader / Pass entries for the outline ([symbolId, kind, name, line, col, length])
  const structure = fileId.endsWith(".shader")
    ? shaderStructureOutline(file).map((r) => [r.symbolId, r.kind, r.name, r.line, r.col, r.length, r.lightMode])
    : undefined;
  write(`units/${key}.json`, { schema: 6, fileId, context, symbols, refs: a.refs, occurrences, macroOccurrences, ...(unknownMacros.length ? { unknownMacros } : {}), inactive: sortedRanges(a.inactive ?? []), ...(a.inactiveSpans.length ? { inactiveSpans: sortedSpans(a.inactiveSpans) } : {}), structure });
  // raw source text, fetched by the workspace analysis worker for includes
  fs.mkdirSync(path.join(outDir, "sources"), { recursive: true });
  fs.writeFileSync(path.join(outDir, "sources", `${key}.txt`), file.text, "utf8");
  manifestFiles.push({
    fileId,
    key,
    language: fileId.endsWith(".shader") ? "shaderlab" : "hlsl",
    lineCount: file.lineCount,
    sha1: crypto.createHash("sha1").update(file.text).digest("hex").slice(0, 16),
    symbols: symbols.length,
    occurrences: occurrences.length + macroOccurrences.length,
    context: context.kind,
  });
}
includeGraph.sort((x, y) => x[0] - y[0] || x[1] - y[1] || String(x[2]).localeCompare(String(y[2])));

const chunks = Array.from({ length: XREF_CHUNKS }, () => ({}));
for (const id of [...xref.keys()].sort()) {
  const n = xrefChunkOf(id);
  chunks[n][id] = xref.get(id);
}
chunks.forEach((chunk, n) => write(xrefChunkPath(n), chunk));
searchRows.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0) || x[2] - y[2] || x[3] - y[3] || x[4] - y[4]);
write("search.json", { schema: 6, rows: searchRows });
write("macro-declarations.json", { schema: 6, ...encodeMacroDeclarations(macroDeclarations) });
write("keywords.json", {
  schema: 6,
  keywords: [...keywordInfo.keys()].sort().map((name) => {
    const info = keywordInfo.get(name);
    const exclusive = [...info.sameGroup].filter((other) => !info.separate.has(other)).sort();
    return [name, [...info.directives].sort(), info.shaders.size, exclusive];
  }),
});
write("manifest.json", {
  schema: 6,
  packages: source.packages.map((p) => ({ name: p.name, version: p.version, sha1: p.sha1 })),
  editorVersion: source.editorVersion,
  profiles: [
    { bit: 0, id: "default", platform: DEFAULT_UNITY_PLATFORM, stage: "fragment", keywords: [] },
    ...profileKeywords.map((k, i) => ({ bit: i + 1, id: k, platform: DEFAULT_UNITY_PLATFORM, stage: "fragment", keywords: [k] })),
  ],
  files: manifestFiles,
  includeGraph,
  xrefChunks: XREF_CHUNKS,
});

const totalBytes = (dir) => fs.readdirSync(dir, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? totalBytes(path.join(dir, e.name)) : fs.statSync(path.join(dir, e.name)).size), 0);
const fileCount = (dir) => fs.readdirSync(dir, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? fileCount(path.join(dir, e.name)) : 1), 0);
if (parseErrors.size > 0) {
  const total = [...parseErrors.values()].reduce((n, labels) => n + labels.length, 0);
  const shown = listParseErrors ? [...parseErrors].map(([place, labels]) => `  ${place} (${labels.length} analyses, e.g. ${labels[0]})\n`).join("") : "";
  process.stderr.write(`[build-index] warning: parse errors in ${total} analyses, ${parseErrors.size} places${listParseErrors ? ":" : " (--parse-errors lists them)"}\n${shown}`);
}
if (passParseErrors.size > 0) {
  const places = [...passParseErrors].map(([place, label]) => `  ${place} (e.g. ${label})\n`).join("");
  process.stderr.write(`[build-index] error: parse errors in pass units (a .shader pass has its full Unity context, so each is an analyzer gap):\n${places}`);
  process.exit(1);
}
if (passDiagnosticErrors.size > 0) {
  const places = [...passDiagnosticErrors].map(([place, label]) => `  ${place} (e.g. ${label})\n`).join("");
  process.stderr.write(`[build-index] error: error diagnostics in pass units (package passes compile in Unity, so each is an analyzer gap):\n${places}`);
  process.exit(1);
}
process.stdout.write(`[build-index] files=${fileIds.length} passUnits=${passList.length} analyzedUnits=${analyzedUnits} profiles=${profileKeywords.length + 1} profileAnalyses=${profileAnalyses} variantRows=${variantRows} symbols=${manifestFiles.reduce((n, f) => n + f.symbols, 0)} occurrences=${manifestFiles.reduce((n, f) => n + f.occurrences, 0)} xrefSymbols=${xref.size} outFiles=${fileCount(outDir)} bytes=${totalBytes(outDir)} (${Date.now() - started}ms) -> ${path.relative(repoRoot, outDir)}\n`);

// sha1 over the output's relative paths and bytes (the build is deterministic: `check:index`).
function outputDigest(dir) {
  const hash = crypto.createHash("sha1");
  const walk = (abs, rel) => {
    for (const e of fs.readdirSync(abs, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      const childRel = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(abs, e.name), childRel);
      else hash.update(childRel).update("\0").update(fs.readFileSync(path.join(abs, e.name))).update("\0");
    }
  };
  walk(dir, "");
  return hash.digest("hex");
}

// Moves the staged output to its digest-named folder, points current.json at
// it, then removes the other folders (one index per deployment). Until
// current.json is written, the previous index stays the active one.
function publishIndex() {
  const root = `${urpVersion}-${outputDigest(outDir).slice(0, 8)}`;
  const finalDir = path.join(v6Root, root);
  fs.mkdirSync(v6Root, { recursive: true });
  if (fs.existsSync(finalDir)) fs.rmSync(outDir, { recursive: true, force: true }); // same bytes already there
  else fs.renameSync(outDir, finalDir);
  const sizes = {};
  for (const e of fs.readdirSync(finalDir, { withFileTypes: true }).sort((x, y) => x.name.localeCompare(y.name))) {
    if (e.isFile()) sizes[e.name] = fs.statSync(path.join(finalDir, e.name)).size;
  }
  fs.writeFileSync(path.join(v6Root, "current.json"), `${JSON.stringify({ schema: 6, root, sizes })}\n`, "utf8");
  for (const e of fs.readdirSync(v6Root, { withFileTypes: true })) {
    if (e.isDirectory() && e.name !== root) fs.rmSync(path.join(v6Root, e.name), { recursive: true, force: true });
  }
  return root;
}

// The stamp records the inputs this index was built from (tools/_lib/index-build.mjs).
if (defaultOutput) {
  const root = publishIndex();
  writeIndexStamp(inputFingerprint);
  process.stdout.write(`[build-index] published generated/v6/${root}\n`);
}
