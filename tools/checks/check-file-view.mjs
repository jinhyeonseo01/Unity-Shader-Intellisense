#!/usr/bin/env node
// File view consistency: for every analyzed package
// file, the view built from its Index v6 unit (default profile) equals the
// view of a runtime analysis of the same units (PackageUnits, as the worker
// does). Then a file's colors and dimming do not change when the viewer
// switches between the two sources.
//
//   node --import ./tools/_lib/ts-register.mjs tools/checks/check-file-view.mjs [--index <dir>] [--filter <substring>] [--keywords K1,K2] [--profiles]
//
// `--keywords` analyzes the runtime side under those keywords instead of the
// default profile; a file they affect must then mismatch (shows the check can fail).
//
// `--profiles` also checks every single-keyword profile the
// index holds: for each keyword a file's units declare, the tokens of the
// index rows in that profile (its mask bit) equal the tokens of a runtime
// analysis under that keyword. Inactive-region tokens and package
// references read these rows, so they are exact only if this holds. (The
// index stores inactive ranges and spans of the default profile only.)
// It includes the default-profile check, so run either this or the plain one.
//
// Files are checked per analysis group (one pass unit, or one standalone
// file) in child processes (`tools/_lib/parallel-tasks.mjs`, `TASK_THREADS`);
// groups are independent and the results are joined in group order.
//
// Reads the built index (default: apps/site/public/generated/v6/<current root>);
// run `node tools/ensure-index.mjs` first after changing the analysis core.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isTaskWorker, runTasksInWorkers, serveTasks } from "../_lib/parallel-tasks.mjs";
import { currentIndexDir } from "../_lib/index-build.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const core = (rel) => import(pathToFileURL(path.join(repoRoot, "libs", "engine", "src", rel)).href);
const { IndexClient } = await core("index-client/index-client.ts");
const { unitKey } = await core("index-client/chunk.ts");
const { WorkspaceAnalyzer } = await core("unit/workspace-analyzer.ts");
const { PackageUnits } = await core("unit/package-units.ts");
const { fileViewFromIndexUnit, fileViewFromUnits } = await core("services/file-view.ts");
const { parseKeywordGroups } = await core("profile/build-profile.ts");
const { decodeMacroDeclarations } = await core("profile/macro-declarations.ts");

const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : null;
};
const indexDir = arg("--index") ?? currentIndexDir();
if (!indexDir) throw new Error("no index under apps/site/public/generated/v6 (run node tools/ensure-index.mjs)");
const filter = arg("--filter");
const keywords = (arg("--keywords") ?? "").split(",").filter(Boolean).sort();
const checkProfiles = process.argv.includes("--profiles");

const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(indexDir, rel), "utf8"));
const client = new IndexClient(async (rel) => readJson(rel));
const manifest = await client.manifest();

const tokenKey = (t) => `${t.line}:${t.col}:${t.length}:${t.type}:${t.modifiers}`;
const rangeKey = (r) => `${r.startLine}-${r.endLine}`;
const spanKey = (s) => `${s.startLine}:${s.startCol}-${s.endLine}:${s.endCol}:${s.macro}@${s.definition?.fileId}:${s.definition?.line}:${s.emptyBody}:${s.otherLines.join(",")}`;
const inactiveKeys = (view) => [...view.inactive.map(rangeKey), ...view.inactiveSpans.map(spanKey)];
const diff = (a, b) => {
  const sa = new Set(a);
  const sb = new Set(b);
  return { onlyA: a.filter((x) => !sb.has(x)), onlyB: b.filter((x) => !sa.has(x)) };
};

/**
 * Task `{ group, keyword: null }`: default-profile check of the group's files
 * (files sharing an analysis context), plus the keywords its units declare.
 * Task `{ group, keyword }`: that keyword's profile check of the same files.
 */
function createGroupChecker() {
  const packageFiles = new Set(manifest.files.map((f) => f.fileId));
  const declarations = decodeMacroDeclarations(readJson("macro-declarations.json"));
  const analyzer = new WorkspaceAnalyzer({
    declarations: () => declarations,
    exists: (fileId) => packageFiles.has(fileId),
    fetchSource: async (fileId) => {
      const p = path.join(indexDir, "sources", `${unitKey(fileId)}.txt`);
      return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : null;
    },
  });
  const units = new PackageUnits(analyzer, { maxEntries: 16 });
  const bitOf = new Map((manifest.profiles ?? []).map((p) => [p.id, p.bit]));

  return async ({ group, keyword }) => {
    const out = { tokens: 0, ranges: 0, spans: 0, profileChecks: 0, failures: [], declared: [] };
    if (keyword) {
      for (const e of group) {
        const indexed = fileViewFromIndexUnit(e.fileId, await client.unit(e.fileId, [bitOf.get(keyword)]));
        const runtime = fileViewFromUnits(await units.unitsFor(e.fileId, e.context, [keyword]), e.fileId);
        out.profileChecks += 1;
        const t = diff(indexed.tokens.map(tokenKey), runtime.tokens.map(tokenKey));
        if (t.onlyA.length || t.onlyB.length) {
          out.failures.push({ fileId: `${e.fileId} [${keyword}]`, context: e.context.kind, tokens: t, inactive: { onlyA: [], onlyB: [] } });
        }
      }
      return out;
    }
    for (const e of group) {
      const indexed = fileViewFromIndexUnit(e.fileId, await client.unit(e.fileId));
      const runtime = fileViewFromUnits(await units.unitsFor(e.fileId, e.context, keywords), e.fileId);
      out.tokens += indexed.tokens.length;
      out.ranges += indexed.inactive.length;
      out.spans += indexed.inactiveSpans.length;
      const t = diff(indexed.tokens.map(tokenKey), runtime.tokens.map(tokenKey));
      const r = diff(inactiveKeys(indexed), inactiveKeys(runtime));
      if (t.onlyA.length || t.onlyB.length || r.onlyA.length || r.onlyB.length) {
        out.failures.push({ fileId: e.fileId, context: e.context.kind, tokens: t, inactive: r });
      }
    }
    if (!checkProfiles) return out;
    const declared = new Set();
    for (const services of await units.unitsFor(group[0].fileId, group[0].context, [])) {
      for (const g of parseKeywordGroups(services.unit.result.pragmas)) {
        if (g.directive.startsWith("dynamic_branch")) continue; // never a profile of its own (generator)
        for (const o of g.options) if (o !== "_" && bitOf.has(o)) declared.add(o);
      }
    }
    out.declared = [...declared].sort();
    return out;
  };
}

if (isTaskWorker()) {
  serveTasks(createGroupChecker());
} else {
  const started = Date.now();
  const ANALYZED = new Set(["host", "own-passes", "standalone"]);
  const entries = [];
  for (const f of manifest.files) {
    if (filter && !f.fileId.includes(filter)) continue;
    const context = (await client.unit(f.fileId))?.context;
    if (!context || !ANALYZED.has(context.kind)) continue;
    entries.push({ fileId: f.fileId, context, group: context.kind === "host" ? `${context.shader}#${context.subShader}.${context.pass}` : f.fileId });
  }
  entries.sort((a, b) => a.group.localeCompare(b.group) || a.fileId.localeCompare(b.fileId));
  const groups = new Map();
  for (const e of entries) groups.set(e.group, [...(groups.get(e.group) ?? []), { fileId: e.fileId, context: e.context }]);

  // Default profile per group, then (with --profiles) one task per declared keyword
  // of each group. Mismatches are listed in that order (group, then keyword).
  const defaults = await runTasksInWorkers(import.meta.url, [...groups.values()].map((group) => ({ group, keyword: null })));
  const profileTasks = checkProfiles
    ? [...groups.values()].flatMap((group, i) => defaults[i].declared.map((keyword) => ({ group, keyword })))
    : [];
  const profiles = await runTasksInWorkers(import.meta.url, profileTasks);
  const results = [...defaults, ...profiles];
  const sum = (key) => results.reduce((n, r) => n + r[key], 0);
  const failures = results.flatMap((r) => r.failures);

  for (const f of failures.slice(0, 20)) {
    process.stderr.write(`[check-file-view] MISMATCH ${f.fileId} (${f.context})\n`);
    const show = (label, list) => list.length && process.stderr.write(`    ${label} (${list.length}): ${list.slice(0, 6).join(" ")}\n`);
    show("tokens only in index", f.tokens.onlyA);
    show("tokens only at runtime", f.tokens.onlyB);
    show("inactive only in index", f.inactive.onlyA);
    show("inactive only at runtime", f.inactive.onlyB);
  }
  const summary = `files=${entries.length} tokens=${sum("tokens")} inactiveRanges=${sum("ranges")} inactiveSpans=${sum("spans")}${checkProfiles ? ` profileChecks=${sum("profileChecks")}` : ""} mismatched=${failures.length} (${Date.now() - started}ms)`;
  if (failures.length) {
    process.stderr.write(`[check-file-view] FAIL ${summary}\n`);
    process.exit(1);
  }
  process.stdout.write(`[check-file-view] ok ${summary}\n`);
}
