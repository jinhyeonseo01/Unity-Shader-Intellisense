import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { runIndexJob, type IndexRunner } from "../src/indexing/index-job";
import { buildProjectIndex, type ProjectIndex } from "../src/indexing/project-index";
import { ProjectAnalyses } from "../src/project/project-analyses";
import { readUnityProject } from "../src/project/unity-project";
import type { UnityProject } from "../src/protocol";
import { fixtureTree, packageJson, unityProject, writeFile } from "./fixture-tree";

const packageName = "com.example.shared";
const packageHeader = `Packages/${packageName}/Header.hlsl`;
const assetHeader = "Assets/Shaders/Local.hlsl";
const shader = "Assets/Shaders/Closed.Shader";

test("inventory reads overlap, retain path order, and stop scheduling batches after cancellation", async () => {
  const ids = Array.from({ length: 40 }, (_, i) => "Assets/Header" + i + ".hlsl");
  let reads = 0;
  let active = 0;
  let peak = 0;
  const build = (current: () => boolean) => buildProjectIndex({
    fileIds: ids, projectRoot: "project", current, keywordsFor: () => [], openDocuments: new Map(),
    host: {
      exists: () => true,
      async fetchSource(id) {
        reads++;
        peak = Math.max(peak, ++active);
        if (id === ids[0]) await new Promise((resolve) => setImmediate(resolve));
        active--;
        return id === ids[1] ? null : "float A;";
      },
    },
  });
  const index = await build(() => true);
  assert.ok(index);
  assert.ok(peak > 1 && peak < ids.length);
  assert.deepEqual([...index.observations.inventory.keys()], [...ids].sort());
  assert.deepEqual(index.unreadableFiles, [ids[1]]);
  reads = 0;
  assert.equal(await build(() => reads === 0), null);
  assert.ok(reads > 0 && reads < ids.length);
});

function projectSources(tag: string): Record<string, string> {
  const cache = `${tag}/Library/PackageCache/${packageName}@abcd`;
  return {
    ...unityProject(tag),
    [`${tag}/Packages/manifest.json`]: JSON.stringify({ dependencies: { [packageName]: "1.0.0" } }),
    [`${tag}/Packages/packages-lock.json`]: JSON.stringify({ dependencies: {
      [packageName]: { version: "1.0.0", depth: 0, source: "registry", dependencies: {} },
    } }),
    [`${cache}/package.json`]: packageJson(packageName, "1.0.0"),
    [`${cache}/Header.hlsl`]: `float Package${tag}() { return 1; }`,
    [`${tag}/${assetHeader}`]: `float Local${tag}() { return Package${tag}(); }`,
    [`${tag}/Assets/Shaders/Actual.inc`]: `float Extra${tag}() { return 1; }`,
    [`${tag}/Assets/Unhosted.hlsl`]: `float Unhosted${tag};`,
    [`${tag}/Assets/Note.txt`]: "Only the shader source roots are inventoried.",
    [`${tag}/Library/UnresolvedCopy.hlsl`]: "float OutsideTheResolvedRoots;",
    [`${tag}/${shader}`]: [
      'Shader "Test/Closed" { SubShader { Pass {',
      "HLSLPROGRAM",
      `#include "${packageHeader}"`,
      '#include "Local.hlsl"',
      '#include "Actual.inc"',
      "#if 0",
      '#include "../Unhosted.hlsl"',
      "#endif",
      `float Entry${tag}() { return Local${tag}() + Extra${tag}(); }`,
      "ENDHLSL",
      "} } }",
    ].join("\n"),
  };
}

const read = (root: string) => readUnityProject(root, { editorPath: null, platform: "d3d12" }, {
  platform: "linux", env: {}, home: path.join(root, "no-hub"),
});

function analysesOf(projects: UnityProject[]) {
  const completed = new Map<string, ProjectIndex>();
  const runner: IndexRunner<ProjectIndex> = {
    async run(job, signal, current) {
      const valid = () => !signal.aborted && current();
      const index = await runIndexJob(job, completed.get(job.project.root) ?? null, valid);
      if (!index || !valid()) return null;
      completed.set(job.project.root, index);
      return index;
    },
    dispose() {},
  };
  return new ProjectAnalyses(projects, process.platform, undefined, { runner });
}

test("full indices include closed shaders and resolved packages without crossing project roots", async (t) => {
  const root = fixtureTree(t, { ...projectSources("First"), ...projectSources("Second") });
  const roots = [path.join(root, "First"), path.join(root, "Second")];
  const analyses = analysesOf(roots.map(read));
  const results = await Promise.all(roots.map((projectRoot) => analyses.projectIndex(projectRoot)));
  for (const [i, index] of results.entries()) {
    const tag = i === 0 ? "First" : "Second";
    const other = i === 0 ? "Second" : "First";
    assert.ok(index);
    assert.equal(index.projectRoot, roots[i]);
    assert.deepEqual([...index.files.keys()], [
      "Assets/Shaders/Actual.inc", shader, assetHeader, "Assets/Unhosted.hlsl", packageHeader,
    ]);
    assert.deepEqual(index.unreadableFiles, []);
    assert.deepEqual(index.units.map(({ fileId, pass }) => [fileId, pass]), [
      [shader, { subShader: 0, pass: 0 }], ["Assets/Unhosted.hlsl", null],
    ]);
    const [program] = index.units;
    assert.ok(index.files.get(shader)?.some(({ targetFileId }) => targetFileId === "Assets/Unhosted.hlsl"));
    assert.ok(!program.includes.some(({ targetFileId }) => targetFileId === "Assets/Unhosted.hlsl"));
    assert.ok(program.dependencies.has(packageHeader));
    assert.deepEqual(program.files.get(packageHeader)?.map(({ name }) => name), [`Package${tag}`]);
    assert.ok(![...program.files.values()].some((rows) => rows.some(({ name }) => name.endsWith(other))));
  }
  const changed = path.join(roots[0], "Assets/Unhosted.hlsl");
  writeFile(changed, "float OnlyInFirst;");
  analyses.fileChanged(pathToFileURL(changed).href);
  const first = await analyses.projectIndex(roots[0]);
  const second = await analyses.projectIndex(roots[1]);
  assert.ok(first && second && results[1]);
  assert.ok(first.units.some(({ files }) => files.get("Assets/Unhosted.hlsl")?.some(({ name }) => name === "OnlyInFirst")));
  assert.equal(second.units[0], results[1].units[0]);
  assert.equal(await analyses.projectIndex(root), null);
});

test("a full rebuild takes the open buffer and returns to the disk after close", async (t) => {
  const root = fixtureTree(t, projectSources("Game"));
  const projectRoot = path.join(root, "Game");
  const analyses = analysesOf([read(projectRoot)]);
  const uri = pathToFileURL(path.join(projectRoot, assetHeader)).href;
  const symbols = async () => {
    const index = await analyses.projectIndex(projectRoot);
    const file = index?.units.find(({ fileId }) => fileId === shader)?.files.get(assetHeader);
    assert.ok(file);
    return file.map(({ name }) => name);
  };
  analyses.setDocument(uri, "float LocalGame() { return PackageGame(); }\nfloat Unsaved;", 1);
  assert.deepEqual(await symbols(), ["LocalGame", "Unsaved"]);
  analyses.closeDocument(uri);
  assert.deepEqual(await symbols(), ["LocalGame"]);
  assert.equal(await analyses.projectIndex(projectRoot, () => false), null);
});

test("incremental rows and reverse lookups agree with a fresh index through editor and disk changes", async (t) => {
  const main = "Assets/Shaders/Main.shader";
  const helper = "Assets/Shaders/Helper.hlsl";
  const builtin = "<BUILTIN>/Shared.cginc";
  const local = "Assets/Shaders/Shared.cginc";
  const moved = "Assets/Shaders/Moved.cginc";
  const added = "Assets/Shaders/Later.hlsl";
  const quiet = "Assets/Shaders/Quiet.hlsl";
  const extra = "Assets/Shaders/Extra.inc";
  const untouched = "Assets/Unrelated.compute";
  const shaderText = (shared: string) => [
    'Shader "Test/Incremental" { SubShader { Pass {',
    "HLSLPROGRAM",
    `#include "${shared}"`,
    '#include "Helper.hlsl"',
    '#include "Later.hlsl"',
    "#if 0",
    '#include "Quiet.hlsl"',
    "#endif",
    "float Entry() { return Shared() + Helper(); }",
    "ENDHLSL",
    "} } }",
  ].join("\n");
  const editorResources = process.platform === "darwin" ? "Unity.app/Contents/Resources" : "Editor/Data/Resources";
  const root = fixtureTree(t, {
    ...unityProject("Game"),
    [`Game/${main}`]: shaderText("Shared.cginc"),
    [`Game/${helper}`]: '#include "Extra.inc"\nfloat Helper() { return Extra(); }',
    [`Game/${extra}`]: "float Extra() { return 1; }",
    [`Game/${untouched}`]: "float Unrelated;",
    [`Editor/${editorResources}/CGIncludes/Shared.cginc`]: "float Shared() { return 1; }",
  });
  const projectRoot = path.join(root, "Game");
  const project = { ...read(projectRoot), editorPath: path.join(root, "Editor") };
  const makeAnalyses = () => analysesOf([project]);
  const analyses = makeAnalyses();
  const diskPath = (id: string) => path.join(projectRoot, id);
  const uri = (id: string) => pathToFileURL(diskPath(id)).href;
  const overlay = new Map<string, { text: string; version: number }>();
  const edit = (id: string, text: string, version: number) => {
    overlay.set(id, { text, version });
    analyses.setDocument(uri(id), text, version);
  };
  const close = (id: string) => {
    overlay.delete(id);
    analyses.closeDocument(uri(id));
  };
  const write = (id: string, text: string) => {
    writeFile(diskPath(id), text);
    analyses.fileChanged(uri(id));
  };
  const compare = async () => {
    const fresh = makeAnalyses();
    for (const [id, { text, version }] of overlay) fresh.setDocument(uri(id), text, version);
    const index = await analyses.projectIndex(projectRoot);
    assert.ok(index);
    assert.deepEqual(index, await fresh.projectIndex(projectRoot));
    return index;
  };

  let index = await compare();
  const unrelated = index.units.find(({ fileId }) => fileId === untouched);
  const mainUnit = () => index.units.find(({ fileId }) => fileId === main);
  const check = async (changed: boolean) => {
    const before = mainUnit();
    index = await compare();
    assert.equal(index.units.find(({ fileId }) => fileId === untouched), unrelated);
    if (changed) assert.notEqual(mainUnit(), before);
    else assert.equal(mainUnit(), before);
  };
  assert.ok(index.includedBy.has(builtin));
  assert.ok(index.triedBy.has(local));
  assert.ok(index.triedBy.has(added));
  assert.ok(!index.includedBy.has(local) && !index.triedBy.has(builtin));
  await check(false);

  const stale = analyses.projectIndex(projectRoot);
  edit(helper, "float Helper() { return 4; }\nfloat Unsaved;", 1);
  assert.equal(await stale, null);
  await check(true);
  assert.ok(mainUnit()?.files.get(helper)?.some(({ name }) => name === "Unsaved"));
  assert.ok(!index.files.has(extra));
  close(helper);
  await check(true);
  assert.ok(index.files.has(extra));
  assert.ok(!mainUnit()?.files.get(helper)?.some(({ name }) => name === "Unsaved"));

  // Text outside the shader-extension watch list is still an observed input.
  writeFile(diskPath(extra), "float Extra() { return 2; }\nfloat FromDisk;");
  await check(true);
  assert.ok(mainUnit()?.files.get(extra)?.some(({ name }) => name === "FromDisk"));
  write(quiet, "float Quiet;");
  await check(false);
  assert.ok(index.files.get(main)?.some(({ targetFileId }) => targetFileId === quiet));
  assert.ok(!index.includedBy.has(quiet) && !index.triedBy.has(quiet));
  write(added, "float Later;");
  await check(true);
  assert.ok(index.includedBy.has(added) && !index.triedBy.has(added));

  write(local, "float Shared() { return 2; }\nfloat LocalMarker;");
  await check(true);
  assert.ok(index.includedBy.has(local) && !index.includedBy.has(builtin));
  assert.ok(index.units.some(({ fileId }) => fileId === builtin));
  fs.renameSync(diskPath(local), diskPath(moved));
  analyses.fileChanged(uri(local));
  analyses.fileChanged(uri(moved));
  await check(true);
  assert.ok(index.includedBy.has(builtin) && index.triedBy.has(local) && !index.files.has(local) && index.files.has(moved));
  edit(main, shaderText("Moved.cginc"), 1);
  await check(true);
  assert.ok(index.includedBy.has(moved) && !index.includedBy.has(builtin));
  close(main);
  await check(true);
  assert.ok(index.includedBy.has(builtin) && !index.includedBy.has(moved));
  fs.unlinkSync(diskPath(added));
  analyses.fileChanged(uri(added));
  await check(true);
  assert.ok(index.triedBy.has(added) && !index.includedBy.has(added) && !index.files.has(added));
});

test("edits during the first index leave it running, and the next one starts from it", async (t) => {
  const main = "Assets/Main.shader";
  const root = fixtureTree(t, { ...unityProject("Game"), [`Game/${main}`]: "// 0" });
  const projectRoot = path.join(root, "Game");
  const runs: { text?: string; signal: AbortSignal; current: () => boolean; progress: (done: number) => void; finish: (index: object | null) => void }[] = [];
  const statuses: string[] = [];
  let started: () => void = () => undefined;
  const nextRun = () => new Promise<void>((resolve) => (started = resolve));
  const analyses = new ProjectAnalyses<object>([read(projectRoot)], process.platform, undefined, {
    runner: {
      run: (job, signal, current, progress) => new Promise((finish) => {
        runs.push({ text: job.openDocuments.get(main), signal, current, finish, progress: (done) => progress({ state: "indexing", done, total: 9 }) });
        started();
      }),
      dispose: () => undefined,
    },
    status: ({ state, done, total }) => statuses.push(`${state} ${done}/${total}`),
  });
  t.after(() => analyses.dispose());
  const edit = (version: number) => analyses.setDocument(pathToFileURL(path.join(projectRoot, main)).href, `// ${version}`, version);
  let running = nextRun();
  analyses.startIndexing();
  await running;
  runs[0].progress(4);
  edit(1);
  running = nextRun();
  // Longer than the wait before a new index.
  await new Promise((resolve) => setTimeout(resolve, 500));
  assert.equal(runs.length, 1);
  assert.ok(!runs[0].signal.aborted && runs[0].current());
  runs[0].progress(5);
  assert.deepEqual(statuses, ["indexing 0/null", "indexing 4/9", "indexing 5/9"]);

  runs[0].finish({});
  await running;
  assert.equal(runs[1].text, "// 1");
  assert.ok(!statuses.some((status) => status.startsWith("ready")));
  // A snapshot to start from exists now, so an edit replaces the run.
  running = nextRun();
  edit(2);
  assert.ok(runs[1].signal.aborted);
  runs[1].finish(null);
  await running;
  assert.equal(runs[2].text, "// 2");
  runs[2].progress(9);
  runs[2].finish({});
  assert.ok(await analyses.projectIndex(projectRoot));
  assert.equal(statuses.at(-1), "ready 9/9");
});

test("a changed external macro declaration is in the index without another analysis of the units that test the name", async (t) => {
  const reader = "Assets/Reader.hlsl";
  const definition = "Assets/Flags.hlsl";
  const stable = "Assets/Stable.hlsl";
  const root = fixtureTree(t, {
    ...unityProject("Game"),
    [`Game/${reader}`]: "#if defined(FEATURE)\nfloat Active;\n#endif\nfloat Reader;",
    [`Game/${definition}`]: "#define OTHER 1",
    [`Game/${stable}`]: "float Stable;",
  });
  const projectRoot = path.join(root, "Game");
  const project = read(projectRoot);
  const analyses = analysesOf([project]);
  const before = await analyses.projectIndex(projectRoot);
  assert.ok(before);
  assert.ok(!before.includedBy.has(definition));
  const file = path.join(projectRoot, definition);
  writeFile(file, "#define FEATURE 1");
  analyses.fileChanged(pathToFileURL(file).href);
  const after = await analyses.projectIndex(projectRoot);
  assert.ok(after);
  assert.deepEqual(after, await analysesOf([project]).projectIndex(projectRoot));
  const unitOf = (index: typeof after, id: string) => index.units.find(({ fileId }) => fileId === id);
  assert.equal(unitOf(after, stable), unitOf(before, stable));
  assert.equal(unitOf(after, reader), unitOf(before, reader));
  assert.deepEqual(after.observations.declarations.get("FEATURE")?.map(({ fileId }) => fileId), [definition]);
  assert.ok(unitOf(after, definition)?.files.get(definition)?.some(({ name, kind }) => name === "FEATURE" && kind === "macro"));
});
