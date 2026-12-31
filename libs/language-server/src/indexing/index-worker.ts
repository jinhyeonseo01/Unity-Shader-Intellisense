import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setImmediate } from "node:timers/promises";
import { getHeapStatistics } from "node:v8";
import { parentPort, workerData } from "node:worker_threads";
import { setLanguage } from "../messages";
import { diskProjectHost, normalizedSource, ProjectFiles } from "../project/project-files";
import { trialSourceChanged } from "./auto-include";
import { includeCatalog } from "./include-plans";
import { discardIndexCache, indexCacheIdentity, readIndexCache, stageIndexCache } from "./index-cache";
import { buildUsage, indexSummary, runIndexJob, type BuildUsage } from "./index-job";
import { searchIndex } from "./index-search";
import { variantSourceChanged } from "./variant-check";
import { outlivesSnapshot, type CacheFile, type FromIndexWorker, type IndexBuild, type IndexSearch, type ToIndexWorker } from "./index-worker-messages";
import type { ProjectIndex } from "./project-index";
import type { UnityProject } from "../protocol";

const port = parentPort;
if (!port) throw new Error("The index worker needs a parent port.");
const send = (message: FromIndexWorker) => port.postMessage(message);
const { filename, language } = workerData as { filename: string; language: string };
// A thread has modules of its own, so it is told the language too.
setLanguage(language);
// The packaged worker is one bundle, so a change to any analysis code changes the identity.
const engine = readFile(filename)
  .then((bytes) => createHash("sha256").update(bytes).digest("hex"));
const completed = new Map<string, { id: string; identity: string; index: ProjectIndex; usage: BuildUsage; project: UnityProject; platform: NodeJS.Platform }>();
// Snapshots whose content is already the project's cache file.
const stored = new WeakSet<ProjectIndex>();
const sendHeap = () => {
  const { used_heap_size, heap_size_limit } = getHeapStatistics();
  send({ type: "heap", heap: { bytes: used_heap_size, limit: heap_size_limit } });
};
let queue = Promise.resolve();
// Completion waits for the searches of what is being typed; a build goes on after them.
const typing = new Set<Promise<void>>();
async function yieldBuild(): Promise<void> {
  await setImmediate();
  while (typing.size) await Promise.all(typing);
}
// A check of other keywords goes on when nothing else is left to do.
const others = new Set<Promise<void>>();
async function yieldCheck(): Promise<void> {
  await setImmediate();
  while (others.size) await Promise.all(others);
}
function beforeChecks(work: Promise<void>): void {
  others.add(work);
  void work.finally(() => others.delete(work));
}
let pending: { id: string; settle: (reply: { accepted: boolean; stored: boolean }) => void } | undefined;

async function canStore(build: IndexBuild, current: () => boolean): Promise<boolean> {
  const { job } = build;
  const host = diskProjectHost(new ProjectFiles(job.project, job.platform));
  for (const [fileId, text] of [...job.openDocuments, ...job.openAssets ?? []]) {
    if (!current() || normalizedSource(await host.fetchSource(fileId)) !== normalizedSource(text)) return false;
  }
  return current();
}

async function prepare(build: IndexBuild): Promise<void> {
  const { id, job, cache } = build;
  const { root } = job.project;
  const current = () => Atomics.load(build.cancelled, 0) === 0;
  let staged: CacheFile | null = null;
  let restored: CacheFile | null = null;
  try {
    const identity = indexCacheIdentity(job, await engine);
    const retained = completed.get(root);
    let previous = retained?.identity === identity && !job.fresh ? retained.index : null;
    let recovering = false;
    if (cache && !previous && !job.fresh && current()) {
      const saved = await readIndexCache(cache.file, identity, root, () => {
        recovering = true;
        if (current()) send({ type: "progress", id, progress: { state: "recovering", done: 0, total: null } });
      });
      previous = saved.index;
      if (previous) stored.add(previous);
      restored = saved.file ?? null;
      recovering ||= saved.damaged;
    }
    let last = 0;
    const index = current() ? await runIndexJob(job, previous, current, (done, total) => {
      const now = Date.now();
      if (done !== 0 && done !== total && now - last < 80) return;
      last = now;
      send({ type: "progress", id, progress: { state: recovering ? "recovering" : "indexing", done, total } });
      sendHeap();
    }, yieldBuild) : null;
    if (index && job.project.autoInclude !== false && current()) await includeCatalog(index, current, yieldBuild);
    if (cache && index && !stored.has(index) && await canStore(build, current)) {
      try {
        staged = await stageIndexCache(cache.temporary, identity, index);
      } catch {
        // A cache write failure does not invalidate the in-memory index.
        await discardIndexCache(cache.temporary);
      }
    }
    const unchanged = !!index && retained?.identity === identity && retained.index === index;
    const usage = index && (unchanged ? retained.usage : buildUsage(index, previous, !job.fresh && (restored !== null || retained?.usage.origin === "restored")));
    sendHeap();
    const reply = await new Promise<{ accepted: boolean; stored: boolean }>((settle) => {
      pending = { id, settle };
      send({ type: "prepared", id, snapshot: unchanged ? retained.id : id, built: index && usage && current() ? { summary: indexSummary(index), usage } : null, staged, restored });
    });
    if (index && reply.stored) stored.add(index);
    // Searches of an unchanged snapshot go on.
    if (index && usage && reply.accepted && !unchanged) completed.set(root, { id, identity, index, usage, project: job.project, platform: job.platform });
  } catch (error) {
    send({ type: "error", id, message: error instanceof Error ? error.message : String(error) });
  } finally {
    if (cache && staged) await discardIndexCache(cache.temporary);
  }
}

async function search(message: IndexSearch): Promise<void> {
  const { id, root, snapshot, query, cancelled } = message;
  const saved = completed.get(root);
  const current = () => (outlivesSnapshot(query) || saved === completed.get(root)) && Atomics.load(cancelled, 0) === 0;
  try {
    const result = saved?.id === snapshot && current()
      ? await searchIndex(saved.index, saved.project, saved.platform, query, current, yieldCheck) : null;
    send({ type: "found", id, result: current() ? result : null });
  } catch (error) {
    send({ type: "error", id, message: error instanceof Error ? error.message : String(error) });
  }
}

port.on("message", (message: ToIndexWorker) => {
  if (message.type === "build") {
    queue = queue.then(() => prepare(message));
    beforeChecks(queue);
  } else if (message.type === "search") {
    const found = search(message);
    if (message.query.kind !== "variants") beforeChecks(found);
    if (message.query.kind !== "autoInclude") return;
    typing.add(found);
    void found.finally(() => typing.delete(found));
  } else if (message.type === "fileChanged") {
    trialSourceChanged(message.root, message.fileId);
    variantSourceChanged(message.root, message.fileId);
  } else if (pending?.id === message.id) {
    const { settle } = pending;
    pending = undefined;
    settle(message);
  }
});
