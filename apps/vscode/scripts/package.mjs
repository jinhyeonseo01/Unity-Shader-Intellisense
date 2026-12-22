// Packs the built extension into out/<name>-<version>.vsix. Before packing it
// checks the file list against what the extension needs at run time, so a
// change that would leave out a file or add node_modules fails here, and that
// the client's text is translated.
import { copyFileSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createVSIX, listFiles, PackageManager } from "@vscode/vsce";

const appDir = fileURLToPath(new URL("..", import.meta.url));
// vsce reads some files (the README) from the working folder whatever `cwd` says.
process.chdir(appDir);
const manifest = JSON.parse(readFileSync(path.join(appDir, "package.json"), "utf8"));

// The site's languages other than English. The package.nls files hold the
// settings' text in each, the l10n bundles the text the client shows.
const LOCALES = ["de", "es", "fr", "ja", "ko", "pt-br", "ru", "zh-cn", "zh-tw"];
const EXPECTED_FILES = [
  "LICENSE",
  "README.md",
  "dist/extension.js",
  "dist/index-worker.js",
  "dist/server.js",
  "dist/syntaxes/hlsl.tmLanguage.json",
  "dist/syntaxes/shaderlab.tmLanguage.json",
  "media/view-container.svg",
  "package.json",
  "package.nls.json",
  ...LOCALES.map((locale) => `package.nls.${locale}.json`),
  ...LOCALES.map((locale) => `l10n/bundle.l10n.${locale}.json`),
].sort();

// Each bundle translates exactly the strings the client passes to l10n.t,
// which are their own English text.
const shown = new Set();
for (const file of readdirSync(path.join(appDir, "src"))) {
  const source = readFileSync(path.join(appDir, "src", file), "utf8");
  for (const [, literal] of source.matchAll(/l10n\.t\(\s*("(?:[^"\\]|\\.)*")/g)) shown.add(JSON.parse(literal));
}
for (const locale of LOCALES) {
  const bundle = Object.keys(JSON.parse(readFileSync(path.join(appDir, "l10n", `bundle.l10n.${locale}.json`), "utf8")));
  const missing = [...shown].filter((text) => !bundle.includes(text));
  const unused = bundle.filter((text) => !shown.has(text));
  if (missing.length > 0 || unused.length > 0) {
    console.error(`[package] l10n/bundle.l10n.${locale}.json: missing ${JSON.stringify(missing)}, unused ${JSON.stringify(unused)}`);
    process.exit(1);
  }
}

// The license is the repository's; vsce takes it only from the extension's folder.
copyFileSync(path.join(appDir, "../../LICENSE"), path.join(appDir, "LICENSE"));

const files = (await listFiles({ cwd: appDir, packageManager: PackageManager.None }))
  .map((file) => file.replaceAll("\\", "/"))
  .sort();
if (files.join("\n") !== EXPECTED_FILES.join("\n")) {
  console.error(`[package] the VSIX would hold:\n  ${files.join("\n  ")}\nexpected:\n  ${EXPECTED_FILES.join("\n  ")}`);
  process.exit(1);
}

mkdirSync(path.join(appDir, "out"), { recursive: true });
await createVSIX({
  cwd: appDir,
  packagePath: path.join(appDir, "out", `${manifest.name}-${manifest.version}.vsix`),
  dependencies: false,
});
