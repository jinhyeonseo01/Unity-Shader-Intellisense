#!/usr/bin/env node
// Builds the ShaderLab oracle: what Unity reads from the ShaderLab of every
// package .shader and of the probes in tools/checks/oracle/shaderlab/probes.
//
//   pnpm oracle:shaderlab --unity "<path to Unity.exe>"   (or UNITY_EXE)
//
// Copies the probes into the oracle project's Assets/ShaderLabCheck, runs
// ShaderLabOracle.Run in batch mode, then removes the folder and restores the
// settings asset Unity rewrites. Writes tools/checks/oracle/shaderlab/oracle.json,
// which `pnpm check:shaderlab-oracle` compares the parser with. Run it after a
// Unity update (docs/guides/UNITY_PACKAGE_UPDATE.md) and after changing a probe.

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const projectDir = path.join(repoRoot, "tools", "oracle", "unity-project");
const checkDir = path.join(projectDir, "Assets", "ShaderLabCheck");
const probesDir = path.join(repoRoot, "tools", "checks", "oracle", "shaderlab", "probes");
const reportPath = path.join(projectDir, "OracleOutput", "shaderlab.json");
const logPath = path.join(projectDir, "OracleOutput", "shaderlab.log");
const oraclePath = path.join(repoRoot, "tools", "checks", "oracle", "shaderlab", "oracle.json");
const settingsAsset = "tools/oracle/unity-project/Assets/UniversalRenderPipelineGlobalSettings.asset";

const index = process.argv.indexOf("--unity");
const unity = (index >= 0 ? process.argv[index + 1] : undefined) ?? process.env.UNITY_EXE;
if (!unity || !fs.existsSync(unity)) {
  console.error("[oracle:shaderlab] give the Unity editor: --unity <path to Unity.exe> or UNITY_EXE");
  process.exit(2);
}

function removeCheckFolder() {
  fs.rmSync(checkDir, { recursive: true, force: true });
  fs.rmSync(`${checkDir}.meta`, { force: true });
}

removeCheckFolder();
fs.mkdirSync(checkDir, { recursive: true });
const probes = fs.readdirSync(probesDir).filter((name) => name.endsWith(".shader"));
for (const name of probes) fs.copyFileSync(path.join(probesDir, name), path.join(checkDir, name));
console.log(`[oracle:shaderlab] ${probes.length} probes written; running Unity (a few minutes)`);

fs.rmSync(reportPath, { force: true });
const run = spawnSync(unity, [
  "-batchmode", "-nographics", "-projectPath", projectDir,
  "-executeMethod", "ShaderLabOracle.Run", "-quit", "-logFile", logPath,
], { stdio: "inherit" });
removeCheckFolder();
spawnSync("git", ["checkout", "--", settingsAsset], { cwd: repoRoot, stdio: "inherit" });

if (run.status !== 0 || !fs.existsSync(reportPath)) {
  console.error(`[oracle:shaderlab] Unity failed (exit ${run.status}); see ${path.relative(repoRoot, logPath)}`);
  process.exit(1);
}

// Unity's asset paths, as repository paths: package files are in Packages/
// under the same names, probes in the probes folder.
const repoPath = (assetPath) =>
  assetPath.startsWith("Assets/ShaderLabCheck/")
    ? path.posix.join("tools/checks/oracle/shaderlab/probes", assetPath.slice("Assets/ShaderLabCheck/".length))
    : assetPath;
const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
// Packages/ keeps the shader sources of the packages, not their Editor and Tests folders.
const shaders = report.shaders
  .map(({ path: assetPath, ...shader }) => ({ file: repoPath(assetPath), ...shader }))
  .filter((shader) => fs.existsSync(path.join(repoRoot, shader.file)));
const exported = new Set(shaders.map((shader) => shader.file));
const missing = [];
const walk = (dir) => {
  for (const entry of fs.readdirSync(path.join(repoRoot, dir), { withFileTypes: true })) {
    const file = path.posix.join(dir, entry.name);
    if (entry.isDirectory()) walk(file);
    else if (entry.name.endsWith(".shader") && !exported.has(file)) missing.push(file);
  }
};
walk("Packages");
if (missing.length > 0) {
  console.error(`[oracle:shaderlab] Unity exported no result for:\n${missing.map((file) => `  ${file}\n`).join("")}`);
  process.exit(1);
}
fs.writeFileSync(oraclePath, `${JSON.stringify({ unityVersion: report.unityVersion, shaders }, null, 1)}\n`);
console.log(`[oracle:shaderlab] ${shaders.length} shaders -> ${path.relative(repoRoot, oraclePath)}`);
