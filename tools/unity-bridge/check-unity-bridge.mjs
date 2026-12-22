#!/usr/bin/env node
// Checks the Unity package unity-bridge/ in a running editor.
//
//   pnpm check:unity-bridge --unity "<path to Unity.exe>"   (or UNITY_EXE)
//
// It is not part of `pnpm verify`, since it needs Unity.

import fs from "node:fs";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { BRIDGE_PACKAGE, UnityBridge } from "../../libs/language-server/src/project/unity-bridge.ts";
import { createProject, unityExecutable, UnitySession, until } from "./unity-session.mjs";

const unity = unityExecutable();
const { project, temporary } = createProject("BridgeSteps.cs");
let failures = 0;
function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `\n     expected ${JSON.stringify(expected)}\n     actual   ${JSON.stringify(actual)}`}`);
}

// Stands in for VS Code: it writes what it was started with.
const windows = process.platform === "win32";
const editor = path.join(project, "Driver", windows ? "editor.cmd" : "editor");
const started = path.join(project, "Driver", "started.json");
fs.mkdirSync(path.dirname(editor), { recursive: true });
fs.writeFileSync(path.join(project, "Driver", "editor.mjs"),
  `import fs from "node:fs";\nfs.writeFileSync(${JSON.stringify(`${started}.tmp`)}, JSON.stringify(process.argv.slice(2)));\nfs.renameSync(${JSON.stringify(`${started}.tmp`)}, ${JSON.stringify(started)});\n`);
fs.writeFileSync(editor, windows ? `@"${process.execPath}" "%~dp0editor.mjs" %*\r\n` : `#!/bin/sh\nexec "${process.execPath}" "$(dirname "$0")/editor.mjs" "$@"\n`, { mode: 0o755 });

const state = path.join(project, "Library", "ShaderIntelliSense");
const shaders = path.join(project, "Assets", "셰이더 폴더");
fs.mkdirSync(shaders, { recursive: true });
fs.writeFileSync(path.join(shaders, "Own shader.shader"), `Shader "Own" { SubShader { Pass { } } }\n`);

console.log(`[check:unity-bridge] running Unity on ${project} (a few minutes the first time)`);
let session = new UnitySession(unity, project);
// The server's own reader of the files, which tells how long a change takes to arrive.
const states = [];
const bridge = new UnityBridge(process.platform, { changed: () => undefined, connected: ({ state }) => states.push(state) });
const asRead = { root: project, packages: [{ name: BRIDGE_PACKAGE }] };
try {
  console.log(`     Unity ${await session.step("Ready")}`);
  await bridge.follow([asRead]);
  await checkOpening();
  await checkSession();
} finally {
  await session.quit();
  check("quitting ends the session", [await until(() => bridge.state(project) === "closed"), fs.readdirSync(state)], [true, []]);
  bridge.dispose();
}
if (temporary && !failures) fs.rmSync(path.dirname(project), { recursive: true, force: true });
console.log(failures ? `[check:unity-bridge] ${failures} failed; the project is ${project}` : "[check:unity-bridge] ok");
process.exit(failures ? 1 : 0);

async function checkOpening() {
  await session.step("SetVsCode", editor);
  await session.step("SetOpenShaders", "on");
  const opened = async (step, argument, wait = 10_000) => {
    fs.rmSync(started, { force: true });
    await session.step(step, argument);
    return await until(() => fs.existsSync(started), wait) ? JSON.parse(fs.readFileSync(started, "utf8")) : null;
  };
  const own = path.join(shaders, "Own shader.shader");
  check("a shader of the project opens at the line", await opened("OpenAsset", "Assets/셰이더 폴더/Own shader.shader|3"), [project, "-g", `${own}:3:1`]);
  const cache = path.join(project, "Library", "PackageCache");
  const inCache = (name, file) => path.join(cache, fs.readdirSync(cache).find((folder) => folder.startsWith(`${name}@`)), file);
  const lit = inCache("com.unity.render-pipelines.universal", "Shaders/Lit.shader");
  check("a shader of a downloaded package opens where it is on disk",
    await opened("OpenAsset", "Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader"), [project, "-g", `${lit}:1:1`]);
  check("an include opens", await opened("OpenAsset", "Packages/com.unity.render-pipelines.core/ShaderLibrary/Common.hlsl|12"),
    [project, "-g", `${inCache("com.unity.render-pipelines.core", "ShaderLibrary/Common.hlsl")}:12:1`]);
  const workspace = path.join(project, "own.code-workspace");
  fs.writeFileSync(workspace, "{}");
  check("the only workspace file of the project is used", await opened("OpenAsset", "Assets/셰이더 폴더/Own shader.shader"), [workspace, "-g", `${own}:1:1`]);
  fs.rmSync(workspace);

  await session.step("CreateMaterial", "Assets/Lit.mat|Universal Render Pipeline/Lit");
  check("the menu opens the shader of a material", await opened("OpenFromMenu", "Assets/Lit.mat"), [project, "-g", `${lit}:1:1`]);
  check("the menu is off for another asset", await opened("OpenFromMenu", "Assets/Settings", 1_000), null);
  await session.step("SetOpenShaders", "off");
  check("the menu works with opening off", await opened("OpenFromMenu", "Assets/셰이더 폴더/Own shader.shader"), [project, "-g", `${own}:1:1`]);

  await session.step("SetOpenShaders", "on");
  await session.step("SetVsCode", path.join(project, "gone", "Code.exe"));
  check("nothing starts when the chosen VS Code is gone", await opened("OpenFromMenu", "Assets/셰이더 폴더/Own shader.shader", 1_000), null);
  const report = await session.step("DiagnosticsReport");
  check("the report says why", /Last failure: There is no VS Code at .*gone/.test(report), true);
  await session.step("SetVsCode", "");
  console.log((await session.step("DiagnosticsReport")).trimEnd().replace(/^/gm, "     "));
}

async function checkSession() {
  const connected = () => bridge.state(project) === "connected";
  const file = path.join(state, "editor.json");
  check("the editor is connected", await until(connected), true);
  const { session: id, unity: version } = bridge.editor(project);
  check("the editor tells its version", version, await session.step("Ready"));
  const written = fs.statSync(file).mtimeMs;
  await delay(1_000);
  check("nothing is written while nothing changes", fs.statSync(file).mtimeMs, written);

  const loaded = path.join(project, "Driver", "loaded.txt");
  const before = fs.readFileSync(loaded, "utf8");
  states.length = 0;
  await session.step("Recompile");
  check("the scripts are loaded again", await until(() => fs.readFileSync(loaded, "utf8") !== before, 120_000), true);
  await session.step("Ready");
  check("the session goes on while scripts are compiled", [bridge.editor(project)?.session, states], [id, []]);

  await session.step("SetSendState", "off");
  check("nothing is sent when it is off", await until(() => !connected()), true);
  await session.step("SetSendState", "on");
  check("it is sent again when it is on", await until(connected), true);

  await session.kill();
  check("a crash ends the session", [await until(() => !connected()), fs.existsSync(file)], [true, true]);
  session = new UnitySession(unity, project);
  await session.step("Ready");
  check("the next start is another session", [await until(connected), bridge.editor(project)?.session === id], [true, false]);
}
