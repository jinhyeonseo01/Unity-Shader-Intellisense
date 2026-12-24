import assert from "node:assert/strict";
import { test } from "node:test";
import { buildProjectIndex } from "../src/indexing/project-index";
import { reviewedDescription, TRANSLATIONS } from "../src/indexing/symbol-description";
import { symbolQuery } from "../src/indexing/symbol-search";
import { setLanguage } from "../src/messages";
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
