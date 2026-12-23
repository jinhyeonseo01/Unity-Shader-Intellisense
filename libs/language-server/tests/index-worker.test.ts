import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { serialize } from "node:v8";
import { indexCacheFile, indexCacheIdentity, readIndexCache } from "../src/indexing/index-cache";
import { runIndexJob, type IndexJob } from "../src/indexing/index-job";
import type { IndexProgress } from "../src/protocol";
import { IndexWorker } from "../src/indexing/index-worker-client";
import { ProjectAnalyses } from "../src/project/project-analyses";
import { MAIN_SHADER, testProject } from "./fixture-tree";

const filename = fileURLToPath(new URL("../src/indexing/index-worker.ts", import.meta.url));
const library = "Assets/Lib.hlsl";
const original = "float Scaled(float value) { return value * SCALE; }\n";
const changed = original.replace("value * SCALE", "value + SCALE");

test("the worker publishes a whole current cache, keeps dirty buffers in memory and recovers a truncated cache", async (t) => {
  const project = testProject(t, {
    "Project/Assets/Main.shader": MAIN_SHADER,
    [`Project/${library}`]: original,
  });
  const directory = path.join(project.root, ".index-tests");
  const job: IndexJob = { project, platform: process.platform, openDocuments: new Map() };
  const file = indexCacheFile(directory, project.root, job.platform);
  const identity = indexCacheIdentity(job, createHash("sha256").update(await readFile(filename)).digest("hex"));
  const first = new IndexWorker(filename, directory);
  const recovered = new IndexWorker(filename, directory);
  t.after(() => { first.dispose(); recovered.dispose(); });

  const signal = new AbortController().signal;
  const readSaved = () => readIndexCache(file, identity, project.root);
  const progress: IndexProgress[] = [];
  const report = (step: IndexProgress) => progress.push(step);
  const summary = await first.run(job, signal, () => true, report);
  assert.deepEqual(progress[0], { state: "indexing", done: 0, total: 2 });
  assert.deepEqual(progress.at(-1), { state: "indexing", done: 2, total: 2 });
  assert.deepEqual(summary?.fileIds, [library, "Assets/Main.shader"]);
  const before = await readSaved();
  assert.ok(before.index);
  assert.equal(before.index.observations.sources.get(library), original);
  const initialFile = await readFile(file);

  const dirty: IndexJob = { ...job, openDocuments: new Map([[library, changed], ["Assets/Unsaved.hlsl", "float InMemory;"]]) };
  const dirtyIndex = await first.run(dirty, signal, () => true, () => undefined);
  assert.ok(dirtyIndex?.fileIds.includes("Assets/Unsaved.hlsl"));
  assert.deepEqual(await readFile(file), initialFile);

  await writeFile(path.join(project.root, library), changed);
  let current = true;
  const lateResult = await first.run(job, signal, () => current, ({ done, total }) => {
    if (total !== null && done === total) current = false;
  });
  assert.equal(current, false);
  assert.equal(lateResult, null);
  assert.deepEqual(await readFile(file), initialFile);
  first.dispose();

  const checkRecovery = () => {
    assert.deepEqual(progress[0], { state: "recovering", done: 0, total: null });
    assert.deepEqual(progress[1], { state: "recovering", done: 0, total: 2 });
    assert.deepEqual(progress.at(-1), { state: "recovering", done: 2, total: 2 });
  };
  progress.length = 0;
  const refreshed = await recovered.run(job, signal, () => true, report);
  checkRecovery();
  assert.deepEqual(refreshed, summary);
  const saved = await readSaved();
  assert.equal(saved.index?.observations.sources.get(library), changed);
  assert.deepEqual(saved.index, await runIndexJob(job, null, () => true));
  recovered.dispose();

  const afterCrash = new IndexWorker(filename, directory);
  t.after(() => afterCrash.dispose());
  await writeFile(file + ".interrupted.tmp", initialFile);
  await writeFile(file, initialFile.subarray(0, 40));
  progress.length = 0;
  const rebuilt = await afterCrash.run(job, signal, () => true, report);
  assert.deepEqual(rebuilt, summary);
  checkRecovery();
  assert.deepEqual((await readSaved()).index, saved.index);
});

test("the cache rejects the old headerless format before decoding its snapshot", async (t) => {
  const project = testProject(t, {});
  const file = path.join(project.root, "legacy.index");
  const payload = serialize({ identity: "old", index: {} });
  await writeFile(file, Buffer.concat([createHash("sha256").update(payload).digest(), payload]));
  assert.deepEqual(await readIndexCache(file, "current", project.root), { index: null, damaged: true });
});

test("a shared worker exit withdraws every ready snapshot until its project rebuilds", async (t) => {
  const a = testProject(t, {});
  const b = testProject(t, {});
  const crashing = path.join(a.root, "crashing-worker.cjs");
  await writeFile(crashing, `
    const { parentPort } = require("node:worker_threads");
    parentPort.on("message", ({ type, id, job }) => {
      if (type === "search") process.exit(1);
      if (type !== "build") return;
      const summary = { projectRoot: job.project.root, fileIds: [], unitCount: 0, unreadableFiles: [] };
      parentPort.postMessage({ type: "prepared", id, snapshot: id, built: { summary, usage: {} }, staged: null, restored: null });
    });
  `);
  const failures: string[] = [];
  const analyses = new ProjectAnalyses([a, b], process.platform, undefined, {
    runner: new IndexWorker(crashing),
    status: ({ projectRoot, state }) => { if (state === "failed") failures.push(projectRoot); },
  });
  t.after(() => analyses.dispose());
  for (const { root } of [a, b]) assert.ok(await analyses.projectIndex(root));
  const [first, second] = analyses.indexScopes();
  assert.equal(await analyses.searchIndex(first, { kind: "symbols", name: "X" }, new AbortController().signal), null);
  assert.ok(first.signal?.aborted && second.signal?.aborted);
  assert.deepEqual(failures, [a.root, b.root]);
  assert.ok(await analyses.projectIndex(b.root));
  assert.deepEqual(analyses.indexScopes().map(({ status }) => status), ["failed", "ready"]);
});

test("an index that is built again takes nothing over, leaves other projects alone, and goes on through edits", async (t) => {
  const files = { "Project/Assets/Main.shader": MAIN_SHADER, [`Project/${library}`]: original };
  const [project, other] = [testProject(t, files), testProject(t, files)];
  const off = { ...testProject(t, {}), indexEnabled: false };
  const directory = path.join(project.root, ".index-tests");
  const [file, otherFile] = [project, other].map(({ root }) => indexCacheFile(directory, root, process.platform));
  const analyses = new ProjectAnalyses([project, other, off], process.platform, undefined, { runner: new IndexWorker(filename, directory) });
  t.after(() => analyses.dispose());
  await Promise.all([project, other].map(({ root }) => analyses.projectIndex(root)));
  const usage = (at = 0) => analyses.resourceUsage().projects[at].index!;
  const [first, kept] = [usage(), await stat(otherFile)];
  const symbols = async () => (await analyses.searchIndex(analyses.indexScopes()[0], { kind: "symbols", name: "scaled" }, new AbortController().signal));
  const found = await symbols();

  assert.equal(analyses.rebuildIndex(project.root), first.file!.bytes);
  await assert.rejects(stat(file));
  assert.deepEqual(analyses.indexScopes().map(({ status }) => status), ["indexing", "ready", "off"]);
  assert.ok(await analyses.projectIndex(project.root));
  assert.deepEqual([usage().reusedUnits, usage().origin, usage().units], [0, "rebuilt", first.units]);
  assert.ok((await stat(file)).size > 0);
  assert.deepEqual(await symbols(), found);
  assert.equal((await stat(otherFile)).mtimeMs, kept.mtimeMs);

  // An edit does not start it over: the next index takes its units over.
  analyses.rebuildIndex(project.root);
  const building = analyses.projectIndex(project.root);
  await new Promise((resolve) => setImmediate(resolve));
  analyses.setDocument(pathToFileURL(path.join(project.root, library)).href, `${original}float Added;`, 1);
  assert.equal(await building, null);
  assert.ok(await analyses.projectIndex(project.root));
  assert.equal(usage().origin, "rebuilt");
  assert.deepEqual([analyses.rebuildIndex(off.root), analyses.rebuildIndex(path.join(project.root, "Gone"))], [null, null]);
});

test("an unchanged project keeps its snapshot and leaves the cache file alone, and a save stores the new text", async (t) => {
  const project = testProject(t, { "Project/Assets/Main.shader": MAIN_SHADER, [`Project/${library}`]: original, "Project/Assets/Tool.cs": "class Tool {}\n" });
  const directory = path.join(project.root, ".index-tests");
  const job: IndexJob = { project, platform: process.platform, openDocuments: new Map() };
  const file = indexCacheFile(directory, project.root, job.platform);
  const signal = new AbortController().signal;
  const worker = new IndexWorker(filename, directory);
  t.after(() => worker.dispose());
  const first = await worker.run(job, signal, () => true, () => undefined);
  assert.ok(first);
  await unlink(file);
  const search = worker.search(project.root, { kind: "symbols", name: "scaled" }, signal);
  const again = await worker.run({ ...job, openDocuments: new Map([[library, original]]) }, signal, () => true, () => undefined);
  assert.equal(again, first, "the summary object stands for the snapshot");
  const found = await search;
  assert.equal(found?.kind === "symbols" && found.symbols.length, 1);
  await assert.rejects(stat(file), "nothing changed, so nothing was written");
  worker.dispose();

  const restarted = new IndexWorker(filename, directory);
  const states: string[] = [];
  const analyses = new ProjectAnalyses([project], process.platform, undefined, {
    runner: restarted, status: ({ state }) => { if (states.at(-1) !== state) states.push(state); },
  });
  t.after(() => analyses.dispose());
  const uri = (id: string) => pathToFileURL(path.join(project.root, id)).href;
  analyses.startIndexing();
  assert.ok(await analyses.projectIndex(project.root));
  const [scope] = analyses.indexScopes();
  analyses.setDocument(uri(library), original.replaceAll("\n", "\r\n"), 1);
  analyses.setDocument(uri("Assets/Tool.cs"), "class Tool {}\n", 1);
  analyses.closeDocument(uri("Assets/Tool.cs"));
  assert.equal(scope.signal?.aborted, false, "opening and closing an unchanged file is no change");
  analyses.setDocument(uri(library), changed, 2);
  assert.equal(scope.signal?.aborted, true);
  assert.ok(await analyses.projectIndex(project.root));
  const edited = analyses.indexScopes()[0];
  await writeFile(path.join(project.root, library), changed);
  states.length = 0;
  const written = () => restarted.usage(project.root)?.file;
  const beforeSave = written();
  analyses.documentSaved(uri(library));
  const identity = indexCacheIdentity(job, createHash("sha256").update(await readFile(filename)).digest("hex"));
  // Not by reading the file: Windows does not replace one that is open.
  for (const end = Date.now() + 10_000; written() === beforeSave && Date.now() < end;) await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal((await readIndexCache(file, identity, project.root)).index?.observations.sources.get(library), changed);
  assert.equal(edited.signal?.aborted, false);
  assert.deepEqual(states, []);
});
