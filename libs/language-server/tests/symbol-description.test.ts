import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { symbolSearch } from "../src/features/symbols";
import { IndexWorker } from "../src/indexing/index-worker-client";
import { buildProjectIndex } from "../src/indexing/project-index";
import { reviewedDescription, TRANSLATIONS } from "../src/indexing/symbol-description";
import { symbolQuery } from "../src/indexing/symbol-search";
import { setLanguage } from "../src/messages";
import { ProjectAnalyses } from "../src/project/project-analyses";
import { diskProjectHost, ProjectFiles } from "../src/project/project-files";
import { testProject } from "./fixture-tree";

test("a description is in the editor's language where it is translated, and a search finds it in both", async (t) => {
  const korean = TRANSLATIONS.ko;
  t.after(() => {
    TRANSLATIONS.ko = korean;
    setLanguage(undefined);
  });
  const header = "Assets/Shared.hlsl";
  const project = testProject(t, { [`Project/${header}`]: "float Own;" });
  const unitys = "Packages/com.unity.render-pipelines.core/ShaderLibrary/SpaceTransforms.hlsl";
  const about = (name: string, fileId = unitys) => reviewedDescription("function", name, fileId)?.text;
  const english = about("TransformObjectToHClip")!;
  const other = about("TransformObjectToWorld")!;
  TRANSLATIONS.ko = { TransformObjectToHClip: "번역한 설명" };
  assert.equal(about("TransformObjectToHClip"), english);
  setLanguage("ko-KR");
  assert.deepEqual([about("TransformObjectToHClip"), about("TransformObjectToWorld"), about("TransformObjectToHClip", header)], ["번역한 설명", other, undefined]);

  const index = await buildProjectIndex({
    projectRoot: project.root, fileIds: [header], openDocuments: new Map([[header, "float Own;"]]),
    host: diskProjectHost(new ProjectFiles(project, process.platform)), keywordsFor: () => [], current: () => true,
  });
  assert.ok(index);
  const [unit] = index.units;
  const [row] = unit.files.get(header)!;
  const listed = { ...index, units: [{ ...unit, files: new Map([[unitys, [{ ...row, fileId: unitys, name: "TransformObjectToHClip", kind: "function" as const, title: "float4 TransformObjectToHClip(float3 positionOS)" }]]]) }] };
  for (const query of ["번역한", english.split(" ").slice(0, 3).join(" ")]) {
    const found = symbolQuery(listed, project, { kind: "symbolSearch", search: { query, places: [], kinds: [], byKind: false, limit: 10 } });
    assert.ok(found.kind === "symbolSearch");
    assert.deepEqual(found.symbols.map(({ name, about: text }) => [name, text]), [["TransformObjectToHClip", "번역한 설명"]], query);
  }
});

test("a name's description and the comment above it are both searched, and the description comes first", async (t) => {
  const root = "Packages/com.unity.render-pipelines.core";
  const header = root + "/ShaderLibrary/SpaceTransforms.hlsl";
  const project = testProject(t, { ["Project/" + header]: "// Deprecated.\n// Use another one.\nfloat4 TransformObjectToHClip(float3 positionOS) { return 0; }" });
  project.packages = [{ name: root.split("/")[1], version: "17.7.0", source: "embedded", path: path.join(project.root, root), readOnly: false }];
  const analyses = new ProjectAnalyses([project], process.platform, undefined, { runner: new IndexWorker(fileURLToPath(new URL("../src/indexing/index-worker.ts", import.meta.url))) });
  t.after(() => analyses.dispose());
  assert.ok(await analyses.projectIndex(project.root));
  const about = reviewedDescription("function", "TransformObjectToHClip", header)!.text;
  for (const query of ["use another one", about.split(" ").slice(0, 3).join(" ")]) {
    const found = await symbolSearch(analyses, { projectRoot: project.root, query, places: [], kinds: [], byKind: false, limit: 10 }, new AbortController().signal);
    assert.deepEqual(found!.symbols.map((each) => [each.name, each.about, each.definitions[0].comment]), [["TransformObjectToHClip", about, "Deprecated.\nUse another one."]], query);
  }
});
