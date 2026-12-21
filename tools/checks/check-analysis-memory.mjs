// node --expose-gc --import ./tools/_lib/ts-register.mjs tools/checks/check-analysis-memory.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LanguageService } from "../../libs/engine/src/language-service/language-service.ts";
import { PACKAGE_SOURCE_DIRS } from "../../libs/engine/src/preprocess/include-resolver.ts";

if (!global.gc) throw new Error("Run this check with Node --expose-gc.");
const root = fileURLToPath(new URL("../../", import.meta.url));
const sourcePath = (id) => {
  for (const [prefix, dir] of Object.entries(PACKAGE_SOURCE_DIRS)) {
    if (id.startsWith(prefix + "/")) return path.join(root, dir, id.slice(prefix.length + 1));
  }
  return null;
};
const service = new LanguageService({
  fetchSource: async (id) => {
    const file = sourcePath(id);
    return file && fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
  },
  exists: (id) => {
    const file = sourcePath(id);
    return !!file && fs.statSync(file, { throwIfNoEntry: false })?.isFile() === true;
  },
  declarations: () => null,
  packageContext: async () => null,
  ready: async () => {},
  yieldAnalysis: () => new Promise((resolve) => setImmediate(resolve)),
});
const profile = { keywords: [], host: null };
const shaders = ["Lit.shader", "SimpleLit.shader", "ComplexLit.shader"].map((file) => ({
  id: "Assets/" + file,
  source: fs.readFileSync(sourcePath("Packages/com.unity.render-pipelines.universal/Shaders/" + file), "utf8"),
}));

async function memory() {
  for (let i = 0; i < 2; i++) {
    await new Promise((resolve) => setImmediate(resolve));
    global.gc();
  }
  const { heapUsed, rss } = process.memoryUsage();
  return { heapMiB: +(heapUsed / 2 ** 20).toFixed(1), rssMiB: +(rss / 2 ** 20).toFixed(1) };
}

async function publish(version) {
  for (const { id, source } of shaders) {
    service.setDocument(id, version === 1 ? source : source + "\n// edit " + version, version);
    const view = await service.fileViewWithDependencies(id, profile);
    if (!view || !view.read.files.includes(id)) throw new Error(`Could not analyze ${id}.`);
  }
}

const initial = await memory();
await publish(1);
const opened = await memory();
for (let version = 2; version <= 4; version++) await publish(version);
const edited = await memory();
for (const { id } of shaders) service.removeDocument(id);
const closed = await memory();
console.log(JSON.stringify({ initial, opened, edited, closed }));
