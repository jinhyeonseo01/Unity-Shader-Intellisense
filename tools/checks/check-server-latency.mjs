#!/usr/bin/env node
// Measures completion in a Unity project with the URP packages while its index
// is rebuilt after an edit, apart from the parts it can wait for: checking the
// files again, analyzing them, and the turn of a search in the index worker.
// Each round edits a comment of an open shader and asks for completion: a name
// of the shader's own header, or one that needs an include of the packages.
// "typed" is the first answer after an edit, which has to read the new text,
// as after each key a person presses. "checking" is while a copy of URP's Lit
// is checked under other keywords, as after a save.
// The documents are open buffers; nothing is written to the project.
//
//   node --import ./tools/_lib/ts-register.mjs tools/checks/check-server-latency.mjs [--rounds 20] [--limit 50] [--includeLimit 100] [--project <Unity project>]
//
// The first run builds the index and keeps it in the system's temporary folder
// for the next ones (--fresh builds it again). Exits with 1 when a p95 is over
// its limit in milliseconds. A list with names that need an include has a longer
// one: headers of packages are tried for it. "picked" is the include of the
// name that is accepted, which the editor adds when it is there.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { projectCompletion, resolveCompletion } from "../../libs/language-server/src/features/completion.ts";
import { IndexWorker } from "../../libs/language-server/src/indexing/index-worker-client.ts";
import { ProjectAnalyses } from "../../libs/language-server/src/project/project-analyses.ts";
import { readUnityProject } from "../../libs/language-server/src/project/unity-project.ts";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const args = { rounds: 20, limit: 50, includeLimit: 100, project: path.join(repoRoot, "tools", "oracle", "unity-project"), fresh: false };
for (let i = 2; i < process.argv.length; i += 1) {
  const name = process.argv[i].slice(2);
  if (name === "fresh") args.fresh = true;
  else if (name === "project") args.project = path.resolve(process.argv[++i]);
  else args[name] = Number(process.argv[++i]);
}
const project = readUnityProject(args.project, { editorPath: null, platform: "auto" }, { platform: process.platform, env: process.env, home: os.homedir() });
if (!project.packages?.some(({ name, path: folder }) => name === "com.unity.render-pipelines.universal" && folder)) {
  console.error(`[server-latency] ${args.project} has no URP package on disk: open it in Unity once.`);
  process.exit(1);
}
const cache = path.join(os.tmpdir(), "unity-shader-server-latency");
if (args.fresh) fs.rmSync(cache, { recursive: true, force: true });

const uriOf = (fileId) => pathToFileURL(path.join(project.root, ...fileId.split("/"))).href;
const HEADER = "float3 LatencyLocalShade(float3 color) { return color; }\n";
const SHADER = [
  'Shader "Hidden/Latency" { SubShader { Pass { Name "ForwardLit"',
  "HLSLPROGRAM",
  "#pragma vertex vert",
  "#pragma fragment frag",
  '#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"',
  '#include "LatencyLib.hlsl"',
  "float4 vert(float4 p : POSITION) : SV_POSITION { return TransformObjectToHClip(p.xyz); }",
  "float4 frag() : SV_Target {",
  "  // edit 0",
  "  LatencyLoc",
  "  SampleSceneDep",
  "  return 0;",
  "}",
  "ENDHLSL",
  "} } }",
].join("\n");
const shader = uriOf("Assets/Latency.shader");
const ASKED = { local: { line: 9, character: 12, name: "LatencyLocalShade" }, include: { line: 10, character: 16, name: "SampleSceneDepth" } };

const times = {};
const add = (name, ms) => (times[name] ??= []).push(ms);
const percentile = (values, p) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))];
let missing = 0;
const runner = new IndexWorker(fileURLToPath(new URL("../../libs/language-server/src/indexing/index-worker.ts", import.meta.url)), cache);
const statuses = [];
const analyses = new ProjectAnalyses([project], process.platform, undefined, {
  runner, status: (status) => statuses.push({ ...status, at: performance.now() }), error: (message) => console.error(message),
});
const signal = new AbortController().signal;
const always = () => true;
// As VS Code: the list has names whose include is tried once one is picked.
const supports = { resolveSupport: { properties: ["additionalTextEdits"] } };

async function ask(kind, condition) {
  const { name, ...position } = ASKED[kind];
  const started = performance.now();
  const context = await analyses.documentContext(shader);
  const { items } = await projectCompletion(analyses, context, position, text.split("\n")[position.line].slice(0, position.character), always, signal, undefined, supports);
  add(`${condition} ${kind}`, performance.now() - started);
  const item = items.find(({ label }) => label === name);
  if (!item) missing += 1;
  if (!item?.data?.include) return;
  const picked = performance.now();
  if (!(await resolveCompletion(analyses, context, item, always, signal)).additionalTextEdits) missing += 1;
  add(`${condition} picked`, performance.now() - picked);
}

/** How long a search that has nothing to look for waits for the worker. */
async function probe(condition) {
  const started = performance.now();
  await runner.search(project.root, { kind: "hosts", fileId: "Assets/None.hlsl" }, signal);
  add(`${condition} worker`, performance.now() - started);
}

let text = SHADER;
let version = 1;
const started = performance.now();
// Only an index of the files on disk is kept for the next run, so the buffers open after it.
if (!(await analyses.projectIndex(project.root))) throw new Error("The index was not built.");
console.log(`[server-latency] index ready in ${((performance.now() - started) / 1000).toFixed(1)}s, ${JSON.stringify(analyses.resourceUsage().projects[0].index)}`);
analyses.setDocument(uriOf("Assets/LatencyLib.hlsl"), HEADER, 1);
analyses.setDocument(shader, text, version);
await analyses.projectIndex(project.root);
await ask("local", "first");
await ask("include", "first");
for (let round = 1; round <= args.rounds; round += 1) {
  text = SHADER.replace("edit 0", `edit ${round}`);
  analyses.setDocument(shader, text, ++version);
  const edited = performance.now();
  statuses.length = 0;
  let done = false;
  const build = analyses.projectIndex(project.root).then(() => (done = true));
  // Requests keep coming until the index is there, at another point of the build each round.
  await new Promise((resolve) => setTimeout(resolve, 10 + (round * 37) % 120));
  for (let first = true; !done; first = false) {
    await ask(round % 2 ? "local" : "include", first ? "typed" : "indexing");
    if (!done) await probe("indexing");
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  await build;
  const analyzing = statuses.find(({ total }) => total !== null)?.at ?? edited;
  add("files checked", analyzing - edited);
  add("files analyzed", performance.now() - analyzing);
  await ask("local", "ready");
  await ask("include", "ready");
}
const urp = project.packages.find(({ name }) => name === "com.unity.render-pipelines.universal").path;
const lit = uriOf("Assets/LatencyLit.shader");
analyses.setDocument(lit, fs.readFileSync(path.join(urp, "Shaders", "Lit.shader"), "utf8"), 1);
await analyses.projectIndex(project.root);
const litContext = await analyses.documentContext(lit);
let checking = true;
const check = analyses.checkVariants(litContext, true, signal).finally(() => (checking = false));
for (let round = 0; checking; round += 1) {
  text = SHADER.replace("edit 0", `check ${round}`);
  analyses.setDocument(shader, text, ++version);
  await ask(round % 2 ? "local" : "include", "checking");
  await probe("checking");
  await new Promise((resolve) => setTimeout(resolve, 60));
}
const checked = await check;
if (!checked) throw new Error("The check under other keywords did not finish.");
console.log(`[server-latency] ${checked.checked} of ${checked.total} keyword combinations of Lit checked meanwhile`);
analyses.dispose();

let failed = missing > 0;
for (const [name, values] of Object.entries(times)) {
  const [p50, p95, max] = [percentile(values, 0.5), percentile(values, 0.95), Math.max(...values)];
  const limit = name.endsWith("include") ? args.includeLimit : args.limit;
  const over = /^(?:typed|indexing|ready|checking) (?:local|include)$/.test(name) && p95 > limit;
  failed ||= over;
  console.log(`  ${name.padEnd(18)} n=${String(values.length).padStart(4)}  p50 ${p50.toFixed(1)}  p95 ${p95.toFixed(1)}  max ${max.toFixed(1)} ms${over ? `  over ${limit}` : ""}`);
}
if (missing) console.log(`  ${missing} completions did not have the asked name`);
process.exit(failed ? 1 : 0);
