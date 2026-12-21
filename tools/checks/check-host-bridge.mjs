#!/usr/bin/env node
// Host bridge check: for every header in Packages/, resolve identifiers
// (a) standalone and (b) inside its default host pass unit, and compare the
// unresolved rate over tokens spelled in that header.
//
//   node --import ./tools/_lib/ts-register.mjs tools/checks/check-host-bridge.mjs

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const core = (rel) => import(pathToFileURL(path.join(repoRoot, "libs", "engine", "src", rel)).href);
const { PACKAGE_SOURCE_DIRS } = await core("preprocess/include-resolver.ts");
const { preprocess } = await core("preprocess/preprocessor.ts");
const { DEFAULT_UNITY_PLATFORM, preprocessUnityPass, standaloneDefines } = await core("unit/unity-pass-unit.ts");
const { buildHostIndex, defaultHost } = await core("unit/host-bridge.ts");
const { ANALYSIS_HOST_FILE_IDS } = await core("unit/builtin-hosts.ts");
const { parseHlsl } = await core("hlsl/parser.ts");
const { bindUnit } = await core("bind/binder.ts");

const { createPackageSourceFiles } = await import(pathToFileURL(path.join(repoRoot, "tools", "_lib", "package-source-files.mjs")).href);
const { load, resolveInclude } = createPackageSourceFiles(repoRoot);

const shaders = [];
const headers = [];
for (const [root, dir] of Object.entries(PACKAGE_SOURCE_DIRS)) {
  const walk = (abs, rel) => {
    for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
      const childRel = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(abs, e.name), childRel);
      else if (e.name.endsWith(".shader")) shaders.push(`${root}/${childRel}`);
      else if (/\.(hlsl|cginc|hlsli)$/.test(e.name)) headers.push(`${root}/${childRel}`);
    }
  };
  walk(path.join(repoRoot, dir), "");
}

const started = Date.now();
const index = buildHostIndex({ shaderFileIds: [...shaders.sort(), ...ANALYSIS_HOST_FILE_IDS], loadFile: load, resolveInclude });
const indexMs = Date.now() - started;

const count = (tokens, bound, fileId) => {
  let refs = 0;
  let unresolved = 0;
  for (const o of bound.occurrences) if (o.role !== "decl" && tokens[o.token].fileId === fileId) refs += 1;
  for (const i of bound.unresolved) if (tokens[i].fileId === fileId) { refs += 1; unresolved += 1; }
  return { refs, unresolved };
};

const hostCache = new Map();
const totals = { headers: headers.length, withHost: 0, standaloneRefs: 0, standaloneUnresolved: 0, hostRefs: 0, hostUnresolved: 0 };
for (const fileId of headers.sort()) {
  const file = load(fileId);
  const pre = preprocess({ segments: [{ file }], predefined: standaloneDefines(), resolveInclude, loadFile: load });
  const sa = count(pre.tokens, bindUnit(parseHlsl(pre.tokens), pre.tokens), fileId);
  const host = defaultHost(index.get(fileId));
  if (!host) continue;
  totals.withHost += 1;
  const key = `${host.shaderFileId}:${host.subShaderIndex}:${host.passIndex}`;
  if (!hostCache.has(key)) {
    const unit = preprocessUnityPass({ file: load(host.shaderFileId), subShaderIndex: host.subShaderIndex, passIndex: host.passIndex, platform: DEFAULT_UNITY_PLATFORM, stage: "fragment", keywords: [], resolveInclude, loadFile: load });
    hostCache.set(key, { tokens: unit.result.tokens, bound: bindUnit(parseHlsl(unit.result.tokens), unit.result.tokens) });
  }
  const h = hostCache.get(key);
  const viaHost = count(h.tokens, h.bound, fileId);
  totals.standaloneRefs += sa.refs;
  totals.standaloneUnresolved += sa.unresolved;
  totals.hostRefs += viaHost.refs;
  totals.hostUnresolved += viaHost.unresolved;
}
const pct = (a, b) => Math.round((a / Math.max(1, b)) * 100000) / 1000;
process.stdout.write(`[check-host-bridge] headers=${totals.headers} withHost=${totals.withHost} (${pct(totals.withHost, totals.headers)}%) hostUnits=${hostCache.size} index=${indexMs}ms total=${Date.now() - started}ms\n`);
process.stdout.write(`  headers with a host — standalone: unresolved ${totals.standaloneUnresolved}/${totals.standaloneRefs} (${pct(totals.standaloneUnresolved, totals.standaloneRefs)}%)  via host: unresolved ${totals.hostUnresolved}/${totals.hostRefs} (${pct(totals.hostUnresolved, totals.hostRefs)}%)\n`);
