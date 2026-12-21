import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { serialize } from "node:v8";
import { indexCacheFile, indexCacheIdentity, readIndexCache } from "../src/indexing/index-cache";
import { runIndexJob, type IndexJob, type IndexProgress } from "../src/indexing/index-job";
import { IndexWorker } from "../src/indexing/index-worker-client";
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
  const summary = await first.run(job, signal, () => true, () => undefined);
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

  const refreshed = await recovered.run(job, signal, () => true, () => undefined);
  assert.deepEqual(refreshed, summary);
  const saved = await readSaved();
  assert.equal(saved.index?.observations.sources.get(library), changed);
  assert.deepEqual(saved.index, await runIndexJob(job, null, () => true));
  recovered.dispose();

  const afterCrash = new IndexWorker(filename, directory);
  t.after(() => afterCrash.dispose());
  await writeFile(file + ".interrupted.tmp", initialFile);
  await writeFile(file, initialFile.subarray(0, 40));
  const progress: IndexProgress[] = [];
  const rebuilt = await afterCrash.run(job, signal, () => true, (step) => progress.push(step));
  assert.deepEqual(rebuilt, summary);
  assert.equal(progress[0]?.state, "recovering");
  assert.equal(progress.at(-1)?.done, progress.at(-1)?.total);
  assert.deepEqual(await readSaved(), saved);
});

test("the cache rejects the old headerless format before decoding its snapshot", async (t) => {
  const project = testProject(t, {});
  const file = path.join(project.root, "legacy.index");
  const payload = serialize({ identity: "old", index: {} });
  await writeFile(file, Buffer.concat([createHash("sha256").update(payload).digest(), payload]));
  assert.deepEqual(await readIndexCache(file, "current", project.root), { index: null, damaged: true });
});
