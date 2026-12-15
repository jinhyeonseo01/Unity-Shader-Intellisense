// IndexClient caches: a loaded file is fetched once; a failed
// load is not kept, so the viewer's retry fetches it again.
import { IndexClient } from "../../../src/analysis-core/index-client/index-client";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function main(): Promise<void> {
  const calls = new Map<string, number>();
  let failing = true;
  const client = new IndexClient(async (rel) => {
    calls.set(rel, (calls.get(rel) ?? 0) + 1);
    if (failing) throw new Error(`offline: ${rel}`);
    if (rel === "search.json") return { rows: [["Foo", "function", 0, 1, 1, ""]] };
    if (rel === "manifest.json") return { files: [] };
    return { symbols: [], occurrences: [], macroOccurrences: [], refs: [] };
  });

  // Failed loads: rejected (or null for a unit), and not kept.
  const firstRows = await client.searchRows().then(() => "loaded", () => "failed");
  assert(firstRows === "failed", "search rows fail while offline");
  assert((await client.unit("Packages/com.unity.render-pipelines.universal/A.hlsl")) === null, "a unit that failed to load is null");

  failing = false;
  const rows = await client.searchRows();
  assert(rows.length === 1 && rows[0][0] === "Foo", "the retry loads the search rows");
  assert(calls.get("search.json") === 2, `search.json fetched again after the failure: ${calls.get("search.json")}`);
  assert((await client.unit("Packages/com.unity.render-pipelines.universal/A.hlsl")) !== null, "the retry loads the unit");

  // Loaded files are kept.
  await client.searchRows();
  await client.manifest();
  await client.manifest();
  assert(calls.get("search.json") === 2, "a loaded file is not fetched again");
  assert(calls.get("manifest.json") === 1, "manifest fetched once");

  process.stdout.write("[check-index-client-retry] ok\n");
}

main().catch((error) => {
  process.stderr.write(`[check-index-client-retry] error: ${String(error?.stack ?? error)}\n`);
  process.exitCode = 1;
});
