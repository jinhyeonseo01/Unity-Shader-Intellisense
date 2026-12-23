import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { projectReferences, workspaceSymbols } from "../src/features/project-search";
import type { IndexRunner, ReportProgress } from "../src/indexing/index-job";
import { IndexWorker } from "../src/indexing/index-worker-client";
import { ProjectAnalyses } from "../src/project/project-analyses";
import { testProject } from "./fixture-tree";

const library = "Assets/Lib.hlsl";
const libText = "float Choose(float x) { return x; }\nfloat3 Choose(float3 x) { return x; }\n#define SCALE(x) ((x) + 1)\n";
const filename = fileURLToPath(new URL("../src/indexing/index-worker.ts", import.meta.url));
const live = () => true;
const signal = new AbortController().signal;

test("the current worker snapshot finds closed variant and macro references with exact bindings", async (t) => {
  const project = testProject(t, {
    [`Project/${library}`]: libText,
    "Project/Assets/Closed.shader": [
      'Shader "Test/Closed" { SubShader { Pass {',
      "HLSLPROGRAM",
      "#pragma shader_feature_local _ A",
      "#pragma shader_feature_local _ B",
      '#define HEADER "Lib.hlsl"',
      "#if defined(A) && defined(B)",
      "#include HEADER",
      "#define CAT(a,b) a ## b",
      "float Variant() { return CAT(Choo,se)(SCALE(1.0)); }",
      "float3 Another() { return Choose(float3(1,2,3)); }",
      "#endif",
      "ENDHLSL",
      "} } }",
    ].join("\n"),
    "Project/Assets/Exclusive.shader": [
      'Shader "Test/Exclusive" { SubShader { Pass {',
      "HLSLPROGRAM",
      '#include "Lib.hlsl"',
      "#pragma multi_compile A B",
      "#if defined(A) && defined(B)",
      "float Impossible() { return Choose(1.0); }",
      "#endif",
      "ENDHLSL",
      "} } }",
    ].join("\n"),
    "Project/Assets/Other.compute": "float Choose(float x) { return x; }\nfloat SameName() { return Choose(1.0); }",
  });
  const worker = new IndexWorker(filename);
  const analyses = new ProjectAnalyses([project], process.platform, undefined, { runner: worker });
  t.after(() => analyses.dispose());
  const uri = (fileId: string) => pathToFileURL(path.join(project.root, fileId)).href;
  const references = (line: number, character: number, includeDeclaration = false) =>
    projectReferences(analyses, uri(library), { line, character }, includeDeclaration, signal, live);
  analyses.setDocument(uri(library), libText, 1);
  assert.ok(await analyses.projectIndex(project.root));

  const chosen = await references(0, 7);
  assert.deepEqual(chosen.locations.map(({ uri, range }) => [uri, range.start.line, range.start.character]),
    [[uri("Assets/Closed.shader"), 8, 25]]);
  assert.equal(chosen.scope?.state, "ready");
  const macro = await references(2, 9);
  assert.deepEqual(macro.locations.map(({ uri, range }) => [uri, range.start.line, range.start.character]),
    [[uri("Assets/Closed.shader"), 8, 38]]);
  const withDecl = await references(0, 7, true);
  assert.ok(withDecl.locations.some(({ uri: result, range }) => result === uri(library) && range.start.line === 0));
  const symbols = await workspaceSymbols(analyses, "choose", signal);
  assert.deepEqual(symbols.symbols.map(({ location }) => [location.uri, location.range.start.line]).sort(),
    [[uri(library), 0], [uri(library), 1], [uri("Assets/Other.compute"), 0]].sort());

  const scope = analyses.indexScopes()[0];
  const stale = analyses.searchIndex(scope, { kind: "symbols", name: "choose" }, signal);
  analyses.setDocument(uri(library), libText.replace("Choose", "Changed"), 2);
  assert.equal(scope.signal?.aborted, true);
  assert.equal(await stale, null);
  assert.equal((await references(0, 7)).scope?.total, null);
  assert.deepEqual((await workspaceSymbols(analyses, "choose", signal)).symbols, []);
  assert.ok(await analyses.projectIndex(project.root));
  assert.deepEqual((await references(0, 7)).locations, []);
  assert.equal((await workspaceSymbols(analyses, "changed", signal)).symbols.length, 1);
});

test("a search reaches every unit before a second variant of one, and follows macros to the variants that matter", async (t) => {
  const groups = Array.from({ length: 7 }, (_, i) => i);
  const user = (i: number) => [
    `Shader "Test/User${i}" { SubShader { Pass {`,
    "HLSLPROGRAM",
    ...groups.map((k) => `#pragma multi_compile _ K${k}`),
    '#include "Lib.hlsl"',
    ...groups.map((k) => `#if defined(K${k})\nfloat Extra${k};\n#endif`),
    "float Use() { return Choose(1.0); }",
    "ENDHLSL",
    "} } }",
  ].join("\n");
  const project = testProject(t, {
    [`Project/${library}`]: libText,
    ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`Project/Assets/User${i}.shader`, user(i)])),
    "Package/Settings.hlsl": "#if defined(KEYWORD)\n#define ENABLED 1\n#else\n#define ENABLED 0\n#endif\n",
    "Package/Gated.hlsl": "#if ENABLED\nfloat Gated() { return Choose(1.0); }\n#endif\n",
    "Project/Assets/Gate.shader": [
      'Shader "Test/Gate" { SubShader { Pass {', "HLSLPROGRAM", "#pragma multi_compile _ KEYWORD", '#include "Lib.hlsl"',
      '#include "Packages/com.example.core/Settings.hlsl"', '#include "Packages/com.example.core/Gated.hlsl"',
      "ENDHLSL", "} } }",
    ].join("\n"),
  });
  const folder = path.resolve(project.root, "../Package");
  project.packages = [{ name: "com.example.core", path: folder, version: "1.0.0", source: "registry", readOnly: true }];
  const analyses = new ProjectAnalyses([project], process.platform, undefined, { runner: new IndexWorker(filename) });
  t.after(() => analyses.dispose());
  const uri = pathToFileURL(path.join(project.root, library)).href;
  analyses.setDocument(uri, libText, 1);
  assert.ok(await analyses.projectIndex(project.root));
  const found = await projectReferences(analyses, uri, { line: 0, character: 7 }, false, signal, live);
  assert.deepEqual(found.locations.map((location) => path.basename(fileURLToPath(location.uri))).sort(),
    ["Gated.hlsl", ...Array.from({ length: 10 }, (_, i) => `User${i}.shader`)]);
  assert.deepEqual([found.scope?.state, found.scope?.checked, found.scope?.total], ["ready", 11, 11]);
});

test("recovery reports only the current unit and the projects with searchable snapshots", async (t) => {
  const project = testProject(t, {});
  const file = pathToFileURL(path.join(project.root, library)).href;
  let report!: ReportProgress;
  let finish!: (value: object) => void;
  const runner: IndexRunner<object> = {
    run(_job, _signal, _current, progress) {
      report = progress;
      return new Promise((resolve) => { finish = resolve; });
    },
    dispose() {},
  };
  const analyses = new ProjectAnalyses([project], process.platform, undefined, { runner });
  t.after(() => analyses.dispose());
  analyses.setDocument(file, libText + "float Caller() { return Choose(1.0); }\n", 1);
  const indexing = analyses.projectIndex(project.root);
  await Promise.resolve();
  report({ state: "recovering", done: 0, total: 1 });
  const references = await projectReferences(analyses, file, { line: 0, character: 7 }, false, signal, live);
  assert.deepEqual(references.locations.map(({ range }) => range.start.line), [3]);
  assert.deepEqual(references.scope, { kind: "references", state: "recovering", checked: 1, total: null });
  assert.deepEqual((await workspaceSymbols(analyses, "choose", signal)).scope,
    { kind: "symbols", state: "recovering", checked: 0, total: 1 });
  finish({});
  await indexing;
});
