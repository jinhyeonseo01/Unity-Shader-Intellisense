#!/usr/bin/env node
// Preprocesses every shader source in Packages/ with the engine under the
// default d3d/fragment profile and reports diagnostics.
//   .shader -> every pass of every subshader;  .hlsl/.compute/... -> the file itself
//
//   node --import ./tools/_lib/ts-register.mjs tools/checks/check-core-preprocess-all.mjs

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { formatMessage } from "../../libs/engine/src/text/message.ts";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const core = (rel) => import(pathToFileURL(path.join(repoRoot, "libs", "engine", "src", rel)).href);
const { PACKAGE_SOURCE_DIRS } = await core("preprocess/include-resolver.ts");
const { preprocess } = await core("preprocess/preprocessor.ts");
const { parseShaderLab } = await core("shaderlab/shaderlab-parser.ts");
const { preprocessUnityPass, standaloneInput } = await core("unit/unity-pass-unit.ts");
const { parseHlsl } = await core("hlsl/parser.ts");
const { bindUnit } = await core("bind/binder.ts");
const bindStats = { units: 0, refs: 0, unresolved: 0, calls: 0, callsResolved: 0, intrinsic: 0, ambiguous: 0, callsUnresolved: 0, unresolvedNames: new Map() };
const parseStats = { units: 0, tokens: 0, skipped: 0, errors: 0, decls: 0, worst: [], passUnits: 0, passTokens: 0, passSkipped: 0, ownErrors: [] };
const parseUnit = (label, tokens, isPassUnit = false) => {
  const ast = parseHlsl(tokens);
  parseStats.units += 1;
  if (isPassUnit) {
    const bound = bindUnit(ast, tokens);
    bindStats.units += 1;
    bindStats.refs += bound.occurrences.filter((o) => o.role !== "decl").length + bound.unresolved.length;
    bindStats.unresolved += bound.unresolved.length;
    for (const i of bound.unresolved) bindStats.unresolvedNames.set(tokens[i].text, (bindStats.unresolvedNames.get(tokens[i].text) ?? 0) + 1);
    for (const c of bound.calls) {
      bindStats.calls += 1;
      if (c.intrinsic) bindStats.intrinsic += 1;
      else if (c.symbolId) bindStats.callsResolved += 1;
      else bindStats.callsUnresolved += 1;
      if (c.ambiguous) bindStats.ambiguous += 1;
    }
    // Errors inside the .shader's own text: what a workspace parse diagnostic would show.
    for (const e of ast.errors) {
      const t = tokens[e.token];
      if (t?.fileId?.endsWith(".shader")) parseStats.ownErrors.push(`${label}: ${formatMessage(e.message)} near '${t.text}'`);
    }
    parseStats.passUnits += 1;
    parseStats.passTokens += ast.tokenCount;
    parseStats.passSkipped += ast.skippedTokens;
  }
  parseStats.tokens += ast.tokenCount;
  parseStats.skipped += ast.skippedTokens;
  parseStats.errors += ast.errors.length;
  parseStats.decls += ast.decls.length;
  if (ast.errors.length > 0) {
    const e = ast.errors[0];
    const t = tokens[e.token];
    parseStats.worst.push({ label, errors: ast.errors.length, skipped: ast.skippedTokens, first: `${formatMessage(e.message)} near '${t?.text}' @ ${t?.fileId}:${t?.start}` });
  }
};

const SHADER_EXT = /\.(hlsl|shader|compute|cginc|hlsli)$/i;

const { createPackageSourceFiles } = await import(pathToFileURL(path.join(repoRoot, "tools", "_lib", "package-source-files.mjs")).href);
const { load, resolveInclude } = createPackageSourceFiles(repoRoot);

const fileIds = [];
for (const [root, dir] of Object.entries(PACKAGE_SOURCE_DIRS)) {
  const walk = (abs, rel) => {
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      const childAbs = path.join(abs, entry.name);
      const childRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(childAbs, childRel);
      else if (SHADER_EXT.test(entry.name)) fileIds.push(`${root}/${childRel}`);
    }
  };
  walk(path.join(repoRoot, dir), "");
}

const started = Date.now();
const problems = [];
const contextErrors = []; // `#error` in headers that need an including context: expected when opened alone
let units = 0;
const record = (fileId, label, diagnostics) => {
  for (const d of diagnostics) {
    const line = `${fileId}${label}: ${formatMessage(d.message)} @ ${d.fileId}`;
    if (d.message.key === "pp.errorDirective") contextErrors.push(line);
    else if (d.severity === "error" || ["pp.badCondition", "pp.unknownDirective", "pp.unterminatedMacro", "pp.unterminatedConditional", "pp.includeDepth"].includes(d.message.key)) problems.push(line);
  }
};
for (const fileId of fileIds.sort()) {
  const file = load(fileId);
  if (fileId.endsWith(".shader")) {
    const structure = parseShaderLab(file);
    structure.subShaders.forEach((sub) => sub.passes.forEach((pass) => {
      if (!pass.program) return;
      const unit = preprocessUnityPass({
        file, structure, subShaderIndex: sub.index, passIndex: pass.index,
        platform: "d3d", stage: "fragment", keywords: [], resolveInclude, loadFile: load,
      });
      units += 1;
      if (unit) {
        record(fileId, ` [s${sub.index} p${pass.index} ${pass.name ?? ""}]`, unit.result.diagnostics);
        parseUnit(`${fileId} [s${sub.index} p${pass.index}]`, unit.result.tokens, true);
      }
    }));
    continue;
  }
  const result = preprocess(standaloneInput({ file, resolveInclude, loadFile: load }));
  units += 1;
  record(fileId, "", result.diagnostics);
  parseUnit(fileId, result.tokens);
}

process.stdout.write(`[check-core-preprocess-all] files=${fileIds.length} units=${units} problems=${problems.length} contextErrors=${contextErrors.length} (${Date.now() - started}ms)\n`);
for (const line of problems.slice(0, 40)) process.stdout.write(`  problem ${line}\n`);
for (const line of contextErrors.slice(0, 20)) process.stdout.write(`  context #error ${line}\n`);
const skippedPct = Math.round((parseStats.skipped / Math.max(1, parseStats.tokens)) * 100000) / 1000;
const passSkippedPct = Math.round((parseStats.passSkipped / Math.max(1, parseStats.passTokens)) * 100000) / 1000;
process.stdout.write(`[parse] units=${parseStats.units} tokens=${parseStats.tokens} decls=${parseStats.decls} errors=${parseStats.errors} skippedTokens=${parseStats.skipped} (${skippedPct}%)
`);
process.stdout.write(`[parse] .shader pass units (full context)=${parseStats.passUnits} tokens=${parseStats.passTokens} skipped=${parseStats.passSkipped} (${passSkippedPct}%); standalone headers lack their includer's macros (host bridge, Phase 3/6)
`);
process.stdout.write(`[parse] errors inside .shader text=${parseStats.ownErrors.length}
`);
for (const line of parseStats.ownErrors.slice(0, 10)) process.stdout.write(`  own ${line}
`);
for (const w of parseStats.worst.sort((a, b) => b.skipped - a.skipped).slice(0, 15)) process.stdout.write(`  parse ${w.skipped} skipped, ${w.errors} errors: ${w.label} — ${w.first}
`);
const pctOf = (a, b) => Math.round((a / Math.max(1, b)) * 100000) / 1000;
process.stdout.write(`[bind] pass units=${bindStats.units} references=${bindStats.refs} unresolved=${bindStats.unresolved} (${pctOf(bindStats.unresolved, bindStats.refs)}%)
`);
process.stdout.write(`[bind] calls=${bindStats.calls} user=${bindStats.callsResolved} intrinsic/method=${bindStats.intrinsic} unresolved=${bindStats.callsUnresolved} (${pctOf(bindStats.callsUnresolved, bindStats.calls)}%) ambiguous=${bindStats.ambiguous} (${pctOf(bindStats.ambiguous, bindStats.calls)}%)
`);
const topUnresolved = [...bindStats.unresolvedNames].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([n, c]) => `${n}(${c})`).join(" ");
process.stdout.write(`[bind] top unresolved: ${topUnresolved}
`);
if (problems.length > 0) process.exitCode = 1;
