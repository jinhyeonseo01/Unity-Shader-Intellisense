#!/usr/bin/env node
// Lists the macro names the shader sources test but never define or declare:
// the names Unity has to inject (platform, stage, compiler, settings, engine
// keywords), plus dead or misspelled names. Results: docs/reviews/unity-injected-defines-2026-12-01.md.
//
//   node tools/oracle/scan-injected-defines.mjs [--json <out>] [--names <out>]
//
// Input : Packages/** (.hlsl .hlsli .cginc .shader .compute)
// Output: a summary on stdout; with --json, every candidate with its use count
//         per package and sample locations (default:
//         tools/oracle/unity-project/OracleOutput/injected-scan.json, ignored by git);
//         with --names, every tested name one per line, the probe list the Unity
//         side reads (DefineProbe.cs; default OracleOutput/probe-names.txt).
//
// Rules
//   tested   : identifiers in #if / #elif expressions (except `defined`) and the
//              name of #ifdef / #ifndef
//   defined  : #define NAME anywhere in the corpus
//   declared : keywords of #pragma multi_compile* / shader_feature* / dynamic_branch*
//              (Unity shortcuts such as multi_compile_fog are listed apart)
//   candidate: tested and neither defined nor declared

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const packagesRoot = path.join(repoRoot, "Packages");
const EXTENSIONS = new Set([".hlsl", ".hlsli", ".cginc", ".shader", ".compute"]);
const PACKAGE_ALIASES = {
  "com.unity.render-pipelines.core": "CORE",
  "com.unity.render-pipelines.universal": "URP",
  "com.unity.render-pipelines.universal-config": "URP_CONFIG",
  "unity-builtin-cgincludes": "BUILTIN",
};

const KEYWORD_PRAGMA = /^(multi_compile|shader_feature|dynamic_branch)(_local)?(_(vertex|fragment|hull|domain|geometry|raytracing|compute))?$/;

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(abs, out);
    else if (EXTENSIONS.has(path.extname(entry.name).toLowerCase())) out.push(abs);
  }
  return out;
}

// Logical lines: line continuations joined, comments removed. Keeps the first
// physical line number of each logical line.
function logicalLines(text) {
  const src = text.replace(/\r\n?/g, "\n").replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
  const physical = src.split("\n");
  const out = [];
  for (let i = 0; i < physical.length; i += 1) {
    const start = i + 1;
    let line = physical[i];
    while (line.endsWith("\\") && i + 1 < physical.length) {
      line = `${line.slice(0, -1)} ${physical[++i]}`;
    }
    out.push({ line: start, text: line.replace(/\/\/.*$/, "") });
  }
  return out;
}

export function scanCorpus(root = packagesRoot) {
  const tested = new Map(); // name -> { byPackage: {pkg: count}, files: Set, samples: [] }
  const defined = new Map(); // name -> Set(fileId)
  const declared = new Map(); // name -> Set(pragma directive)
  const shortcuts = new Map(); // directive -> Set(fileId)
  const files = walk(root);
  for (const abs of files) {
    const rel = path.relative(root, abs).replace(/\\/g, "/");
    const pkgDir = rel.split("/")[0];
    const pkg = PACKAGE_ALIASES[pkgDir] ?? pkgDir;
    const fileId = pkg === "BUILTIN" ? `<BUILTIN>/${rel.slice(pkgDir.length + 1)}` : `Packages/${rel}`;
    for (const { line, text } of logicalLines(fs.readFileSync(abs, "utf8"))) {
      const m = /^\s*#\s*(\w+)\s*(.*)$/.exec(text);
      if (!m) continue;
      const [, directive, rest] = m;
      if (directive === "define") {
        const name = /^([A-Za-z_]\w*)/.exec(rest)?.[1];
        if (name) addSet(defined, name, fileId);
      } else if (directive === "pragma") {
        const words = rest.trim().split(/\s+/).filter(Boolean);
        const head = words[0] ?? "";
        if (KEYWORD_PRAGMA.test(head)) {
          for (const word of words.slice(1)) {
            if (/^_+$/.test(word) || !/^[A-Za-z_]\w*$/.test(word)) continue;
            addSet(declared, word, head);
          }
        } else if (/^(multi_compile|shader_feature)/.test(head)) {
          addSet(shortcuts, head, fileId);
        }
      } else if (directive === "ifdef" || directive === "ifndef") {
        const name = /^([A-Za-z_]\w*)/.exec(rest.trim())?.[1];
        if (name) addTested(tested, name, pkg, fileId, line, text.trim());
      } else if (directive === "if" || directive === "elif") {
        for (const name of rest.match(/[A-Za-z_]\w*/g) ?? []) {
          if (name === "defined") continue;
          addTested(tested, name, pkg, fileId, line, text.trim());
        }
      }
    }
  }
  const candidates = [];
  for (const [name, info] of tested) {
    if (defined.has(name) || declared.has(name)) continue;
    candidates.push({
      name,
      uses: info.uses,
      fileCount: info.files.size,
      byPackage: info.byPackage,
      samples: info.samples,
    });
  }
  candidates.sort((a, b) => a.name.localeCompare(b.name));
  return { fileCount: files.length, tested, defined, declared, shortcuts, candidates };
}

function addSet(map, key, value) {
  if (!map.has(key)) map.set(key, new Set());
  map.get(key).add(value);
}

function addTested(map, name, pkg, fileId, line, text) {
  if (!map.has(name)) map.set(name, { uses: 0, files: new Set(), byPackage: {}, samples: [] });
  const info = map.get(name);
  info.uses += 1;
  info.byPackage[pkg] = (info.byPackage[pkg] ?? 0) + 1;
  if (!info.files.has(fileId) && info.samples.length < 3) info.samples.push(`${fileId}:${line}  ${text.slice(0, 120)}`);
  info.files.add(fileId);
}

function main() {
  const args = process.argv.slice(2);
  const jsonIndex = args.indexOf("--json");
  const outPath = jsonIndex >= 0 && args[jsonIndex + 1]
    ? path.resolve(args[jsonIndex + 1])
    : path.join(repoRoot, "tools", "oracle", "unity-project", "OracleOutput", "injected-scan.json");
  const scan = scanCorpus();
  const output = {
    files: scan.fileCount,
    shortcuts: Object.fromEntries([...scan.shortcuts].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, v.size])),
    candidates: scan.candidates,
  };
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(output, null, 2)}\n`, "utf8");
  const namesIndex = args.indexOf("--names");
  const namesPath = namesIndex >= 0 && args[namesIndex + 1]
    ? path.resolve(args[namesIndex + 1])
    : path.join(path.dirname(outPath), "probe-names.txt");
  fs.writeFileSync(namesPath, `${[...scan.tested.keys()].sort().join("\n")}\n`, "utf8");
  process.stdout.write(`[scan-injected-defines] files=${scan.fileCount} tested=${scan.tested.size} defined=${scan.defined.size} declared=${scan.declared.size} candidates=${scan.candidates.length} -> ${path.relative(repoRoot, outPath)}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
