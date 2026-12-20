import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { parentPort, workerData } from "node:worker_threads";
import { diskProjectHost, ProjectFiles } from "../project/project-files";
import { discardIndexCache, indexCacheIdentity, readIndexCache, stageIndexCache } from "./index-cache";
import { indexSummary, runIndexJob } from "./index-job";
import type { FromIndexWorker, IndexBuild, ToIndexWorker } from "./index-worker-messages";
import type { ProjectIndex } from "./project-index";

const port = parentPort;
if (!port) throw new Error("The index worker needs a parent port.");
const send = (message: FromIndexWorker) => port.postMessage(message);
// The packaged worker is one bundle, so a change to any analysis code changes the identity.
const engine = readFile((workerData as { filename: string }).filename)
  .then((bytes) => createHash("sha256").update(bytes).digest("hex"));
const completed = new Map<string, { identity: string; index: ProjectIndex }>();
let queue = Promise.resolve();
let pending: { id: string; settle: (accepted: boolean) => void } | undefined;

async function canStore(build: IndexBuild, current: () => boolean): Promise<boolean> {
  const { job } = build;
  const host = diskProjectHost(new ProjectFiles(job.project, job.platform));
  for (const [fileId, text] of job.openDocuments) {
    if (!current() || (await host.fetchSource(fileId))?.replace(/\r\n?/g, "\n") !== text.replace(/\r\n?/g, "\n")) return false;
  }
  return current();
}

async function prepare(build: IndexBuild): Promise<void> {
  const { id, job, cache } = build;
  const { root } = job.project;
  const current = () => Atomics.load(build.cancelled, 0) === 0;
  let staged = false;
  try {
    const identity = indexCacheIdentity(job, await engine);
    const retained = completed.get(root);
    let previous = retained?.identity === identity ? retained.index : null;
    if (cache && !previous && current()) {
      const saved = await readIndexCache(cache.file, identity, root);
      previous = saved.index;
      if (saved.damaged && current()) send({ type: "progress", id, progress: { state: "recovering", done: 0, total: null } });
    }
    let last = 0;
    const index = current() ? await runIndexJob(job, previous, current, (done, total) => {
      const now = Date.now();
      if (done !== 0 && done !== total && now - last < 80) return;
      last = now;
      send({ type: "progress", id, progress: { state: "indexing", done, total } });
    }) : null;
    if (cache && index && await canStore(build, current)) {
      try {
        await stageIndexCache(cache.temporary, identity, index);
        staged = true;
      } catch {
        // A cache write failure does not invalidate the in-memory index.
        await discardIndexCache(cache.temporary);
      }
    }
    const accepted = await new Promise<boolean>((settle) => {
      pending = { id, settle };
      send({ type: "prepared", id, summary: index && current() ? indexSummary(index) : null, staged });
    });
    if (accepted && index) completed.set(root, { identity, index });
  } catch (error) {
    send({ type: "error", id, message: error instanceof Error ? error.message : String(error) });
  } finally {
    if (cache && staged) await discardIndexCache(cache.temporary);
  }
}

port.on("message", (message: ToIndexWorker) => {
  if (message.type === "build") {
    queue = queue.then(() => prepare(message));
  } else if (pending?.id === message.id) {
    const { settle } = pending;
    pending = undefined;
    settle(message.accepted);
  }
});
