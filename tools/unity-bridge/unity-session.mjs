// A temporary Unity project with the bridge installed, and the editor that
// runs in it. The project is a copy of the language server's fixture
// urp-settings, in a folder whose name has spaces and letters outside ASCII.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const here = path.join(repoRoot, "tools", "unity-bridge");

export function unityExecutable() {
  const index = process.argv.indexOf("--unity");
  const unity = (index >= 0 ? process.argv[index + 1] : undefined) ?? process.env.UNITY_EXE;
  if (unity && fs.existsSync(unity)) return unity;
  console.error("give the Unity editor: --unity <path to Unity.exe> or UNITY_EXE");
  process.exit(2);
}

/** `--project <folder>` keeps the project there between runs, which saves importing the packages again. */
export function createProject(steps) {
  const index = process.argv.indexOf("--project");
  const project = index >= 0 ? path.resolve(process.argv[index + 1])
    : path.join(fs.mkdtempSync(path.join(os.tmpdir(), "unity-bridge-")), "브리지 시험 project");
  for (const folder of ["Assets", "Driver", "Library/ShaderIntelliSense"]) fs.rmSync(path.join(project, folder), { recursive: true, force: true });
  fs.cpSync(path.join(repoRoot, "libs/language-server/tests/fixtures/urp-settings"), project, { recursive: true });
  const manifestPath = path.join(project, "Packages", "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  manifest.dependencies["com.clerin.shader-intellisense"] = `file:${path.join(repoRoot, "unity-bridge").replaceAll("\\", "/")}`;
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  const editor = path.join(project, "Assets", "Editor");
  fs.mkdirSync(editor, { recursive: true });
  for (const file of ["BridgeDriver.cs", steps]) fs.copyFileSync(path.resolve(here, file), path.join(editor, path.basename(file)));
  return { project, temporary: index < 0 };
}

export class UnitySession {
  #requests = 0;

  constructor(unity, project) {
    this.project = project;
    this.log = path.join(project, "unity.log");
    // Without -nographics: the bridge reads what the graphics device and the cameras set.
    this.process = spawn(unity, ["-batchmode", "-projectPath", project, "-logFile", this.log], { stdio: "ignore" });
    this.exited = new Promise((resolve) => this.process.once("exit", (code) => resolve(code)));
  }

  /** Runs a step of BridgeSteps and gives its answer. The first one waits for the packages to be imported. */
  async step(step, argument = "", timeout = 900_000) {
    const folder = path.join(this.project, "Driver");
    const response = path.join(folder, "response.json");
    const id = ++this.#requests;
    fs.mkdirSync(folder, { recursive: true });
    fs.rmSync(response, { force: true });
    fs.writeFileSync(path.join(folder, "request.tmp"), JSON.stringify({ id, step, argument }));
    fs.renameSync(path.join(folder, "request.tmp"), path.join(folder, "request.json"));
    const until = Date.now() + timeout;
    while (!fs.existsSync(response)) {
      if (this.process.exitCode !== null) throw new Error(`Unity ended (exit ${this.process.exitCode}); see ${this.log}`);
      if (Date.now() > until) throw new Error(`the step ${step} did not end; see ${this.log}`);
      await delay(20);
    }
    const { result, error } = JSON.parse(fs.readFileSync(response, "utf8"));
    if (error) throw new Error(`${step}: ${error}`);
    return result;
  }

  async quit() {
    await this.step("Quit").catch(() => undefined);
    return this.exited;
  }

  kill() {
    this.process.kill();
    return this.exited;
  }
}

export async function until(condition, timeout = 10_000) {
  const end = Date.now() + timeout;
  for (;;) {
    const value = await condition();
    if (value) return value;
    if (Date.now() > end) return null;
    await delay(20);
  }
}
