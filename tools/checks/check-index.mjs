#!/usr/bin/env node
// Index v6 checks:
//   - determinism: two builds produce byte-identical output. One is the
//     current index (built first when its stamp does not match the inputs,
//     tools/_lib/index-build.mjs), the other a new build into a temp dir. So
//     the check costs one build when the index is current, and leaves a
//     current index behind for `pnpm build`
//   - manifest file count == shader files in Packages/ (incl. the built-in CGIncludes)
//   - every start-page file (quick-start.ts) is in the index and is not a
//     stub that only forwards to its *.deprecated.hlsl
//   - no duplicate symbol ids inside a unit file within one profile (the same
//     id may name another declaration in another profile, e.g. an #if branch)
//   - golden lookups answered from the index alone (no analysis at runtime)
//
//   node --import ./tools/_lib/ts-register.mjs tools/checks/check-index.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";
import { ensureIndex, repoRoot, runBuildIndex } from "../_lib/index-build.mjs";
const { packageLineWith } = await import(pathToFileURL(path.join(repoRoot, "tools/_lib/package-lines.ts")).href);

const errors = [];
const digest = (dir) => {
  const h = crypto.createHash("sha1");
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else h.update(`${path.relative(dir, p)}\n`).update(fs.readFileSync(p));
    }
  };
  walk(dir);
  return h.digest("hex");
};

const a = ensureIndex({ quiet: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "index-v6-"));
const b = path.join(tmp, "b");
const log = runBuildIndex({ out: b, quiet: true });
const da = digest(a);
const db = digest(b);
if (da !== db) errors.push(`non-deterministic output: ${da} != ${db}`);

const manifest = JSON.parse(fs.readFileSync(path.join(a, "manifest.json"), "utf8"));
const { PACKAGE_SOURCE_DIRS } = await import(pathToFileURL(path.join(repoRoot, "libs/engine/src/preprocess/include-resolver.ts")).href);
const { rowInProfile, unitKey } = await import(pathToFileURL(path.join(repoRoot, "libs/engine/src/index-client/chunk.ts")).href);
let shaderFiles = 0;
for (const dir of Object.values(PACKAGE_SOURCE_DIRS)) {
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) walk(path.join(d, e.name));
      else if (/\.(hlsl|hlsli|cginc|shader|compute)$/i.test(e.name)) shaderFiles += 1;
    }
  };
  walk(path.join(repoRoot, dir));
}
if (manifest.files.length !== shaderFiles) errors.push(`manifest files ${manifest.files.length} != shader files ${shaderFiles}`);

// The start page's files are named by hand, so a package update can remove one or
// leave only a stub that warns and includes its *.deprecated.hlsl; either way the
// entry needs a replacement in quick-start.ts.
const { QUICK_START_TOPICS } = await import(pathToFileURL(path.join(repoRoot, "apps/site/src/scripts/shader-ide/bootstrap/quick-start.ts")).href);
const manifestIds = new Set(manifest.files.map((f) => f.fileId));
for (const [, ids] of QUICK_START_TOPICS) {
  for (const id of ids) {
    if (!manifestIds.has(id)) { errors.push(`quick start: ${id} is not in the index`); continue; }
    let stub = false;
    try { stub = packageLineWith(id, /^\s*#warning\b.*deprecated/i) > 0; } catch { /* no warning line */ }
    if (stub) errors.push(`quick start: ${id} is a deprecated stub`);
  }
}

const unitOf = (fileId) => JSON.parse(fs.readFileSync(path.join(a, "units", `${unitKey(fileId)}.json`), "utf8"));
const profileBits = (manifest.profiles ?? [{ bit: 0 }]).map((p) => p.bit);
let duplicates = 0;
for (const f of manifest.files) {
  const u = unitOf(f.fileId);
  for (const bit of profileBits) {
    const ids = new Set();
    for (const s of u.symbols) {
      if (!rowInProfile(s[10], bit === 0 ? [] : [bit])) continue;
      if (ids.has(s[0])) duplicates += 1;
      ids.add(s[0]);
    }
  }
}
if (duplicates > 0) errors.push(`duplicate symbol ids inside units: ${duplicates}`);

// Golden lookups through the index: occurrence -> symbol id -> declaring unit -> line.
const declaringFile = (id) => id.split("#")[0].split("/").length > 1 ? id.slice(0, id.indexOf("#")) : null;
const definition = (fileId, line, name) => {
  const u = unitOf(fileId);
  const src = fs.readFileSync(path.join(repoRoot, fileId), "utf8").replace(/\r\n/g, "\n").split("\n");
  const col = src[line - 1].indexOf(name) + 1;
  const occ = [...u.occurrences, ...u.macroOccurrences].find((o) => o[0] === line && o[1] === col);
  if (!occ) return null;
  const id = u.refs[occ[3]];
  const declFile = declaringFile(id.includes("@") ? id.slice(0, id.indexOf("/", id.indexOf("#"))) : id);
  const sym = unitOf(declFile).symbols.find((s) => s[0] === id);
  // The name's position when a macro wrote the name elsewhere (index-client `nameOf`).
  const written = sym?.[9];
  return sym ? (written ? `${written[3] ?? declFile}:${written[0]}` : `${declFile}:${sym[3]}`) : null;
};
const expect = (label, actual, expected) => { if (actual !== expected) errors.push(`${label}: ${actual} != ${expected}`); };
// Lines are named by their text (packageLineWith), so a package update that only moves code keeps these.
const at = (fileId, text) => `${fileId}:${packageLineWith(fileId, text)}`;
const LIT_FORWARD = "Packages/com.unity.render-pipelines.universal/Shaders/LitForwardPass.hlsl";
const LIT_INPUT = "Packages/com.unity.render-pipelines.universal/Shaders/LitInput.hlsl";
const LIGHTING = "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl";
const MACROS = "Packages/com.unity.render-pipelines.core/ShaderLibrary/Macros.hlsl";
expect("InitializeStandardLitSurfaceData", definition(LIT_FORWARD, packageLineWith(LIT_FORWARD, "InitializeStandardLitSurfaceData("), "InitializeStandardLitSurfaceData"),
  at(LIT_INPUT, "void InitializeStandardLitSurfaceData("));
expect("_BaseMap", definition(LIT_INPUT, packageLineWith(LIT_INPUT, "SAMPLE_TEXTURE2D(_BaseMap"), "_BaseMap"), at(LIT_INPUT, "TEXTURE2D(_BaseMap);"));
expect("GetMainLight (InputData)", definition(LIGHTING, packageLineWith(LIGHTING, "= GetMainLight(inputData, shadowMask, aoFactor,"), "GetMainLight"),
  at("Packages/com.unity.render-pipelines.universal/ShaderLibrary/RealtimeLights.hlsl", "Light GetMainLight(InputData inputData, half4 shadowMask, AmbientOcclusionFactor aoFactor, bool"));
// A parameter of a function TEMPLATE_SWAP writes: in the macro's body, not at TEMPLATE_SWAP(Swap) in Common.hlsl.
expect("TEMPLATE_SWAP parameter", definition(MACROS, packageLineWith(MACROS, "void FunctionName(inout float3 a, inout float3 b)"), "b"),
  at(MACROS, "void FunctionName(inout float3 a, inout float3 b)"));

const bytes = (() => { let n = 0; const w = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) w(p); else n += fs.statSync(p).size; } }; w(a); return n; })();
fs.rmSync(tmp, { recursive: true, force: true });
process.stdout.write(`${log}\n[check-index] deterministic=${da === db} files=${manifest.files.length}/${shaderFiles} duplicates=${duplicates} bytes=${bytes} errors=${errors.length}\n`);
for (const e of errors) process.stdout.write(`  ${e}\n`);
if (errors.length > 0) process.exitCode = 1;
