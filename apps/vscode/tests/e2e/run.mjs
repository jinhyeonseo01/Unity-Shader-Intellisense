// Runs the e2e tests against the packed VSIX (scripts/package.mjs), not the
// source folder: it installs the VSIX into a fresh profile of the oldest VS Code
// the extension supports, as a user would, and runs dist/tests/e2e.js there
// with a copy of the fixture project open, which the tests may change. A file
// the VSIX lacks fails the tests here. Two more windows then check what one
// leaves for the next (reopened.test.ts), and a last one a folder outside a
// project beside the project (folders.test.ts). With names of test files
// (`dashboard symbols`) only those run, in the windows they need.
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
const PLAIN_WINDOW_LIMIT_MS = 90_000;

const testFiles = readdirSync(path.join(appDir, "tests", "e2e")).filter((name) => name.endsWith(".test.ts")).map((name) => name.slice(0, -".test.ts".length));
const chosen = process.argv.slice(2);
const unknown = chosen.filter((name) => !testFiles.includes(name));
if (unknown.length > 0) {
  console.error(`[e2e] no test file ${unknown.join(", ")}; there are ${testFiles.join(", ")}`);
  process.exit(1);
}
const runs = (name) => chosen.length === 0 || chosen.includes(name);
// Those of the window that VS Code runs as a test.
const inTestWindow = chosen.filter((name) => name !== "reopened" && name !== "folders");

// On Windows the VS Code CLI runs through a shell, which splits unquoted paths at spaces.
const cliPath = (value) => (process.platform === "win32" && /\s/.test(value) ? `"${value}"` : value);

/**
 * Runs the tests of reopened.test.ts in a window that keeps its state. VS Code
 * keeps all storage in memory while it runs a tests path, so here a small
 * extension of its own runs them, writes what they print and quits.
 */
async function runPlainWindow(executable, args, name) {
  const driver = path.join(profile, `driver-${name}`);
  const log = path.join(profile, `${name}.log`);
  mkdirSync(driver, { recursive: true });
  writeFileSync(path.join(driver, "package.json"), JSON.stringify({
    name: "e2e-driver", publisher: "test", version: "0.0.1", engines: manifest.engines, main: "./main.js", activationEvents: ["onStartupFinished"],
  }));
  writeFileSync(path.join(driver, "main.js"), `
    const { appendFileSync } = require("node:fs");
    const print = (...values) => appendFileSync(${JSON.stringify(log)}, values.join(" ") + "\\n");
    exports.activate = () => {
      // The methods of VS Code's own console cannot be replaced one by one.
      globalThis.console = { ...console, log: print, error: print };
      require(${JSON.stringify(path.join(appDir, "dist", "tests", "e2e-reopened.js"))}).run()
        .then(() => print("[e2e] window passed"), (error) => print(error.stack))
        .then(() => require("vscode").commands.executeCommand("workbench.action.quit"));
    };
  `);
  const window = spawn(executable, [...args, `--extensionDevelopmentPath=${driver}`],
    { env: { ...process.env, UNITY_SHADER_E2E_WINDOW: name }, stdio: "ignore" });
  const timer = setTimeout(() => window.kill(), PLAIN_WINDOW_LIMIT_MS);
  await new Promise((resolve, reject) => window.once("exit", resolve).once("error", reject));
  clearTimeout(timer);
  const printed = existsSync(log) ? readFileSync(log, "utf8") : "";
  console.log(printed);
  if (!printed.includes("[e2e] window passed")) throw new Error(`The ${name} window's tests failed or did not end`);
}

// Between the windows the project gets URP with its settings and loses the
// material the first one chose. Each asset gets a .meta, as Unity would write:
// only then can the index tell that a material is gone.
function changeWhileClosed() {
  const settings = fileURLToPath(new URL("../../../../libs/language-server/tests/fixtures/urp-settings", import.meta.url));
  cpSync(path.join(settings, "Assets"), path.join(project, "Assets"), { recursive: true });
  for (const name of ["GraphicsSettings.asset", "QualitySettings.asset"]) {
    cpSync(path.join(settings, "ProjectSettings", name), path.join(project, "ProjectSettings", name));
  }
  const lockFile = path.join(project, "Packages", "packages-lock.json");
  const lock = JSON.parse(readFileSync(lockFile, "utf8"));
  lock.dependencies["com.unity.render-pipelines.universal"] = { version: "17.7.0", depth: 0, source: "builtin", dependencies: {} };
  writeFileSync(lockFile, JSON.stringify(lock, null, 2));
  for (const name of ["Rock.mat", "Rock.mat.meta"]) rmSync(path.join(project, "Assets", "Sidebar", name));
  for (const folder of ["Assets", "Packages"]) {
    const files = readdirSync(path.join(project, folder), { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile() && !entry.name.endsWith(".meta"));
    for (const { parentPath, name } of files) {
      const meta = path.join(parentPath, `${name}.meta`);
      if (!existsSync(meta)) writeFileSync(meta, `guid: ${randomUUID().replaceAll("-", "")}\n`);
    }
  }
}

// A window of its own: a folder outside a project beside the project, and an
// editor whose copy of URP it uses, whatever this machine has.
function writeFoldersWorkspace(folder) {
  const editor = path.join(folder, "Unity 6000.7.0f1");
  const resources = process.platform === "darwin" ? ["Unity.app", "Contents", "Resources"] : ["Editor", "Data", "Resources"];
  const urp = path.join(editor, ...resources, "PackageManager", "BuiltInPackages", "com.unity.render-pipelines.universal");
  const loose = path.join(folder, "loose");
  mkdirSync(path.join(urp, "ShaderLibrary"), { recursive: true });
  writeFileSync(path.join(urp, "package.json"), JSON.stringify({ name: "com.unity.render-pipelines.universal", version: "17.7.0" }));
  writeFileSync(path.join(urp, "ShaderLibrary", "Core.hlsl"), "float4 FromUrp(float4 color) { return color; }\n");
  mkdirSync(loose);
  cpSync(path.join(appDir, "fixtures", "basic"), path.join(folder, "basic"), { recursive: true });
  writeFileSync(path.join(loose, "Tint.shader"), `Shader "Loose/Tint"
{
    SubShader
    {
        Pass
        {
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            float4 vert(float4 positionOS : POSITION) : SV_POSITION { return positionOS; }
            float4 frag() : SV_Target { return FromUrp(1); }
            ENDHLSL
        }
    }
}
`);
  const workspace = path.join(folder, "folders.code-workspace");
  writeFileSync(workspace, JSON.stringify({ folders: [{ path: "basic" }, { path: "loose" }], settings: { "unityShader.editorPath": editor, "unityShader.index.enabled": false } }));
  return workspace;
}

// Microsoft's Unity extension, which most users have, gives shader files a
// language of its own. This one declares the same, in every window.
function writeUnityExtension(extensionsDir) {
  const folder = path.join(extensionsDir, "test.unity-language");
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, "package.json"), JSON.stringify({
    name: "unity-language", publisher: "test", version: "0.0.1", engines: manifest.engines,
    contributes: {
      languages: [{ id: "UnityShader", extensions: [".shader", ".cginc", ".compute", ".hlsl", ".raytrace"] }],
      grammars: [{ language: "UnityShader", scopeName: "source.shader.unity", path: "./grammar.json" }],
    },
  }));
  writeFileSync(path.join(folder, "grammar.json"), JSON.stringify({ scopeName: "source.shader.unity", patterns: [] }));
}

const profile = mkdtempSync(path.join(os.tmpdir(), "unity-shader-e2e-"));
const installDir = path.join(profile, "installed");
const extensionsDir = path.join(profile, "extensions");
const foldersExtensionsDir = path.join(profile, "folders-extensions");
const userDataDir = path.join(profile, "user-data");
const project = path.join(profile, "basic");
try {
  writeUnityExtension(extensionsDir);
  writeUnityExtension(foldersExtensionsDir);
  cpSync(path.join(appDir, "fixtures", "basic"), project, { recursive: true });
  const vscodeExecutablePath = await downloadAndUnzipVSCode({ version, cachePath });
  await runVSCodeCommand(
    ["--install-extension", cliPath(vsix), `--extensions-dir=${cliPath(installDir)}`, `--user-data-dir=${cliPath(userDataDir)}`],
    { version, cachePath },
  );
  const installed = readdirSync(installDir).find((name) => name.toLowerCase().startsWith(`${extensionId}-`));
  if (!installed) throw new Error(`${extensionId} was not installed into ${installDir}`);

  // The installed copy, loaded as the extension under test.
  const extensionDevelopmentPath = path.join(installDir, installed);
  const argsOf = (opened, userData, extensions) => [
    opened,
    `--extensions-dir=${extensions}`,
    `--user-data-dir=${userData}`,
    // A fresh profile would otherwise open the folder in restricted mode, where
    // extensions that do not declare support for it stay off.
    "--disable-workspace-trust",
  ];
  const plain = ["--skip-welcome", "--skip-release-notes", "--disable-updates", `--extensionDevelopmentPath=${extensionDevelopmentPath}`];
  // It shares no files with the others, so it runs beside them. Two windows that start
  // with one extensions folder both write its list, and one of them can lose the extension in it.
  const foldersArgs = [...argsOf(writeFoldersWorkspace(path.join(profile, "folders")), path.join(profile, "folders-user-data"), foldersExtensionsDir), ...plain];
  const folders = !runs("folders") ? null : runPlainWindow(vscodeExecutablePath, foldersArgs, "folders").then(() => null, (error) => error);
  try {
    const launchArgs = argsOf(project, userDataDir, extensionsDir);
    if (chosen.length === 0 || inTestWindow.length > 0) {
      await runTests({
        vscodeExecutablePath, extensionDevelopmentPath, extensionTestsPath: path.join(appDir, "dist", "tests", "e2e.js"), launchArgs,
        extensionTestsEnv: chosen.length > 0 ? { UNITY_SHADER_E2E_FILES: inTestWindow.join(",") } : {},
      });
    }
    if (runs("reopened")) {
      await runPlainWindow(vscodeExecutablePath, [...launchArgs, ...plain], "first");
      changeWhileClosed();
      await runPlainWindow(vscodeExecutablePath, [...launchArgs, ...plain], "second");
    }
  } finally {
    const failed = await folders;
    if (failed) throw failed;
  }
} finally {
  rmSync(profile, { recursive: true, force: true });
}
