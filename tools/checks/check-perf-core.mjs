#!/usr/bin/env node
// Performance sample for the new core, in Node:
//   - workspace .shader first analysis (include closure loaded from disk)
//   - re-analysis after an edit (includes cached)
//   - definition / hover lookups on the analyzed unit
//
//   node --import ./tools/_lib/ts-register.mjs tools/checks/check-perf-core.mjs

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const { WorkspaceAnalyzer } = await import(pathToFileURL(path.join(repoRoot, "libs/engine/src/unit/workspace-analyzer.ts")).href);
const { PACKAGE_SOURCE_DIRS: DIRS } = await import(pathToFileURL(path.join(repoRoot, "libs/engine/src/preprocess/include-resolver.ts")).href);
const sourcePath = (fileId) => {
  const root = Object.keys(DIRS).find((r) => fileId.startsWith(`${r}/`));
  return root ? path.join(repoRoot, DIRS[root], fileId.slice(root.length + 1)) : null;
};
const host = {
  async fetchSource(fileId) {
    const file = sourcePath(fileId);
    return file && fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
  },
  exists(fileId) {
    const file = sourcePath(fileId);
    return !!file && fs.statSync(file, { throwIfNoEntry: false })?.isFile() === true;
  },
};

// The Lit shader itself as a "workspace" file: the largest realistic include chain.
const lit = fs.readFileSync(path.join(repoRoot, DIRS["Packages/com.unity.render-pipelines.universal"], "Shaders/Lit.shader"), "utf8");
const forwardLine = lit.split("\n").findIndex((l) => l.includes("#pragma vertex LitPassVertex")) + 1;
const forwardInclude = '#include "Packages/com.unity.render-pipelines.universal/Shaders/LitForwardPass.hlsl"';
if (!lit.includes(forwardInclude)) throw new Error("Lit ForwardLit include not found");
const editable = lit.replace(forwardInclude, `${forwardInclude}\n            float EditorProbe(float x) { return x + 1; }`);
const percentile = (values, p) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))];
const ms = (t0) => Math.round((performance.now() - t0) * 10) / 10;

const firstRuns = [];
for (let run = 0; run < 5; run += 1) {
  const analyzer = new WorkspaceAnalyzer(host);
  analyzer.setDocument("Assets/Lit.shader", lit);
  const t0 = performance.now();
  await analyzer.analyze("Assets/Lit.shader", forwardLine);
  firstRuns.push(ms(t0));
}

async function measureEdits(source, edit) {
  const analyzer = new WorkspaceAnalyzer(host);
  analyzer.setDocument("Assets/Lit.shader", source);
  await analyzer.analyze("Assets/Lit.shader", forwardLine);
  const times = [];
  let services;
  for (let run = 0; run < 20; run += 1) {
    analyzer.setDocument("Assets/Lit.shader", edit(source, run));
    const t0 = performance.now();
    services = (await analyzer.analyze("Assets/Lit.shader", forwardLine)).services;
    times.push(ms(t0));
  }
  return { times, services };
}
const { times: editRuns, services } = await measureEdits(lit, (source, run) => `${source}\n// edit ${run}\n`);
const { times: bodyRuns } = await measureEdits(editable, (source, run) => source.replace("return x + 1;", `return x + ${2 + run % 8};`));

const lookupRuns = [];
const tokens = services.unit.result.tokens;
const samples = services.unit.bound.occurrences.filter((o) => o.role === "call").slice(0, 200);
for (const o of samples) {
  const t = tokens[o.token];
  const t0 = performance.now();
  services.definition(t.fileId, t.start);
  services.hover(t.fileId, t.start);
  lookupRuns.push(ms(t0));
}

const report = {
  firstAnalysisMs: { p50: percentile(firstRuns, 0.5), p95: percentile(firstRuns, 0.95) },
  reanalysisAfterEditMs: { p50: percentile(editRuns, 0.5), p95: percentile(editRuns, 0.95) },
  reanalysisAfterBodyEditMs: { p50: percentile(bodyRuns, 0.5), p95: percentile(bodyRuns, 0.95) },
  definitionPlusHoverMs: { p50: percentile(lookupRuns, 0.5), p95: percentile(lookupRuns, 0.95), samples: lookupRuns.length },
  unitTokens: tokens.length,
  unitFiles: services.unit.result.files.size,
};
process.stdout.write(`[check-perf-core] ${JSON.stringify(report)}\n`);
