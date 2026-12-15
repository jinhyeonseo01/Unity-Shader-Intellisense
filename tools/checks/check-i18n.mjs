// Translation check. English is the complete source; every
// other locale may leave entries out (they fall back to English), so missing
// entries are counted, not failed. Fails on:
//   - a locale folder (apps/site/src/i18n/<code>/, help docs content/<code>/) that the
//     registry does not list, or a registry locale without apps/site/src/i18n/<code>/
//   - a key or doc that English does not have
//   - an empty value
//   - {placeholder} names that differ from English
//   - a help doc whose section/order differ from English, or with an empty
//     title/summary
//   - an /images/... path in a help doc that is not in apps/site/public/
import "../_lib/ts-register.mjs";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { LOCALES, FALLBACK_LOCALE_CODE } from "../../apps/site/src/lib/locale-codes.mjs";
import { resolveRepoRootFromTool } from "../_lib/tool-paths.mjs";

const repoRoot = resolveRepoRootFromTool(import.meta.url);
const I18N_DIR = path.join(repoRoot, "apps/site/src/i18n");
const DOCS_DIR = path.join(repoRoot, "apps/site/src/scripts/shader-ide/docs/content");
const PUBLIC_DIR = path.join(repoRoot, "apps", "site", "public");
const CODES = LOCALES.map((locale) => locale.code);
const errors = [];
const missingByLocale = new Map(CODES.map((code) => [code, 0]));

function listDirs(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
}

function checkFolders(label, dir, { required }) {
  const folders = new Set(listDirs(dir));
  if (required) for (const code of CODES) if (!folders.has(code)) errors.push(`${label}: no folder for ${code}`);
  for (const folder of folders) if (!CODES.includes(folder)) errors.push(`${label}: folder ${folder} is not a registry locale`);
}

const placeholders = (text) => [...String(text).matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map((m) => m[1]).sort().join(",");

/** Compares one locale's entry (a string, string list or nested record) with English. */
function compareEntry(where, own, en) {
  if (typeof en === "string") {
    if (typeof own !== "string") return void errors.push(`${where}: expected text`);
    if (!own.trim()) return void errors.push(`${where}: empty`);
    if (placeholders(own) !== placeholders(en)) {
      errors.push(`${where}: placeholders {${placeholders(own)}} but English has {${placeholders(en)}}`);
    }
    return;
  }
  if (Array.isArray(en)) {
    if (!Array.isArray(own) || own.length === 0) return void errors.push(`${where}: expected a non-empty list`);
    own.forEach((item, index) => compareEntry(`${where}[${index}]`, item, en[0]));
    return;
  }
  compareTable(where, own, en);
}

function compareTable(where, own, en, countMissing = null) {
  for (const key of Object.keys(own)) {
    if (!(key in en)) errors.push(`${where}: unknown key ${key}`);
    else compareEntry(`${where}.${key}`, own[key], en[key]);
  }
  if (countMissing) {
    const missing = Object.keys(en).filter((key) => !(key in own)).length;
    missingByLocale.set(countMissing, missingByLocale.get(countMissing) + missing);
  }
}

async function loadModule(code, name) {
  return import(pathToFileURL(path.join(I18N_DIR, code, `${name}.ts`)).href);
}

async function checkTextFiles() {
  checkFolders("apps/site/src/i18n", I18N_DIR, { required: true });
  const enUi = await loadModule(FALLBACK_LOCALE_CODE, "ui");
  const enSite = await loadModule(FALLBACK_LOCALE_CODE, "site");
  for (const code of CODES) {
    if (code === FALLBACK_LOCALE_CODE) continue;
    const ui = await loadModule(code, "ui");
    const site = await loadModule(code, "site");
    compareTable(`${code}/ui VIEWER_TEXT`, ui.VIEWER_TEXT, enUi.VIEWER_TEXT, code);
    compareTable(`${code}/ui GRAPH_TEXT`, ui.GRAPH_TEXT, enUi.GRAPH_TEXT, code);
    for (const [group, enGroup] of Object.entries(enSite.SITE_TEXT)) {
      compareTable(`${code}/site ${group}`, site.SITE_TEXT[group] ?? {}, enGroup, code);
    }
    for (const group of Object.keys(site.SITE_TEXT)) {
      if (!(group in enSite.SITE_TEXT)) errors.push(`${code}/site: unknown group ${group}`);
    }
  }
}

function readFrontMatter(file) {
  const source = fs.readFileSync(file, "utf8").replace(/^﻿/, "");
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(source);
  if (!match) return { data: null, body: source };
  const data = {};
  for (const line of match[1].split(/\r?\n/)) {
    const field = /^([a-zA-Z]+):\s*(.*)$/.exec(line);
    if (field) data[field[1]] = field[2].trim();
  }
  return { data, body: match[2] };
}

function checkHelpDocs() {
  // A locale without a docs folder shows every doc in English (git keeps no empty folder).
  checkFolders("help docs", DOCS_DIR, { required: false });
  const docsOf = (code) =>
    fs.existsSync(path.join(DOCS_DIR, code))
      ? fs.readdirSync(path.join(DOCS_DIR, code)).filter((name) => name.endsWith(".md"))
      : [];
  const enDocs = new Map(docsOf(FALLBACK_LOCALE_CODE).map((name) => [name, readFrontMatter(path.join(DOCS_DIR, FALLBACK_LOCALE_CODE, name)).data]));
  for (const code of CODES) {
    const names = docsOf(code);
    if (code !== FALLBACK_LOCALE_CODE) {
      missingByLocale.set(code, missingByLocale.get(code) + [...enDocs.keys()].filter((name) => !names.includes(name)).length);
    }
    for (const name of names) {
      const where = `help ${code}/${name}`;
      const { data, body } = readFrontMatter(path.join(DOCS_DIR, code, name));
      if (!data) {
        errors.push(`${where}: no front matter`);
        continue;
      }
      for (const field of ["title", "summary"]) if (!data[field]) errors.push(`${where}: empty ${field}`);
      const en = enDocs.get(name);
      if (!en) errors.push(`${where}: English has no ${name}`);
      else for (const field of ["section", "order"]) {
        if (data[field] !== en[field]) errors.push(`${where}: ${field} ${data[field]} but English has ${en[field]}`);
      }
      for (const [, image] of body.matchAll(/\]\((\/images\/[^)\s]+)\)/g)) {
        if (!fs.existsSync(path.join(PUBLIC_DIR, image))) errors.push(`${where}: missing image ${image}`);
      }
    }
  }
}

await checkTextFiles();
checkHelpDocs();

const missingSummary = CODES.filter((code) => code !== FALLBACK_LOCALE_CODE)
  .map((code) => `${code}=${missingByLocale.get(code)}`)
  .join(" ");
if (errors.length > 0) {
  for (const error of errors) console.error(`[check-i18n] ${error}`);
  console.error(`[check-i18n] failed: ${errors.length} problem(s); missing (English shown): ${missingSummary}`);
  process.exit(1);
}
console.log(`[check-i18n] ok locales=${CODES.length}; missing (English shown): ${missingSummary}`);
