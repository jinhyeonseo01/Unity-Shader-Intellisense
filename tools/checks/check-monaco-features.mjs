// Guards the Monaco entry the viewer loads.
//
// verify never opens the editor in a browser, so a Monaco entry that quietly
// leaves out an editor feature passes every other check. That is how the first
// 0.58 port lost document semantic tokens (the analyzer's highlighting and the
// dimming of inactive code): `features/register.all` does not pull them in.
//
// This check reads the entry and worker specifiers from monaco-loader.ts,
// resolves them in node_modules, walks the entry's static relative imports and
// asserts that the editor contributions behind the viewer's providers are
// reachable. It reads files only; no bundler, no browser.
//
//   node tools/checks/check-monaco-features.mjs [--entry <specifier>]
//
// `--entry` overrides the loader's entry, e.g. to confirm the check fails on
// `monaco-editor/features/register.all`.
import fs from "node:fs";
import path from "node:path";
import { resolveRepoRootFromTool } from "../_lib/tool-paths.mjs";

const TAG = "[check-monaco-features]";
const LOADER_PATH = "apps/site/src/scripts/shared/monaco/monaco-loader.ts";
const PACKAGE_NAME = "monaco-editor";

// Editor contributions, relative to monaco-editor/esm/vs, that carry what the
// viewer registers or calls (see apps/site/src/scripts/shader-ide).
const REQUIRED_MODULES = [
  ["editor/contrib/semanticTokens/browser/documentSemanticTokens.js", "registerDocumentSemanticTokensProvider"],
  ["editor/contrib/hover/browser/hoverContribution.js", "registerHoverProvider"],
  ["editor/contrib/suggest/browser/suggestController.js", "registerCompletionItemProvider, triggerSuggest"],
  ["editor/contrib/parameterHints/browser/parameterHints.js", "registerSignatureHelpProvider"],
  ["editor/contrib/gotoSymbol/browser/goToCommands.js", "registerDefinitionProvider, registerReferenceProvider"],
  ["editor/standalone/browser/quickAccess/standaloneGotoSymbolQuickAccess.js", "registerDocumentSymbolProvider"],
  ["editor/contrib/tokenization/browser/tokenization.js", "editor.action.forceRetokenize"],
  ["editor/contrib/find/browser/findController.js", "find widget"],
  ["editor/contrib/folding/browser/folding.js", "folding"],
];

// Static `import ... from '...'`, `import '...'` and `export ... from '...'`.
// Dynamic import() is left out: contributions register through static imports.
const STATIC_IMPORT_PATTERN = /(?:^|[;\n])\s*(?:import|export)\s*(?:[^'";]*?\sfrom\s*)?['"]([^'"]+)['"]/g;

function fail(message) {
  process.stderr.write(`${TAG} ${message}\n`);
  process.exitCode = 1;
}

function readLoaderSpecifiers(repoRoot) {
  const source = fs.readFileSync(path.join(repoRoot, LOADER_PATH), "utf8");
  const entry = source.match(/\bimport\(\s*["']([^"']+)["']\s*\)/)?.[1];
  const worker = source.match(/\bfrom\s+["']([^"']+\?worker)["']/)?.[1];
  return { entry, worker };
}

// The package's exports: "." -> esm/vs/index.js, "./*" -> esm/vs/*.js.
function resolveSpecifier(packageRoot, specifier) {
  const bare = specifier.replace(/\?.*$/, "");
  if (bare === PACKAGE_NAME) return path.join(packageRoot, "esm/vs/index.js");
  if (!bare.startsWith(`${PACKAGE_NAME}/`)) return null;
  const subpath = bare.slice(PACKAGE_NAME.length + 1).replace(/\.js$/, "");
  return path.join(packageRoot, "esm/vs", `${subpath}.js`);
}

function collectReachable(entryFile) {
  const seen = new Set();
  const stack = [entryFile];
  while (stack.length > 0) {
    const file = stack.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    let source;
    try {
      source = fs.readFileSync(file, "utf8");
    } catch {
      continue;
    }
    for (const match of source.matchAll(STATIC_IMPORT_PATTERN)) {
      const specifier = match[1];
      if (!specifier.startsWith(".") || !specifier.endsWith(".js")) continue;
      stack.push(path.resolve(path.dirname(file), specifier));
    }
  }
  return seen;
}

function main() {
  const repoRoot = resolveRepoRootFromTool(import.meta.url);
  const packageRoot = path.join(repoRoot, "apps", "site", "node_modules", PACKAGE_NAME);
  const version = JSON.parse(fs.readFileSync(path.join(packageRoot, "package.json"), "utf8")).version;

  const loader = readLoaderSpecifiers(repoRoot);
  const entryFlag = process.argv.indexOf("--entry");
  const entry = entryFlag >= 0 ? process.argv[entryFlag + 1] : loader.entry;
  if (!entry) return fail(`no import("...") entry found in ${LOADER_PATH}`);
  if (!loader.worker) return fail(`no "...?worker" import found in ${LOADER_PATH}`);

  const entryFile = resolveSpecifier(packageRoot, entry);
  if (!entryFile || !fs.existsSync(entryFile)) return fail(`entry "${entry}" does not resolve in ${PACKAGE_NAME}@${version}`);
  const workerFile = resolveSpecifier(packageRoot, loader.worker);
  if (!workerFile || !fs.existsSync(workerFile)) return fail(`worker "${loader.worker}" does not resolve in ${PACKAGE_NAME}@${version}`);

  const reachable = collectReachable(entryFile);
  const missing = REQUIRED_MODULES.filter(([modulePath]) => !reachable.has(path.join(packageRoot, "esm/vs", modulePath)));
  if (missing.length > 0) {
    fail(`entry "${entry}" (${PACKAGE_NAME}@${version}) does not load editor features the viewer uses:`);
    for (const [modulePath, usedFor] of missing) process.stderr.write(` - ${modulePath} (${usedFor})\n`);
    return;
  }

  process.stdout.write(`${TAG} ok ${PACKAGE_NAME}@${version} entry="${entry}" modules=${reachable.size} required=${REQUIRED_MODULES.length}\n`);
}

try {
  main();
} catch (error) {
  fail(`error: ${String(error?.stack ?? error)}`);
}
