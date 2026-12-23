import assert from "node:assert/strict";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { symbolDetail, symbolSearch } from "../src/features/symbols";
import { IndexWorker } from "../src/indexing/index-worker-client";
import { ProjectAnalyses } from "../src/project/project-analyses";
import type { SymbolSearch, SymbolSearchParams } from "../src/protocol";
import { testProject } from "./fixture-tree";

const pass = (name: string, ...lines: string[]) => ["Pass", "{", `Name "${name}"`, "HLSLPROGRAM", ...lines, "ENDHLSL", "}"];
const FILES = {
  "Project/Assets/Main.shader": ['Shader "Test/Main"', "{", "SubShader", "{", ...pass("Forward", "#pragma multi_compile _ _LIT", '#include "Lib.hlsl"', "float4 frag() : SV_Target { return Light(1); }"),
    ...pass("Shadow", '#include "Lib.hlsl"', '#include "Other.hlsl"'), "}", "}"].join("\n"),
  "Project/Assets/Lib.hlsl": ["// The brightness of the sun.", "// Not in shadows.", "float Light(float x) { return x; }", "float3 Light(float3 x, float scale) { return x * scale; }", "float LightColor;",
    "#define LIGHT(x) \\", "    Light(x)", "struct SunLight { float power; };"].join("\n"),
  "Project/Assets/Other.hlsl": "half Light(int x) { return x; }\nfloat nothing;",
  "Project/Packages/com.example.mine/package.json": '{ "name": "com.example.mine", "version": "1.0.0" }',
  "Project/Packages/com.example.mine/Mine.hlsl": "float Light(float x) { return 0; }",
};
const worker = fileURLToPath(new URL("../src/indexing/index-worker.ts", import.meta.url));

async function open(t: TestContext) {
  const project = { ...testProject(t, FILES), packages: [] as { name: string; version: string; source: string; path: string; readOnly: boolean }[] };
  project.packages.push({ name: "com.example.mine", version: "1.0.0", source: "registry", path: path.join(project.root, "Packages", "com.example.mine"), readOnly: true });
  const analyses = new ProjectAnalyses([project], process.platform, undefined, { runner: new IndexWorker(worker) });
  t.after(() => analyses.dispose());
  const { signal } = new AbortController();
  const search = async (query: string, wanted: Partial<SymbolSearchParams> = {}) =>
    (await symbolSearch(analyses, { projectRoot: project.root, query, places: [], kinds: [], byKind: false, limit: 100, ...wanted }, signal))!;
  const uri = (file: string) => pathToFileURL(path.join(project.root, file)).href;
  return { project, analyses, search, uri, detail: (name: string, at?: [file: string, line: number]) =>
    symbolDetail(analyses, { projectRoot: project.root, name, place: at ? { uri: uri(at[0]), line: at[1] } : null }, signal, () => true) };
}
const rows = ({ symbols }: SymbolSearch) => symbols.map(({ name, kind, count }) => `${kind} ${name} ${count}`);

test("symbols are found by name, signature, comment and path, and the names come first", async (t) => {
  const { project, analyses, search } = await open(t);
  assert.deepEqual(await search("light"), { state: "indexing", total: 0, unfiltered: 0, places: [], kinds: [], symbols: [] });
  assert.ok(await analyses.projectIndex(project.root));
  const light = await search(" LIGHT ");
  assert.deepEqual([light.state, rows(light)], ["ready", ["macro LIGHT 1", "function Light 4", "variable LightColor 1", "struct SunLight 1"]]);
  assert.equal(light.symbols[1].about, "The brightness of the sun.\nNot in shadows.");
  assert.deepEqual(rows(await search("Light")).slice(0, 2), ["function Light 4", "macro LIGHT 1"]);
  assert.deepEqual(light.symbols[1].definitions.map(({ file, line, character, title }) => [file, line, character, title]), [
    ["Assets/Lib.hlsl", 2, 6, "float Light(float x)"], ["Assets/Lib.hlsl", 3, 7, "float3 Light(float3 x, float scale)"],
    ["Assets/Other.hlsl", 0, 5, "half Light(int x)"], ["Packages/com.example.mine/Mine.hlsl", 0, 6, "float Light(float x)"],
  ]);
  assert.deepEqual(rows(await search("brightness sun")), ["function Light 4"]);
  assert.deepEqual(rows(await search("float3 scale")), ["function Light 4"]);
  assert.deepEqual(rows(await search("other.hlsl nothing")), ["variable nothing 1"]);
  assert.deepEqual(rows(await search("multi_compile")), ["keyword _LIT 1"]);
  assert.equal(await symbolSearch(analyses, { projectRoot: path.join(project.root, "Gone"), query: "", places: [], kinds: [], byKind: false, limit: 1 }, new AbortController().signal), null);
});

test("filters count what each choice leaves, tell what they leave out, and reach rows past the first ones", async (t) => {
  const { project, analyses, search } = await open(t);
  assert.ok(await analyses.projectIndex(project.root));
  const mine = await search("light", { places: ["Packages/com.example.mine"] });
  assert.deepEqual([rows(mine), mine.total, mine.unfiltered], [["function Light 1"], 1, 4]);
  assert.deepEqual(mine.places, [{ id: "Assets", count: 4 }, { id: "Packages/com.example.mine", count: 1 }]);
  assert.deepEqual(mine.kinds, [{ id: "function", count: 1 }]);
  const none = await search("light", { places: ["Packages/com.example.mine"], kinds: ["struct"] });
  assert.deepEqual([none.total, none.unfiltered], [0, 4]);
  assert.deepEqual(rows(await search("light", { kinds: ["struct"], limit: 1 })), ["struct SunLight 1"]);
  assert.deepEqual(rows(await search("light", { byKind: true })), ["function Light 4", "struct SunLight 1", "macro LIGHT 1", "variable LightColor 1"]);
});

test("a name has all its definitions, and those of the pass the editor shows are told", async (t) => {
  const { project, analyses, detail, uri, search } = await open(t);
  assert.ok(await analyses.projectIndex(project.root));
  assert.deepEqual((await detail("LIGHT"))!.definitions.map(({ kind, code, inPass }) => [kind, code, inPass]), [["macro", "#define LIGHT(x) \\\n    Light(x)", false]]);
  const main = "Assets/Main.shader";
  analyses.setDocument(uri(main), FILES[`Project/${main}`], 1);
  const inPass = async (line: number) => {
    const { program, definitions } = (await detail("Light", [main, line]))!;
    return [program?.pass?.name, definitions.map((each) => each.inPass)];
  };
  assert.deepEqual(await inPass(10), ["Forward", [true, true, false, false]]);
  assert.deepEqual(await inPass(18), ["Shadow", [true, true, true, false]]);
  // A change is indexed: the last index answers meanwhile.
  await analyses.projectIndex(project.root);
  analyses.setDocument(uri(main), `${FILES[`Project/${main}`]}\n`, 2);
  const meanwhile = await search("nothing");
  assert.deepEqual([meanwhile.state, rows(meanwhile)], ["indexing", ["variable nothing 1"]]);
  assert.deepEqual((await detail("gone"))!.definitions, []);
});
