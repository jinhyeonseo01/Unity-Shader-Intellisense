#!/usr/bin/env node
// Compares an analyzer's active/inactive line decisions, and the text of the
// program with its macros expanded, against the Unity preprocess oracle
// (tools/checks/oracle/preprocess/oracle.json).
//
//   node --import ./tools/_lib/ts-register.mjs tools/checks/check-oracle.mjs --adapter core --thresholds
//
// Options:
//   --adapter <core>         analyzer to evaluate (default: core; tools/checks/oracle/adapters)
//   --write <path>           write the summary JSON (e.g. a baseline record)
//   --thresholds [key]       fail when metrics fall below tools/checks/thresholds.json
//                            (key: preprocessOracle by default, environmentOracle for rendering environments)
//   --top <n>                number of worst files to print (default 15)
//   --oracle <path>          oracle JSON (default: tools/checks/oracle/preprocess/oracle.json;
//                            rendering environments: .../environment-oracle.json)
//   --sources <dir>          read package sources from this folder instead of Packages/
//                            (e.g. tools/oracle/unity-project/Library/PackageCache)
//   --by-profile <files>     also print agreement per profile for files whose id
//                            ends with one of these comma-separated names
//
// Comparison domain: per (case, file), source lines that carry code — not
// blank, not comment-only, not a preprocessor directive (or its `\`
// continuation). For .shader files only lines inside HLSL program blocks that
// belong to the case's translation unit are compared. The oracle has only a hash
// of the text: where the two part is told when Unity's own output is on this
// computer (tools/oracle/unity-project/OracleOutput/raw).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { fromRanges, ORACLE_PACKAGES, programHash, programTokens, rawRoot } from "../oracle/build-preprocess-oracle.mjs";
import { BUILTIN_INCLUDE_ROOT, PACKAGE_SOURCE_DIRS } from "../../libs/engine/src/preprocess/include-resolver.ts";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const defaultOraclePath = path.join(repoRoot, "tools", "checks", "oracle", "preprocess", "oracle.json");
const thresholdsPath = path.join(repoRoot, "tools", "checks", "thresholds.json");

// Package folders (absolute) the sources are read from: the repo's Packages/,
// or with --sources <dir> another package folder whose entries may carry an
// "@hash" suffix (a Unity project's Library/PackageCache), so an oracle can be
// compared with the exact sources Unity preprocessed.
let packageDirs = packageDirsIn(path.join(repoRoot, "Packages"));
function packageDirsIn(root) {
  const entries = fs.existsSync(root) ? fs.readdirSync(root) : [];
  const dirs = Object.fromEntries(ORACLE_PACKAGES.map((name) => {
    const found = entries.find((entry) => entry === name) ?? entries.find((entry) => entry.startsWith(`${name}@`));
    return [`Packages/${name}`, path.join(root, found ?? name)];
  }));
  // The editor's CGIncludes live outside a Unity project's PackageCache.
  dirs[BUILTIN_INCLUDE_ROOT] = path.join(repoRoot, PACKAGE_SOURCE_DIRS[BUILTIN_INCLUDE_ROOT]);
  return dirs;
}

function parseArgs(argv) {
  const args = { adapter: "core", write: null, thresholds: false, top: 15, filter: {}, oracle: defaultOraclePath, byProfile: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--adapter") args.adapter = argv[++i];
    else if (token === "--filter") {
      // e.g. --filter platform=d3d,stage=fragment,profile=default
      for (const pair of String(argv[++i] || "").split(",").filter(Boolean)) {
        const [key, value] = pair.split("=");
        args.filter[key] = value;
      }
    }
    else if (token === "--write") args.write = argv[++i];
    else if (token === "--oracle") args.oracle = path.resolve(repoRoot, argv[++i]);
    else if (token === "--sources") args.sources = path.resolve(repoRoot, argv[++i]);
    else if (token === "--by-profile") args.byProfile = String(argv[++i] || "").split(",").filter(Boolean);
    else if (token === "--thresholds") {
      args.thresholds = true;
      if (argv[i + 1] && !argv[i + 1].startsWith("--")) args.thresholdsKey = argv[++i];
    }
    else if (token === "--top") args.top = Number(argv[++i]);
    else throw new Error(`unknown argument: ${token}`);
  }
  return args;
}

const sourceCache = new Map();
export function readSource(fileId) {
  if (sourceCache.has(fileId)) return sourceCache.get(fileId);
  const root = Object.keys(packageDirs).find((key) => fileId.startsWith(`${key}/`));
  let text = null;
  if (root) {
    const abs = path.join(packageDirs[root], fileId.slice(root.length + 1));
    if (fs.existsSync(abs)) text = fs.readFileSync(abs, "utf8").replace(/\r\n/g, "\n");
  }
  sourceCache.set(fileId, text);
  return text;
}

// Lines with code content (1-based), plus HLSL block ranges for .shader files.
const domainCache = new Map();
function analyzeLines(fileId) {
  if (domainCache.has(fileId)) return domainCache.get(fileId);
  const source = readSource(fileId);
  if (source === null) {
    domainCache.set(fileId, null);
    return null;
  }
  const lines = source.split("\n");
  const codeLines = new Set();
  const conditionalLines = new Set(); // code lines lexically inside #if/#ifdef/#ifndef
  let conditionalDepth = 0;
  let inBlockComment = false;
  let inDirective = false;
  for (let index = 0; index < lines.length; index += 1) {
    let text = lines[index];
    // strip comments, tracking /* */ across lines
    let out = "";
    let i = 0;
    while (i < text.length) {
      if (inBlockComment) {
        const end = text.indexOf("*/", i);
        if (end < 0) { i = text.length; break; }
        inBlockComment = false;
        i = end + 2;
        continue;
      }
      if (text.startsWith("//", i)) break;
      if (text.startsWith("/*", i)) { inBlockComment = true; i += 2; continue; }
      out += text[i];
      i += 1;
    }
    const trimmed = out.trim();
    const continues = /\\\s*$/.test(text);
    if (inDirective) {
      inDirective = continues;
      continue;
    }
    if (trimmed.startsWith("#")) {
      const directive = /^#\s*(\w+)/.exec(trimmed)?.[1] || "";
      if (directive === "if" || directive === "ifdef" || directive === "ifndef") conditionalDepth += 1;
      else if (directive === "endif") conditionalDepth = Math.max(0, conditionalDepth - 1);
      inDirective = continues;
      continue;
    }
    if (trimmed.length > 0) {
      codeLines.add(index + 1);
      // depth 1 is usually the include guard; count lines nested deeper, or any depth in .shader files
      if (conditionalDepth >= (fileId.endsWith(".shader") ? 1 : 2)) conditionalLines.add(index + 1);
    }
  }
  let blocks = null;
  if (fileId.endsWith(".shader")) {
    blocks = [];
    let start = null;
    for (let index = 0; index < lines.length; index += 1) {
      const t = lines[index].trim();
      if (/^(HLSLPROGRAM|HLSLINCLUDE|CGPROGRAM|CGINCLUDE)\b/.test(t)) start = index + 2;
      else if (/^(ENDHLSL|ENDCG)\b/.test(t) && start !== null) {
        blocks.push([start, index]);
        start = null;
      }
    }
  }
  const result = { codeLines, conditionalLines, blocks, lineCount: lines.length };
  domainCache.set(fileId, result);
  return result;
}

function domainFor(fileId, truth) {
  const info = analyzeLines(fileId);
  if (!info) return null;
  if (!info.blocks) return info.codeLines;
  const domain = new Set();
  for (const [start, end] of info.blocks) {
    let used = false;
    for (let n = start; n <= end; n += 1) if (truth.has(n)) { used = true; break; }
    if (!used) continue;
    for (let n = start; n <= end; n += 1) if (info.codeLines.has(n)) domain.add(n);
  }
  return domain;
}

/** Where the text leaves Unity's, when its output for the case is here. */
function firstDifference(entry, text) {
  const indexPath = path.join(rawRoot, "index.json");
  if (!fs.existsSync(indexPath)) return "";
  const keys = ["shader", "subshader", "pass", "stage", "platform", "profile"];
  const raw = JSON.parse(fs.readFileSync(indexPath, "utf8")).cases.find((other) => keys.every((key) => other[key] === entry[key]));
  const code = raw?.success ? fs.readFileSync(path.join(rawRoot, raw.file), "utf8") : "";
  // Of another export than the oracle.
  if (programHash(code) !== entry.program) return "";
  const [ours, unity] = [programTokens(text), programTokens(code)];
  const at = unity.findIndex((token, index) => token !== ours[index]);
  const around = (tokens) => tokens.slice(Math.max(0, (at < 0 ? unity.length : at) - 8), (at < 0 ? unity.length : at) + 8).join(" ");
  return `\n    ours:  ${around(ours)}\n    Unity: ${around(unity)}`;
}

async function loadAdapter(name) {
  const modulePath = path.join(repoRoot, "tools", "checks", "oracle", "adapters", `${name}.mjs`);
  if (!fs.existsSync(modulePath)) throw new Error(`adapter not found: ${modulePath}`);
  const mod = await import(pathToFileURL(modulePath).href);
  // Platform, stage and setting defines come from the core's measured data
  // (unity-defines.generated.ts), not from this check.
  return mod.createAdapter({ repoRoot, readSource, packageDirs });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.sources) packageDirs = packageDirsIn(args.sources);
  const oracle = JSON.parse(fs.readFileSync(args.oracle, "utf8"));
  const adapter = await loadAdapter(args.adapter);
  const startedAt = Date.now();

  const totals = { lines: 0, match: 0, falseActive: 0, falseInactive: 0, fileChecks: 0, fileExact: 0, cases: 0, missingSource: 0, condLines: 0, condMatch: 0, programs: 0 };
  const otherPrograms = [];
  const byFile = new Map();
  const byShader = new Map();
  const byProfile = new Map(); // profile -> fileName -> { lines, falseActive, falseInactive, cases }

  const selected = oracle.cases.filter((entry) => (
    entry.success && Object.entries(args.filter).every(([key, value]) => String(entry[key]) === value)
  ));
  for (const entry of selected) {
    const prediction = await adapter.predictCase(entry, Object.keys(entry.files));
    // Not a case the adapter can set up.
    if (!prediction) continue;
    totals.cases += 1;
    if (entry.program) {
      totals.programs += 1;
      if (programHash(prediction.text) !== entry.program) otherPrograms.push({ entry, text: prediction.text });
    }
    for (const [fileId, hash] of Object.entries(entry.files)) {
      const truth = fromRanges(oracle.sets[hash].ranges);
      const domain = domainFor(fileId, truth);
      if (!domain) { totals.missingSource += 1; continue; }
      const predicted = prediction.lines.get(fileId) || new Set();
      let match = 0; let falseActive = 0; let falseInactive = 0;
      const conditional = analyzeLines(fileId).conditionalLines;
      for (const line of domain) {
        const t = truth.has(line);
        const p = predicted.has(line);
        if (t === p) match += 1;
        else if (p) falseActive += 1;
        else falseInactive += 1;
        if (conditional.has(line)) {
          totals.condLines += 1;
          if (t === p) totals.condMatch += 1;
        }
      }
      totals.lines += domain.size;
      totals.match += match;
      totals.falseActive += falseActive;
      totals.falseInactive += falseInactive;
      totals.fileChecks += 1;
      if (match === domain.size) totals.fileExact += 1;
      const fileStat = byFile.get(fileId) || { lines: 0, mismatch: 0, checks: 0 };
      fileStat.lines += domain.size; fileStat.mismatch += domain.size - match; fileStat.checks += 1;
      byFile.set(fileId, fileStat);
      const focus = args.byProfile.find((name) => fileId.endsWith(`/${name}`));
      if (focus) {
        const perProfile = byProfile.get(entry.profile) || new Map();
        const stat = perProfile.get(focus) || { lines: 0, falseActive: 0, falseInactive: 0, checks: 0 };
        stat.lines += domain.size; stat.falseActive += falseActive; stat.falseInactive += falseInactive; stat.checks += 1;
        perProfile.set(focus, stat);
        byProfile.set(entry.profile, perProfile);
      }
      const shaderStat = byShader.get(entry.shader) || { lines: 0, match: 0 };
      shaderStat.lines += domain.size; shaderStat.match += match;
      byShader.set(entry.shader, shaderStat);
    }
  }

  const pct = (a, b) => (b === 0 ? 0 : Math.round((a / b) * 100000) / 1000);
  const summary = {
    adapter: args.adapter,
    filter: args.filter,
    oracleUnityVersion: oracle.unityVersion,
    measuredAt: new Date().toISOString(),
    elapsedMs: Date.now() - startedAt,
    cases: totals.cases,
    fileChecks: totals.fileChecks,
    lineAgreementPct: pct(totals.match, totals.lines),
    conditionalLineAgreementPct: pct(totals.condMatch, totals.condLines),
    conditionalLines: totals.condLines,
    fileExactPct: pct(totals.fileExact, totals.fileChecks),
    programs: totals.programs,
    programExactPct: pct(totals.programs - otherPrograms.length, totals.programs),
    falseActiveLines: totals.falseActive,
    falseInactiveLines: totals.falseInactive,
    comparedLines: totals.lines,
    missingSourceFiles: totals.missingSource,
    byShader: Object.fromEntries([...byShader.entries()].map(([k, v]) => [k, pct(v.match, v.lines)])),
    worstFiles: [...byFile.entries()]
      .map(([fileId, v]) => ({ fileId, mismatchPct: pct(v.mismatch, v.lines), checks: v.checks }))
      .filter((v) => v.mismatchPct > 0)
      .sort((a, b) => b.mismatchPct - a.mismatchPct)
      .slice(0, args.top),
    ...(args.byProfile.length > 0 ? {
      byProfile: Object.fromEntries([...byProfile.entries()].map(([profile, files]) => [profile, Object.fromEntries(files)])),
    } : {}),
  };

  process.stdout.write(`[check-oracle] adapter=${summary.adapter} cases=${summary.cases} fileChecks=${summary.fileChecks}\n`);
  process.stdout.write(`  line agreement ${summary.lineAgreementPct}%  conditional lines ${summary.conditionalLineAgreementPct}% (${summary.conditionalLines})  file exact ${summary.fileExactPct}%  falseActive=${summary.falseActiveLines} falseInactive=${summary.falseInactiveLines}  (${summary.elapsedMs}ms)\n`);
  if (totals.programs) process.stdout.write(`  program text ${summary.programExactPct}% (${totals.programs})\n`);
  for (const { entry, text } of otherPrograms.slice(0, args.top)) {
    process.stdout.write(`  other text: ${entry.shader} › ${entry.passName} ${entry.stage}.${entry.platform}.${entry.profile}${firstDifference(entry, text)}\n`);
  }
  for (const [shader, value] of Object.entries(summary.byShader)) process.stdout.write(`  ${shader}: ${value}%\n`);
  for (const row of summary.worstFiles) process.stdout.write(`  worst ${row.mismatchPct}% ${row.fileId}\n`);
  for (const [profile, files] of byProfile) {
    const cells = [...files].map(([name, v]) => `${name} ${v.lines - v.falseActive - v.falseInactive}/${v.lines}${v.falseActive || v.falseInactive ? ` (+${v.falseActive} -${v.falseInactive})` : ""}`);
    process.stdout.write(`  profile ${profile}: ${cells.join("  ")}\n`);
  }

  if (args.write) {
    const out = path.resolve(repoRoot, args.write);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, `${JSON.stringify(summary, null, 2)}\n`, "utf8");
  }

  if (args.thresholds) {
    const key = args.thresholdsKey || "preprocessOracle";
    const thresholds = JSON.parse(fs.readFileSync(thresholdsPath, "utf8"))[key];
    if (!thresholds) throw new Error(`unknown thresholds: ${key}`);
    const failures = [];
    if (summary.missingSourceFiles) failures.push(`missing source files: ${summary.missingSourceFiles}`);
    // A single mismatch in millions of lines rounds to 100% in the report.
    if (thresholds.lineAgreementPct === 100 && totals.lines !== totals.match) failures.push(`${totals.lines - totals.match} mismatched lines`);
    if (summary.lineAgreementPct < (thresholds.lineAgreementPct ?? 0)) failures.push(`line agreement ${summary.lineAgreementPct}% < ${thresholds.lineAgreementPct}%`);
    if (summary.conditionalLineAgreementPct < (thresholds.conditionalLineAgreementPct ?? 0)) failures.push(`conditional line agreement ${summary.conditionalLineAgreementPct}% < ${thresholds.conditionalLineAgreementPct}%`);
    if (summary.fileExactPct < (thresholds.fileExactPct ?? 0)) failures.push(`file exact ${summary.fileExactPct}% < ${thresholds.fileExactPct}%`);
    if (summary.programExactPct < (thresholds.programExactPct ?? 0)) failures.push(`program text ${summary.programExactPct}% < ${thresholds.programExactPct}%`);
    if (failures.length > 0) {
      process.stderr.write(`[check-oracle] FAIL\n  ${failures.join("\n  ")}\n`);
      process.exitCode = 1;
      return;
    }
    process.stdout.write("[check-oracle] thresholds ok\n");
  }
}

main().catch((error) => {
  process.stderr.write(`[check-oracle] error: ${String(error?.stack ?? error)}\n`);
  process.exitCode = 1;
});
