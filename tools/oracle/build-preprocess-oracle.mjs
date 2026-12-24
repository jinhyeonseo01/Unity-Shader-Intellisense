#!/usr/bin/env node
// Converts Unity's raw preprocessed output (OracleExport.cs) into compact,
// committed oracle data: for every case, the set of source lines that survive
// preprocessing, per source file, and a hash of the program's text.
//
//   pnpm oracle:build [--raw <dir under OracleOutput>] [--out <path>]
//
// Input : tools/oracle/unity-project/OracleOutput/raw/{index.json, **/*.hlsl}
// Output: tools/checks/oracle/preprocess/oracle.json
// Rendering environments (EnvironmentOracle.cs):
//   --raw environment-raw --out tools/checks/oracle/preprocess/environment-oracle.json
//
// How active lines are recovered: with line directives kept, Unity emits
// `#line N "path"` whenever the output jumps; each following output line maps
// to path:N, N+1, ... Only non-blank output lines count as evidence that a
// source line is active (blank lines may stand for skipped/directive lines).

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { lex } from "../../libs/engine/src/lexer/lexer.ts";
import { SourceFile } from "../../libs/engine/src/text/source-file.ts";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const outputRoot = path.join(repoRoot, "tools", "oracle", "unity-project", "OracleOutput");
function argValue(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}
export const rawRoot = path.join(outputRoot, argValue("--raw", "raw"));
const outPath = path.resolve(repoRoot, argValue("--out", path.join("tools", "checks", "oracle", "preprocess", "oracle.json")));

// The packages Unity reports in oracle output; their file ids are
// `Packages/<name>/...`. check-oracle.mjs reads the same list.
export const ORACLE_PACKAGES = [
  "com.unity.render-pipelines.universal-config",
  "com.unity.render-pipelines.universal",
  "com.unity.render-pipelines.core",
];

// Unity reports include paths as project-relative "Packages/<name>/..." or as
// absolute paths into the package cache / editor built-in packages.
export function toFileId(rawPath) {
  const normalized = String(rawPath || "").replace(/\\/g, "/");
  for (const packageName of ORACLE_PACKAGES) {
    const marker = `${packageName}/`;
    const index = normalized.indexOf(marker);
    if (index >= 0) {
      let rest = normalized.slice(index + marker.length);
      // Package cache folders may carry a version/hash suffix: name@hash/...
      return `Packages/${packageName}/${rest}`;
    }
    const cacheMarker = `${packageName}@`;
    const cacheIndex = normalized.indexOf(cacheMarker);
    if (cacheIndex >= 0) {
      const afterAt = normalized.slice(cacheIndex + cacheMarker.length);
      const slash = afterAt.indexOf("/");
      return `Packages/${packageName}/${afterAt.slice(slash + 1)}`;
    }
  }
  return null;
}

export function extractActiveLines(code) {
  const byFile = new Map();
  let currentFile = null;
  let nextLine = 0;
  const lines = String(code || "").replace(/\r\n/g, "\n").split("\n");
  const lineDirective = /^\s*#\s*line\s+(\d+)(?:\s+"([^"]*)")?\s*$/;
  // Unity labels its initial keyword constants as shader source. They can
  // overlap a later #line range where the actual macro expands to nothing.
  // Only skip a complete generated block, never declarations in the body.
  let prefixEnd = 1;
  if (lineDirective.exec(lines[0])?.[2]?.endsWith(".shader")) {
    let end = 1;
    while (/^static const int \w+ = [01];$/.test(lines[end])) end++;
    if (lineDirective.test(lines[end])) prefixEnd = end;
  }
  for (let i = 0; i < lines.length; i++) {
    if (i > 0 && i < prefixEnd) continue;
    const text = lines[i];
    const match = lineDirective.exec(text);
    if (match) {
      nextLine = Number(match[1]);
      if (match[2] !== undefined) currentFile = toFileId(match[2]) ?? `?${match[2]}`;
      continue;
    }
    if (currentFile && text.trim().length > 0) {
      if (!byFile.has(currentFile)) byFile.set(currentFile, new Set());
      byFile.get(currentFile).add(nextLine);
    }
    nextLine += 1;
  }
  return byFile;
}

const hashOf = (text) => crypto.createHash("sha1").update(text).digest("hex").slice(0, 12);

/**
 * What the compiler gets of a preprocessed text, without its layout: spaces,
 * directives and the declarations of the keywords in front. Unity keeps
 * `#pragma warning`, which the analyzer drops, and declares fewer keywords that
 * are off, in another order, and dynamic ones in a cbuffer.
 */
export function programTokens(text) {
  const code = text.replace(/^[ \t]*#.*$/gm, "")
    .replace(/^(?:\s|\/\/.*|static const int \w+ = [01];|cbuffer UnityDynamicKeywords\s*\{[^}]*\};?)+/, "");
  return lex(new SourceFile("program", code)).filter(({ kind }) => kind !== "eof").map(({ text }) => text);
}

export const programHash = (text) => hashOf(programTokens(text).join("\n"));

export function toRanges(lineSet) {
  const sorted = [...lineSet].sort((a, b) => a - b);
  const out = [];
  let start = null;
  let prev = null;
  for (const n of sorted) {
    if (start === null) {
      start = n;
      prev = n;
    } else if (n === prev + 1) {
      prev = n;
    } else {
      out.push(start === prev ? `${start}` : `${start}-${prev}`);
      start = n;
      prev = n;
    }
  }
  if (start !== null) out.push(start === prev ? `${start}` : `${start}-${prev}`);
  return out.join(",");
}

export function fromRanges(text) {
  const out = new Set();
  for (const part of String(text || "").split(",").filter(Boolean)) {
    const [a, b] = part.split("-").map(Number);
    for (let n = a; n <= (Number.isFinite(b) ? b : a); n += 1) out.add(n);
  }
  return out;
}

function main() {
  const indexPath = path.join(rawRoot, "index.json");
  if (!fs.existsSync(indexPath)) {
    throw new Error(`raw oracle index not found: ${indexPath}. Run OracleExport in Unity first.`);
  }
  const index = JSON.parse(fs.readFileSync(indexPath, "utf8"));
  const sets = {};
  const cases = [];
  const unknownPaths = new Set();
  for (const entry of index.cases) {
    if (!entry.success) {
      cases.push({ ...pick(entry), success: false, messages: entry.messages, files: {} });
      continue;
    }
    const code = fs.readFileSync(path.join(rawRoot, entry.file), "utf8");
    const byFile = extractActiveLines(code);
    const files = {};
    for (const [fileId, lineSet] of [...byFile.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      if (fileId.startsWith("?")) {
        unknownPaths.add(fileId.slice(1));
        continue;
      }
      const ranges = toRanges(lineSet);
      const hash = hashOf(`${fileId}\n${ranges}`);
      sets[hash] = { fileId, ranges };
      files[fileId] = hash;
    }
    // Rendering environments are only compared by line: a vertex program for Vulkan has the fragment program in it.
    cases.push({ ...pick(entry), success: true, ...(entry.profileTokens ? {} : { program: programHash(code) }), files });
  }
  const output = {
    schema: 1,
    unityVersion: index.unityVersion,
    exportedAt: index.exportedAt,
    caseCount: cases.length,
    unknownPaths: [...unknownPaths].sort(),
    cases,
    sets,
  };
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(output)}\n`, "utf8");
  process.stdout.write(`[build-preprocess-oracle] cases=${cases.length} lineSets=${Object.keys(sets).length} unknownPaths=${unknownPaths.size} -> ${path.relative(repoRoot, outPath)}\n`);
}

function pick(entry) {
  return {
    shader: entry.shader,
    subshader: entry.subshader,
    pass: entry.pass,
    passName: entry.passName,
    stage: entry.stage,
    platform: entry.platform,
    profile: entry.profile,
    keywords: entry.keywords,
    ...(entry.profileTokens ? { profileTokens: entry.profileTokens } : {}),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`[build-preprocess-oracle] error: ${String(error?.stack ?? error)}\n`);
    process.exitCode = 1;
  }
}
