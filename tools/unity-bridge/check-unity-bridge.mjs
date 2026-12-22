#!/usr/bin/env node
// Checks the Unity package unity-bridge/ in a running editor.
//
//   pnpm check:unity-bridge --unity "<path to Unity.exe>"   (or UNITY_EXE)
//
// It is not part of `pnpm verify`, since it needs Unity.

import fs from "node:fs";
import path from "node:path";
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

const shaders = path.join(project, "Assets", "셰이더 폴더");
fs.mkdirSync(shaders, { recursive: true });
fs.writeFileSync(path.join(shaders, "Own shader.shader"), `Shader "Own" { SubShader { Pass { } } }\n`);

console.log(`[check:unity-bridge] running Unity on ${project} (a few minutes the first time)`);
const session = new UnitySession(unity, project);
try {
  console.log(`     Unity ${await session.step("Ready")}`);
  await checkOpening();
} finally {
  await session.quit();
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
