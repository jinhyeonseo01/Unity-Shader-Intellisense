// Every package in a package.json of the workspace is used: imported somewhere in the code, or
// listed below with how it is used without an import, so packages nothing
// uses any more do not stay behind unnoticed.
import fs from "node:fs/promises";
import path from "node:path";
import { resolveRepoRootFromTool } from "../_lib/tool-paths.mjs";

const repoRoot = resolveRepoRootFromTool(import.meta.url);

// Used through a command, a config string or type definitions, not an import.
const USED_WITHOUT_IMPORT = {
  "@astrojs/check": "`astro check` (pnpm check)",
  typescript: "`tsc` and `astro check`",
  "@types/node": "Node type definitions",
  "@types/sanitize-html": "types for sanitize-html",
  "@types/vscode": "types of the `vscode` module VS Code gives extensions",
  ovsx: "`ovsx publish` in .github/workflows/release-vscode.yml",
};

// Each workspace package with the code that imports its dependencies.
const PACKAGES = [
  { dir: ".", scan: ["tools"] },
  { dir: "apps/site", scan: ["apps/site/src", "apps/site/tests", "apps/site/astro.config.mjs"] },
  { dir: "apps/vscode", scan: ["apps/vscode/src", "apps/vscode/webview", "apps/vscode/tests", "apps/vscode/scripts"] },
  { dir: "libs/engine", scan: ["libs/engine/src", "libs/engine/tests"] },
  { dir: "libs/include-graph", scan: ["libs/include-graph/src"] },
  { dir: "libs/language-server", scan: ["libs/language-server/src", "libs/language-server/tests"] },
];
const EXTENSIONS = new Set([".ts", ".tsx", ".mts", ".js", ".mjs", ".cjs", ".astro", ".css"]);
const SKIP_DIRS = new Set(["node_modules", "dist", ".astro", "unity-project"]);

async function collectFiles(target, out) {
  const full = path.join(repoRoot, target);
  const stat = await fs.stat(full).catch(() => null);
  if (!stat) return;
  if (stat.isFile()) {
    if (EXTENSIONS.has(path.extname(full))) out.push(full);
    return;
  }
  for (const entry of await fs.readdir(full, { withFileTypes: true })) {
    if (entry.isDirectory() && SKIP_DIRS.has(entry.name)) continue;
    await collectFiles(path.join(target, entry.name), out);
  }
}

// `from "x"`, `import "x"`, `import("x")`, `require("x")`, CSS `@import "x"`.
const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*|@import\s+)["']([^"'./][^"']*)["']/g;

function packageName(specifier) {
  if (specifier.startsWith("node:")) return null;
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

const problems = [];
const allDeclared = new Set();
let fileCount = 0;
for (const { dir, scan } of PACKAGES) {
  const pkg = JSON.parse(await fs.readFile(path.join(repoRoot, dir, "package.json"), "utf8"));
  const declared = [...Object.keys(pkg.dependencies || {}), ...Object.keys(pkg.devDependencies || {})];
  for (const name of declared) allDeclared.add(name);

  const files = [];
  for (const target of scan) await collectFiles(target, files);
  fileCount += files.length;
  const imported = new Set();
  for (const file of files) {
    const source = await fs.readFile(file, "utf8");
    for (const match of source.matchAll(SPECIFIER)) {
      const name = packageName(match[1]);
      if (name) imported.add(name);
    }
  }
  for (const name of declared) {
    if (!imported.has(name) && !(name in USED_WITHOUT_IMPORT)) {
      problems.push(`${name}: declared in ${path.join(dir, "package.json")} but never imported there (remove it, or add it to USED_WITHOUT_IMPORT with how it is used)`);
    }
  }
}
for (const name of Object.keys(USED_WITHOUT_IMPORT)) {
  if (!allDeclared.has(name)) problems.push(`${name}: listed in USED_WITHOUT_IMPORT but in no package.json`);
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`[check-unused-dependencies] ${problem}`);
  process.exit(1);
}
console.log(`[check-unused-dependencies] ok packages=${allDeclared.size} files=${fileCount}`);
