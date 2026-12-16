// Packs the built extension into out/<name>-<version>.vsix. Before packing it
// checks the file list against what the extension needs at run time, so a
// change that would leave out a file or add node_modules fails here.
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createVSIX, listFiles, PackageManager } from "@vscode/vsce";

const appDir = fileURLToPath(new URL("..", import.meta.url));
// vsce reads some files (the README) from the working folder whatever `cwd` says.
process.chdir(appDir);
const manifest = JSON.parse(readFileSync(path.join(appDir, "package.json"), "utf8"));

// The package.nls files hold the settings' text in the site's languages.
const EXPECTED_FILES = [
  "LICENSE",
  "README.md",
  "dist/extension.js",
  "dist/server.js",
  "dist/syntaxes/hlsl.tmLanguage.json",
  "dist/syntaxes/shaderlab.tmLanguage.json",
  "package.json",
  ...["", ".de", ".es", ".fr", ".ja", ".ko", ".pt-br", ".ru", ".zh-cn", ".zh-tw"].map((locale) => `package.nls${locale}.json`),
].sort();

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
