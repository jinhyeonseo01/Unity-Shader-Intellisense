// The installed Unity editor and the batch runs of the tools that ask it for
// answers (tools/oracle, tools/unity-bridge).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { resolveRepoRootFromTool } from "./tool-paths.mjs";

const repoRoot = resolveRepoRootFromTool(import.meta.url);
const ORACLE_PROJECT = "tools/oracle/unity-project";

/** The editor from `--unity <path>` or UNITY_EXE; ends the process when there is none. */
export function unityExecutable(tag) {
  const index = process.argv.indexOf("--unity");
  const unity = (index >= 0 ? process.argv[index + 1] : undefined) ?? process.env.UNITY_EXE;
  if (unity && fs.existsSync(unity)) return unity;
  console.error(`[${tag}] give the Unity editor: --unity <path to Unity.exe> or UNITY_EXE`);
  process.exit(2);
}

const methodArguments = (project, method, logPath, options) => ["-batchmode", ...options, "-projectPath", project, "-executeMethod", method, "-logFile", logPath];

/** Runs a static editor method in batch mode and gives Unity's exit code. */
function runMethod(unity, project, method, logPath, options) {
  return spawnSync(unity, methodArguments(project, method, logPath, options), { stdio: "inherit" }).status;
}

function fail(tag, status, logPath) {
  console.error(`[${tag}] Unity failed (exit ${status}); see ${logPath}`);
  process.exit(1);
}

/** The URP version of the sources in Packages/. */
export function packagedUrpVersion() {
  return JSON.parse(fs.readFileSync(path.join(repoRoot, "Packages", "com.unity.render-pipelines.universal", "package.json"), "utf8")).version;
}

/** A Unity project in a temporary folder. It stays there when Unity fails, for its log. */
export function createTemporaryProject(tag, unity) {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), `${tag.split(":").pop()}-oracle-`));
  const at = (...names) => path.join(project, ...names);
  return {
    at,
    write(file, text) {
      fs.mkdirSync(path.dirname(at(file)), { recursive: true });
      fs.writeFileSync(at(file), text);
    },
    /** Puts a C# script of tools/oracle in Assets/Editor. */
    addEditorScript(script) {
      this.write(`Assets/Editor/${path.basename(script)}`, fs.readFileSync(path.join(repoRoot, script), "utf8"));
    },
    /** Runs the method, and ends the process when Unity fails. Gives the log's path. */
    run(method, options = ["-quit"]) {
      const logPath = at(`${method}.log`);
      console.log(`[${tag}] ${method}: running Unity on ${project} (a few minutes)`);
      const status = runMethod(unity, project, method, logPath, options);
      if (status !== 0) fail(tag, status, logPath);
      return logPath;
    },
    /** Like `run`, beside others. */
    async start(method, options = ["-quit"]) {
      const logPath = at(`${method}.log`);
      console.log(`[${tag}] ${method}: running Unity on ${project} (a few minutes)`);
      const [status] = await once(spawn(unity, methodArguments(project, method, logPath, options), { stdio: "inherit" }), "exit");
      if (status !== 0) fail(tag, status, logPath);
    },
    output: (name) => JSON.parse(fs.readFileSync(at("OracleOutput", `${name}.json`), "utf8")),
    // Processes that Unity started hold the folder for a moment after it ends.
    remove: () => fs.rmSync(project, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }),
  };
}

/**
 * Runs a method of the oracle project on files that `write(folder)` puts into
 * `Assets/<folder>`, and gives the report OracleOutput/<report>.json. The folder
 * and Unity's change to the settings asset are gone afterwards.
 */
export function runInOracleProject(tag, unity, { folder, method, report, write, options = ["-nographics"] }) {
  const project = path.join(repoRoot, ORACLE_PROJECT);
  const checkDir = path.join(project, "Assets", folder);
  const reportPath = path.join(project, "OracleOutput", `${report}.json`);
  const logPath = path.join(project, "OracleOutput", `${report}.log`);
  const removeFolder = () => {
    fs.rmSync(checkDir, { recursive: true, force: true });
    fs.rmSync(`${checkDir}.meta`, { force: true });
  };
  removeFolder();
  fs.mkdirSync(checkDir, { recursive: true });
  console.log(`[${tag}] ${write(checkDir)}; running Unity (a few minutes)`);
  fs.rmSync(reportPath, { force: true });
  const status = runMethod(unity, project, method, logPath, [...options, "-quit"]);
  removeFolder();
  spawnSync("git", ["checkout", "--", `${ORACLE_PROJECT}/Assets/UniversalRenderPipelineGlobalSettings.asset`], { cwd: repoRoot, stdio: "inherit" });
  if (status !== 0 || !fs.existsSync(reportPath)) fail(tag, status, path.relative(repoRoot, logPath));
  return JSON.parse(fs.readFileSync(reportPath, "utf8"));
}
