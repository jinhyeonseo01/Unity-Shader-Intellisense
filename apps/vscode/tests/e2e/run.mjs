// Runs the e2e tests against the packed VSIX (scripts/package.mjs), not the
// source folder: it installs the VSIX into a fresh profile of the oldest VS Code
// the extension supports, as a user would, and runs dist/tests/e2e.js there
// with a copy of the fixture project open, which the tests may change. A file
// the VSIX lacks fails the tests here.
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { downloadAndUnzipVSCode, runTests, runVSCodeCommand } from "@vscode/test-electron";

const appDir = fileURLToPath(new URL("../..", import.meta.url));
const manifest = JSON.parse(readFileSync(path.join(appDir, "package.json"), "utf8"));
const extensionId = `${manifest.publisher}.${manifest.name}`;
const vsix = path.join(appDir, "out", `${manifest.name}-${manifest.version}.vsix`);
const version = manifest.engines.vscode.replace(/^\^/, "");
// VS Code builds are downloaded once and kept here.
const cachePath = path.join(appDir, ".vscode-test");

// On Windows the VS Code CLI runs through a shell, which splits unquoted paths at spaces.
const cliPath = (value) => (process.platform === "win32" && /\s/.test(value) ? `"${value}"` : value);

const profile = mkdtempSync(path.join(os.tmpdir(), "unity-shader-e2e-"));
const installDir = path.join(profile, "installed");
const emptyExtensionsDir = path.join(profile, "extensions");
const userDataDir = path.join(profile, "user-data");
const project = path.join(profile, "basic");
try {
  mkdirSync(emptyExtensionsDir);
  cpSync(path.join(appDir, "fixtures", "basic"), project, { recursive: true });
  const vscodeExecutablePath = await downloadAndUnzipVSCode({ version, cachePath });
  await runVSCodeCommand(
    ["--install-extension", cliPath(vsix), `--extensions-dir=${cliPath(installDir)}`, `--user-data-dir=${cliPath(userDataDir)}`],
    { version, cachePath },
  );
  const installed = readdirSync(installDir).find((name) => name.toLowerCase().startsWith(`${extensionId}-`));
  if (!installed) throw new Error(`${extensionId} was not installed into ${installDir}`);

  await runTests({
    vscodeExecutablePath,
    // The installed copy, loaded as the extension under test.
    extensionDevelopmentPath: path.join(installDir, installed),
    extensionTestsPath: path.join(appDir, "dist", "tests", "e2e.js"),
    launchArgs: [
      project,
      `--extensions-dir=${emptyExtensionsDir}`,
      `--user-data-dir=${userDataDir}`,
      // A fresh profile would otherwise open the folder in restricted mode, where
      // extensions that do not declare support for it stay off.
      "--disable-workspace-trust",
    ],
  });
} finally {
  rmSync(profile, { recursive: true, force: true });
}
