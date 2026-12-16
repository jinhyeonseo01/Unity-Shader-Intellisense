#!/usr/bin/env node
// Builds the rendering settings oracle: what Unity reads from the quality
// levels, URP Assets, renderers and graphics settings of the language
// server's fixture project libs/language-server/tests/fixtures/urp-settings.
//
//   pnpm oracle:rendering-settings --unity "<path to Unity.exe>"   (or UNITY_EXE)
//
// Runs RenderingSettingsOracle.Run in batch mode on a copy of the fixture,
// since Unity upgrades and rewrites the assets it opens, and writes Unity's
// values to libs/language-server/tests/fixtures/urp-settings.unity.json, which
// the server's tests compare its static reading with. Run it after a Unity
// update and after changing the fixture.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const fixture = path.join(repoRoot, "libs", "language-server", "tests", "fixtures", "urp-settings");
const oraclePath = `${fixture}.unity.json`;
const probe = path.join(repoRoot, "tools", "oracle", "rendering-settings", "RenderingSettingsOracle.cs");

const index = process.argv.indexOf("--unity");
const unity = (index >= 0 ? process.argv[index + 1] : undefined) ?? process.env.UNITY_EXE;
if (!unity || !fs.existsSync(unity)) {
  console.error("[oracle:rendering-settings] give the Unity editor: --unity <path to Unity.exe> or UNITY_EXE");
  process.exit(2);
}

const project = fs.mkdtempSync(path.join(os.tmpdir(), "rendering-settings-oracle-"));
fs.cpSync(fixture, project, { recursive: true });
fs.mkdirSync(path.join(project, "Assets", "Editor"), { recursive: true });
fs.copyFileSync(probe, path.join(project, "Assets", "Editor", path.basename(probe)));
const logPath = path.join(project, "unity.log");
const reportPath = path.join(project, "OracleOutput", "rendering-settings.json");
console.log(`[oracle:rendering-settings] running Unity on ${project} (a few minutes)`);

const run = spawnSync(unity, [
  "-batchmode", "-nographics", "-projectPath", project,
  "-executeMethod", "RenderingSettingsOracle.Run", "-quit", "-logFile", logPath,
], { stdio: "inherit" });
if (run.status !== 0 || !fs.existsSync(reportPath)) {
  console.error(`[oracle:rendering-settings] Unity failed (exit ${run.status}); see ${logPath}`);
  process.exit(1);
}

const levels = JSON.parse(fs.readFileSync(reportPath, "utf8"));
fs.writeFileSync(oraclePath, `${JSON.stringify(levels, null, 2)}\n`);
fs.rmSync(project, { recursive: true, force: true });
console.log(`[oracle:rendering-settings] ${levels.length} quality levels -> ${path.relative(repoRoot, oraclePath)}`);
