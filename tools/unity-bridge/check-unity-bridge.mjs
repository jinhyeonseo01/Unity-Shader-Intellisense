#!/usr/bin/env node
// Checks the Unity package unity-bridge/ in a running editor.
//
//   pnpm check:unity-bridge --unity "<path to Unity.exe>"   (or UNITY_EXE)
//
// It is not part of `pnpm verify`, since it needs Unity.

import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { graphUri } from "../../libs/language-server/src/project/graph-shaders.ts";
import { ProjectAnalyses } from "../../libs/language-server/src/project/project-analyses.ts";
import { unityPlatform } from "../../libs/language-server/src/project/unity-platforms.ts";
import { readShaderGraph } from "../../libs/language-server/src/project/shader-graph.ts";
import { readUnityProject } from "../../libs/language-server/src/project/unity-project.ts";
import { BRIDGE_PACKAGE, UnityBridge } from "../../libs/language-server/src/project/unity-bridge.ts";
import { readProjectRendering, readQualityLevel } from "../../libs/language-server/src/project/rendering-settings.ts";
import { readPackages } from "../../libs/language-server/src/project/unity-packages.ts";
import { messagesOfPass } from "../../libs/language-server/src/unity-variants.ts";
import { unityExecutable } from "../_lib/unity-editor.mjs";
import { createProject, repoRoot, UnitySession, until } from "./unity-session.mjs";

const unity = unityExecutable("check:unity-bridge");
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
let lastOpened = null;
const bridge = new UnityBridge(process.platform, { changed: () => undefined, connected: ({ state, opened }) => {
  states.push(state);
  lastOpened = opened?.asset ?? null;
} });
const asRead = { root: project, packages: [{ name: BRIDGE_PACKAGE }] };
try {
  console.log(`     Unity ${await session.step("Ready")}`);
  await bridge.follow([asRead]);
  await checkOpening();
  await checkCompileMessages();
  await checkSelection();
  await checkRequests();
  await checkShaderNames();
  await checkGraphSource();
  await checkCompiling();
  await checkWindow();
  await checkEnvironment();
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
  check("the extension is told of it", await until(() => lastOpened === "Assets/셰이더 폴더/Own shader.shader"), true);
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

async function checkCompileMessages() {
  const folder = path.join(project, "Assets", "Broken 폴더");
  fs.mkdirSync(folder, { recursive: true });
  const header = path.join(folder, "Bad.hlsl");
  const broken = "float Bad()\n{\n    return missingInHeader;\n}\n";
  fs.writeFileSync(header, broken);
  fs.writeFileSync(path.join(folder, "H.shader"), `Shader "Broken/H"
{
    SubShader
    {
        Pass
        {
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Bad.hlsl"
            float4 vert(float4 p : POSITION) : SV_Position { return p; }
            float4 frag() : SV_Target { return Bad(); }
            ENDHLSL
        }
    }
}
`);
  fs.writeFileSync(path.join(folder, "P.shader"), fs.readFileSync(path.join(folder, "H.shader"), "utf8").replace("Broken/H", "Broken/P").replace("Bad();", "1;")
    .replace('#include "Bad.hlsl"', '#define uint missingInPackage\n#include "Packages/com.unity.render-pipelines.core/ShaderLibrary/Common.hlsl"'));
  fs.writeFileSync(path.join(folder, "Lab.shader"), `Shader "Broken/Lab"\n{\n    SubShader { Nonsense }\n}\n`);
  fs.writeFileSync(path.join(folder, "K.compute"), "#pragma kernel Main\nRWTexture2D<float4> Result;\n[numthreads(8,8,1)]\nvoid Main(uint3 id : SV_DispatchThreadID)\n{\n    Result[id.xy] = missingInKernel;\n}\n");
  const told = () => bridge.compileMessages(project) ?? { messages: [], sources: [] };
  const at = (file) => told().messages.filter((message) => message.file === `Assets/Broken 폴더/${file}`);
  await session.step("Refresh");
  // A new scene unloads what it does not use, which ends the compiling of a compute shader.
  check("an error of a compute shader is told", await until(() => at("K.compute")[0]?.line, 30_000), 6);
  await session.step("Draw", "Assets/Broken 폴더/H.shader");
  const inHeader = await until(() => at("Bad.hlsl").find(({ message }) => message.includes("missingInHeader")));
  check("an error in a header is told with its shader", inHeader && [inHeader.shader, inHeader.line, inHeader.severity, inHeader.platforms.length > 0],
    ["Assets/Broken 폴더/H.shader", 3, "Error", true]);
  const variants = (await session.step("VariantsWith", "Assets/Broken 폴더/H.shader|missingInHeader")).split("\n");
  check("an error tells the variants that have it", inHeader?.variants, variants);
  // The report of a variant check reads this text of Unity, which starts with either stage.
  const pass = { shader: "Assets/Broken 폴더/H.shader", id: { subShader: 0, pass: 0 }, name: null, groups: [], combinations: [{ keywords: [] }] };
  check("the variants name the pass", messagesOfPass(pass, [{ fileId: "", uri: "", range: { start: {} }, message: inHeader }]).flatMap((message) => message.variants.map(({ keywords, combination }) => [keywords, combination])),
    variants.map(() => [[], 0]));
  check("an error comes once", at("Bad.hlsl").filter(({ message }) => message === inHeader?.message).length, 1);
  check("the compiled text is told", told().sources.find(({ file }) => file === "Assets/Broken 폴더/Bad.hlsl")?.sha256, createHash("sha256").update(broken).digest("hex"));
  await session.step("Draw", "Assets/Broken 폴더/P.shader");
  const ofPackage = () => told().messages.find(({ shader }) => shader === "Assets/Broken 폴더/P.shader")?.file;
  check("an error in a package is told of its asset", (await until(ofPackage))?.startsWith("Packages/com.unity.render-pipelines.core/ShaderLibrary/") || ofPackage(), true);
  check("the text of the package is told", told().sources.some(({ file, sha256 }) => file === ofPackage() && sha256.length === 64), true);
  check("the text of its shader is told", told().sources.some(({ file, sha256 }) => file === "Assets/Broken 폴더/P.shader" && sha256.length === 64), true);
  check("an error of ShaderLab is told", await until(() => at("Lab.shader").map(({ line, severity }) => [line, severity])[0]), [3, "Error"]);

  fs.writeFileSync(header, broken.replace("missingInHeader", "1"));
  await delay(500);
  check("a change that Unity has not read keeps what was compiled", told().sources.find(({ file }) => file === "Assets/Broken 폴더/Bad.hlsl")?.sha256, createHash("sha256").update(broken).digest("hex"));
  await session.step("Refresh");
  await session.step("Draw", "Assets/Broken 폴더/H.shader");
  check("the errors go when the file is right", await until(() => at("Bad.hlsl").length === 0), true);
  fs.rmSync(folder, { recursive: true });
  fs.rmSync(`${folder}.meta`, { force: true });
  await session.step("Refresh");
  check("the errors go with their files", await until(() => told().messages.every(({ file }) => !file.startsWith("Assets/Broken 폴더/"))), true);
  const others = told().messages.slice(0, 3);
  if (others.length) console.log(`     also told: ${JSON.stringify(others).slice(0, 600)}`);
}

/** How long it takes until the server knows a value, which must be well under a second. */
async function arrives(name, read, expected) {
  const start = Date.now();
  const arrived = await until(() => JSON.stringify(read()) === JSON.stringify(expected), 5_000);
  const took = Date.now() - start;
  check(name, arrived ? expected : read(), expected);
  check(`${name}, within 0.6 s`, took < 600 || took, true);
}

async function checkSelection() {
  const lit = "Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader";
  const file = path.join(project, "Assets", "Lit.mat");
  await session.step("CreateMaterial", "Assets/Other.mat|Universal Render Pipeline/Unlit");
  await session.step("Save");
  const text = fs.readFileSync(file, "utf8");
  const selected = () => bridge.selectedMaterials(project)?.map(({ path: asset, shader, keywords, unsaved }) => [asset, shader, keywords, unsaved]);
  await session.step("Select", "Assets/Lit.mat");
  await arrives("a selected material is told", selected, [["Assets/Lit.mat", lit, [], false]]);
  check("the material has its GUID", fs.readFileSync(`${file}.meta`, "utf8").includes(bridge.selectedMaterials(project)[0]?.guid), true);
  await session.step("SetKeyword", "Assets/Lit.mat|_NORMALMAP|on");
  await arrives("a keyword that is not saved is told", selected, [["Assets/Lit.mat", lit, ["_NORMALMAP"], true]]);
  check("the material's file is as it was", fs.readFileSync(file, "utf8"), text);
  await session.step("UndoLast");
  await arrives("undoing it is told as saved", selected, [["Assets/Lit.mat", lit, [], false]]);
  await session.step("SetKeyword", "Assets/Lit.mat|_METALLICSPECGLOSSMAP|on");
  await session.step("Save");
  await arrives("saving it is told", selected, [["Assets/Lit.mat", lit, ["_METALLICSPECGLOSSMAP"], false]]);
  await session.step("Select", "scene|Assets/Lit.mat");
  await arrives("the material of a selected object is told", selected, [["Assets/Lit.mat", lit, ["_METALLICSPECGLOSSMAP"], false]]);
  await session.step("Select", "Assets/Lit.mat|Assets/Other.mat|Assets/Settings");
  await arrives("several selected materials are told", () => selected()?.map(([asset]) => asset), ["Assets/Lit.mat", "Assets/Other.mat"]);
  await session.step("Select", "Assets/Settings");
  await arrives("no material is told", selected, []);
}

async function checkRequests() {
  const material = path.join(project, "Assets", "Asked.mat");
  await session.step("CreateMaterial", "Assets/Asked.mat|Own");
  const guid = /guid: (\w+)/.exec(fs.readFileSync(`${material}.meta`, "utf8"))[1];
  const ask = (operation) => bridge.ask(project, operation, new AbortController().signal);
  const select = { operation: "select", guid, fileId: "2100000" };
  const before = Date.now();
  check("a material is selected when it is asked for", (await ask(select)).error, null);
  console.log(`     answered in ${Date.now() - before} ms`);
  await arrives("the selection is that material", () => bridge.selectedMaterials(project)?.map(({ path: file }) => file), ["Assets/Asked.mat"]);
  check("one that is not there is told", (await ask({ ...select, fileId: "1" })).error, "missing");
  check("what the package cannot do is told", (await ask({ operation: "other" })).error, "unknown");
  const requests = path.join(state, "requests");
  fs.writeFileSync(path.join(requests, "0.json"), "{ half");
  fs.writeFileSync(path.join(requests, "1.json"), JSON.stringify({ format: 2, session: "earlier", ...select }));
  check("what is no request holds up no other", (await ask(select)).error, null);
  check("requests and answers do not stay", await until(() => !fs.readdirSync(requests).length && !fs.readdirSync(path.join(state, "results")).length), true);
}

async function checkShaderNames() {
  const told = () => bridge.shaderNames(project) ?? [];
  const loaded = await session.step("LoadedGraphs", "unload");
  const cache = path.join(project, "Library", "PackageCache");
  const urp = fs.readdirSync(cache).find((folder) => folder.startsWith("com.unity.render-pipelines.universal@"));
  const graph = (name) => path.join(project, "Assets", `${name}.shadergraph`);
  fs.copyFileSync(path.join(cache, urp, "Editor/ShaderGraph/GraphTemplates/2D/1_2D Sprite Unlit.shadergraph"), graph("물결 Water"));
  await session.step("Refresh");
  const own = () => told().filter((name) => /Water|Lake/.test(name));
  await arrives("a new shader graph is told by its name", own, ["Shader Graphs/물결 Water"]);
  fs.renameSync(graph("물결 Water"), graph("Lake"));
  fs.renameSync(`${graph("물결 Water")}.meta`, `${graph("Lake")}.meta`);
  await session.step("Refresh");
  await arrives("its new name is told", own, ["Shader Graphs/Lake"]);
  // An import can keep the graph itself in memory.
  check("the names are read without loading the graphs", Number(await session.step("LoadedGraphs")) <= Number(loaded) + 1, true);
  const known = new Set((await session.step("ShadersWithoutSource")).split("\n"));
  check("they are those Unity has without a source file", [[...known].filter((name) => !told().includes(name)), told().filter((name) => !known.has(name))], [[], []]);
  console.log(`     ${told().length} names, ${loaded} graphs in memory before`);
  for (const file of [graph("Lake"), `${graph("Lake")}.meta`]) fs.rmSync(file);
  await session.step("Refresh");
  await arrives("a deleted graph is no longer told", own, []);
}

/** The code of a graph with a function in an HLSL file, as the extension shows it. */
async function checkGraphSource() {
  const cache = path.join(project, "Library", "PackageCache");
  const packaged = fs.readdirSync(cache).find((folder) => folder.startsWith("com.unity.shadergraph@"));
  const file = path.join(project, "Assets", "Decal.shadergraph");
  fs.copyFileSync(path.join(cache, packaged, "GraphTemplates/Cross Pipeline/1_Decal Material Volume.shadergraph"), file);
  await session.step("Refresh");
  const read = readUnityProject(project, { editorPath: unity, platform: "auto" }, { platform: process.platform, env: process.env, home: os.homedir() });
  const analyses = new ProjectAnalyses([read], process.platform, undefined, undefined, undefined, bridge);
  const uri = graphUri(`${file}.shader`);
  const text = await analyses.graphDocument(uri) ?? "";
  const functions = readShaderGraph(fs.readFileSync(file, "utf8")).functions.map(({ name }) => name);
  check("the code of a graph calls its functions", [functions.length > 0, functions.filter((name) => !text.includes(`${name}_`))], [true, []]);
  const passes = text.match(/^ *Name "/gm)?.length ?? 0;
  check(`its ${passes} passes have their light modes`, [passes > 0, text.includes('"LightMode" = "')], [true, true]);
  analyses.setDocument(uri, text, 1);
  const view = await analyses.documentView(uri);
  check("the analyzer finds no error in it", view.view.diagnostics?.filter(({ severity }) => severity === "error"), []);
  // As a checkout does: the server sees the file change first, and Unity's shader once it has read it.
  const graphs = () => bridge.importedGraphs(project)?.get("Assets/Decal.shadergraph");
  const hash = graphs();
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replaceAll("TilesPerMeter", "TilesPerYard"));
  await session.step("Refresh");
  check("a graph that Unity read again is told", await until(() => graphs() !== hash), true);
  analyses.unityImported(project);
  check("its code is the new one", await until(async () => (await analyses.graphDocument(uri)).includes("TilesPerYard")), true);
  analyses.dispose();
  const before = fs.statSync(file).mtimeMs;
  check("nothing beside the graph is made", [fs.readdirSync(path.dirname(file)).filter((name) => name.startsWith("Decal")), fs.statSync(file).mtimeMs], [["Decal.shadergraph", "Decal.shadergraph.meta"], before]);
  check("what is no shader is told", (await bridge.ask(project, { operation: "source", asset: "Assets/Gone.shadergraph" }, new AbortController().signal)).error, "missing");

  // The code is in no file: VS Code starts on the project, and the extension opens it.
  await session.step("SetVsCode", editor);
  fs.rmSync(started, { force: true });
  await session.step("OpenFromMenu", "Assets/Decal.shadergraph");
  check("the menu opens the project for a graph", await until(() => fs.existsSync(started)) && JSON.parse(fs.readFileSync(started, "utf8")), [project]);
  check("the extension is told of the graph", await until(() => lastOpened === "Assets/Decal.shadergraph"), true);
  await session.step("SetVsCode", "");
  for (const made of [file, `${file}.meta`]) fs.rmSync(made);
  await session.step("Refresh");
}

async function checkCompiling() {
  const header = path.join(shaders, "Tint.hlsl");
  fs.writeFileSync(header, "float4 Tint() { return 1; }\n");
  fs.writeFileSync(path.join(shaders, "Compiled.shader"), `Shader "Compiled" { SubShader { Pass { Name "Main"
HLSLPROGRAM
#pragma vertex vert
#pragma fragment frag
#pragma multi_compile_local _ BROKEN
#include "Tint.hlsl"
cbuffer Own { float2 _Size; float4 _Colors[2]; };
Texture2D _Tex; SamplerState sampler_Tex;
float4 vert(float4 p : POSITION) : SV_Position { return p; }
float4 frag() : SV_Target {
#ifdef BROKEN
  return missingName;
#endif
  return Tint() * _Colors[1] * _Size.x * _Tex.Sample(sampler_Tex, 0);
}
ENDHLSL
} } }\n`);
  await session.step("Refresh");
  const asset = "Assets/셰이더 폴더/Compiled.shader";
  const ask = (operation, platform, more = {}) => bridge.ask(project, {
    operation, asset, subShader: 0, pass: 0, passName: "Main", stage: "fragment", keywords: [], ...unityPlatform(platform), ...more,
  }, new AbortController().signal);

  const { content: made } = await ask("compile", "d3d11");
  check("a variant nothing draws is compiled", [made.success, made.size > 0, made.messages], [true, true, []]);
  check("its constants have their places", made.constantBuffers.map(({ name, constants }) => [name, constants.map(({ type, name, offset, count }) => [type, name, offset, count])]),
    [["Own", [["float2", "_Size", 0, 0], ["float4", "_Colors", 16, 2]]]]);
  check("so have its textures", made.bindings.filter(({ kind }) => kind === "Texture").map(({ name, slot, sampler }) => [name, slot, sampler]), [["_Tex", 0, 0]]);
  const { content: broken } = await ask("compile", "d3d11", { keywords: ["BROKEN"] });
  const undeclared = ({ file, line, message }) => file === asset && line === 12 && /missingName/.test(message);
  check("its errors come with it", [broken.success, broken.messages.some(undeclared)], [false, true]);
  check("and are told as those Unity finds itself", await until(() => bridge.compileMessages(project)?.messages.some(undeclared)), true);
  check("Vulkan compiles all stages with the first", [(await ask("compile", "vulkan-windows", { stage: "vertex", keywords: ["BROKEN"] })).content.success,
    (await ask("compile", "vulkan-windows", { keywords: ["BROKEN"] })).content.success], [false, true]);
  check("what Unity cannot compile is told", [(await ask("compile", "d3d11", { asset: "Assets/Gone.shader" })).error, (await ask("compile", "d3d11", { passName: "Else" })).error,
    (await ask("compile", "d3d11", { target: "NoTarget" })).error], ["missing", "pass", "platform"]);

  const { content: { text } } = await ask("preprocess", "d3d11", { keywords: ["BROKEN"] });
  check("the preprocessor gives the code of the variant", [/return missingName/.test(text), /#(?:if|include)/.test(text)], [true, false]);

  // The bridge must not say that a text compiles which Unity has not read.
  fs.writeFileSync(header, "float4 Tint() { return alsoMissing; }\n");
  check("a changed include is not compiled as it was", (await ask("compile", "d3d11")).error, "unread");
  await session.step("Refresh");
  check("it is compiled once Unity has read it", (await ask("compile", "d3d11")).content.messages.some(({ message }) => /alsoMissing/.test(message)), true);
  for (const name of ["Tint.hlsl", "Compiled.shader"]) for (const made of [name, `${name}.meta`]) fs.rmSync(path.join(shaders, made));
  await session.step("Refresh");
}

async function checkWindow() {
  const material = "Assets/셰이더 폴더/Window.mat";
  fs.writeFileSync(path.join(shaders, "Window.shader"), `Shader "In the window" { SubShader { Pass { Name "Main"
HLSLPROGRAM
#pragma vertex vert
#pragma fragment frag
#pragma multi_compile_local _ BROKEN
float4 vert(float4 p : POSITION) : SV_Position { return p; }
#ifdef BROKEN
float4 frag() : SV_Target { return missingHere; }
#else
float4 frag() : SV_Target { return 1; }
#endif
ENDHLSL
} } }\n`);
  await session.step("Refresh");
  await session.step("SetVsCode", editor);
  await session.step("CreateMaterial", `${material}|In the window`);
  check("the window opens from the menu", await session.step("OpenWindow"), "True");
  const shows = (text) => until(async () => (await session.step("WindowText")).includes(text));
  await session.step("Select", material);
  check("the window follows the selected material", [await shows("In the window"), await shows("No keywords are on")], [true, true]);
  await session.step("SetKeyword", `${material}|BROKEN|on`);
  check("the window shows a keyword that is not saved", [await shows("BROKEN"), await shows("Not saved")], [true, true]);
  await session.step("PressInWindow", "Compile Test");
  check("the window compiles the material's passes", await shows("1 of 1 passes failed"), true);
  check("the window lists the error", await shows("missingHere"), true);
  fs.rmSync(started, { force: true });
  await session.step("PressInWindow", "missingHere");
  check("an error of the window opens its line", await until(() => fs.existsSync(started)) && JSON.parse(fs.readFileSync(started, "utf8")).at(-1), `${path.join(shaders, "Window.shader")}:8:1`);
  await session.step("SetKeyword", `${material}|BROKEN|off`);
  check("a result does not outlive the keywords it is of", await until(async () => !(await session.step("WindowText")).includes("1 of 1 passes failed")), true);
  await session.step("PressInWindow", "Compile Test");
  check("the window tells that nothing is wrong", await shows("1 pass compiled for"), true);
  const ofUnity = bridge.compileMessages(project).messages.filter(({ file, severity }) => severity === "Warning" && file.startsWith("Packages/com.unity."));
  const listed = await session.step("WindowText");
  check("the window leaves out the warnings in Unity's packages", [ofUnity.length > 0, ofUnity.some(({ message }) => listed.includes(message))], [true, false]);
  await session.step("CloseWindow");
  await session.step("SetVsCode", "");
}

async function checkEnvironment() {
  const urp = [{ name: "com.unity.render-pipelines.universal" }];
  const read = (unity) => readProjectRendering(project, urp, { setting: "auto", os: process.platform }, unity);
  const now = () => read(bridge.environment(project));
  const pc = "Assets/Settings/PC_RPAsset.asset";
  const { qualityLevels, quality } = read(null);
  await session.step("SetQuality", `${quality}`);
  await session.step("Save");
  await arrives("saved settings are left to the files", () => bridge.environment(project)?.assets.map(({ path: file }) => file), []);
  check("the editor tells its graphics API", now().platform.source, "unity");

  // What Unity has in memory must read as its files do.
  for (const [level, name] of qualityLevels.entries()) {
    await session.step("SetQuality", `${level}|touch`);
    await until(() => bridge.environment(project)?.quality === level && bridge.environment(project).assets.length > 1);
    const { settings, pipelineAsset, assets } = { settings: now().environment, pipelineAsset: now().pipelineAsset, assets: bridge.environment(project).assets };
    const files = readQualityLevel(project, level);
    check(`the level ${name} reads the same from memory (${assets.length} files)`, [settings, pipelineAsset, now().notice], [files.environment, files.pipelineAsset, null]);
  }
  await session.step("SetQuality", `${quality}`);
  await session.step("Save");
  // Unity can keep its quality settings marked as changed after a new level, with the values of the file.
  await arrives("saving ends it", () => bridge.environment(project)?.assets.map(({ path: file }) => file).filter((file) => file !== "ProjectSettings/QualitySettings.asset"), []);

  const text = fs.readFileSync(path.join(project, pc), "utf8");
  const setting = (name) => () => now().environment?.settings[name];
  const before = setting("softShadows")();
  await session.step("SetSetting", `${pc}|m_SoftShadowsSupported|${before ? 0 : 1}`);
  await arrives("a setting that is not saved is told", setting("softShadows"), !before);
  check("the asset's file is as it was", fs.readFileSync(path.join(project, pc), "utf8"), text);
  await session.step("UndoLast");
  await arrives("undoing it is told", setting("softShadows"), before);
  await session.step("SetSetting", "Assets/Settings/PC_Renderer.asset|m_RenderingMode|1");
  await arrives("a setting of the renderer is told", setting("renderingPath"), "deferred");
  await session.step("SetSetting", "Assets/Settings/PC_Renderer.asset|m_Active|0");
  await arrives("a renderer feature that is turned off is told", setting("ssao"), false);
  await session.step("Save");
  await arrives("saved values stay", () => [bridge.environment(project)?.assets.some(({ path: file }) => file.startsWith("Assets/")), setting("renderingPath")(), setting("ssao")()], [false, "deferred", false]);
  await session.step("SetQuality", "0");
  await arrives("another quality level is told", () => qualityLevels[now().quality], qualityLevels[0]);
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

  // Ten times a second.
  const cost = Number(await session.step("IdleCost"));
  check(`looking for changes costs under a millisecond (${cost} µs)`, cost < 1_000, true);

  const loadedAfter = async (step, argument) => {
    const loaded = path.join(project, "Driver", "loaded.txt");
    const before = fs.readFileSync(loaded, "utf8");
    await session.step(step, argument);
    const again = await until(() => fs.readFileSync(loaded, "utf8") !== before, 120_000);
    await session.step("Ready");
    return again;
  };
  states.length = 0;
  check("the scripts are loaded again", await loadedAfter("Recompile"), true);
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

  // Its files stay, with the process of the editor still running.
  const follow = () => bridge.follow([{ root: project, packages: readPackages(project, null, process.platform) }]);
  const removed = await loadedAfter("RemovePackage", BRIDGE_PACKAGE);
  await follow();
  check("removing the package ends the connection", [removed, bridge.state(project), bridge.environment(project)], [true, "absent", null]);
  const added = await loadedAfter("AddPackage", `file:${path.join(repoRoot, "unity-bridge").replaceAll("\\", "/")}`);
  await follow();
  check("installing it again connects", [added, await until(connected)], [true, true]);
  // Unity shows them in the console of a project that has the package in its Packages folder.
  const said = fs.readFileSync(session.log, "utf8").matchAll(/^.*[\\/](?:unity-bridge|com\.clerin\.shader-intellisense)[\\/]Editor[\\/](\S+: (?:warning|error) \w+)/gm);
  check("its scripts compile without a warning", [...new Set([...said].map(([, line]) => line))], []);
}
