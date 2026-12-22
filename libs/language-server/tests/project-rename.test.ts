import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { TextDocument } from "vscode-languageserver-textdocument";
import { renameAcrossFiles } from "../src/features/editing";
import { IndexWorker } from "../src/indexing/index-worker-client";
import type { IndexRunner } from "../src/indexing/index-job";
import { ProjectAnalyses } from "../src/project/project-analyses";
import type { ProjectIndexSummary, UnityProject } from "../src/protocol";
import { testProject } from "./fixture-tree";

const filename = fileURLToPath(new URL("../src/indexing/index-worker.ts", import.meta.url));
const lib = "Assets/Library.hlsl";
const consumer = "Assets/Consumer.shader";
const declaration = "float ProjectScale(float x) { return x; }\nfloat3 ProjectScale(float3 x) { return x; }\n";
const shader = (body: string) => ['Shader "Test/Consumer" { SubShader { Pass {', "HLSLPROGRAM", body, "ENDHLSL", "} } }"].join("\n");
const consumerText = shader([
  '#include "Library.hlsl"',
  "#pragma shader_feature_local _ A",
  "#pragma shader_feature_local _ B",
  "float Direct() { return ProjectScale(1.0); }",
  "#if defined(A) && defined(B)",
  "float Variant() { return ProjectScale(2.0); }",
  "#endif",
  "float3 Other() { return ProjectScale(float3(1,2,3)); }",
].join("\n"));
const current = () => true;

function editor(t: TestContext, project: UnityProject, afterSearch?: () => void) {
  const worker = new IndexWorker(filename);
  const runner: IndexRunner<ProjectIndexSummary> = {
    run: worker.run.bind(worker),
    async search(...args) {
      const reply = await worker.search(...args);
      if (reply?.kind === "rename" && reply.files?.length) afterSearch?.();
      return reply;
    },
    dispose: () => worker.dispose(),
  };
  const analyses = new ProjectAnalyses([project], process.platform, undefined, { runner });
  t.after(() => analyses.dispose());
  const uri = (id: string) => pathToFileURL(path.join(project.root, id)).href;
  const open = new Map<string, TextDocument>();
  const set = (id: string, text: string, version: number) => {
    const address = uri(id);
    open.set(address, TextDocument.create(address, "hlsl", version, text));
    analyses.setDocument(address, text, version);
  };
  set(lib, declaration, 1);
  return {
    analyses, uri, set,
    async rename(name: string, signal = new AbortController().signal) {
      const address = uri(lib);
      const context = await analyses.documentContext(address);
      assert.ok(context);
      return renameAcrossFiles(analyses, context, address, { line: 0, character: 8 }, name,
        { all: () => [...open.values()], get: (id) => open.get(id) }, true, signal, current);
    },
  };
}

test("project rename versions open files and changes only the selected declaration and both closed variant calls", async (t) => {
  const project = testProject(t, {
    [`Project/${lib}`]: declaration,
    [`Project/${consumer}`]: consumerText,
    "Project/Assets/Other.compute": "float ProjectScale(float x) { return 0; }\nfloat Other() { return ProjectScale(1.0); }",
  });
  const at = editor(t, project);
  assert.equal(await at.rename("Scaled"), null);
  assert.ok(await at.analyses.projectIndex(project.root));
  const edit = await at.rename("Scaled");
  assert.deepEqual(edit?.documentChanges?.map((change) => "textDocument" in change
    ? [change.textDocument.uri, change.textDocument.version, change.edits.map((entry) => entry.range.start.line)]
    : null).sort(), [[at.uri(lib), 1, [0]], [at.uri(consumer), null, [5, 7]]].sort());
  assert.equal(await at.rename("Direct"), null, "an existing name in a different file is a conflict");
  assert.equal(await at.rename("float4"), null);
});

test("rename refuses incomplete scope, an unsafe shared spelling, and macro-generated references", async (t) => {
  const fixtures = [
    { body: '#include "NotThere.hlsl"\nfloat Call() { return ProjectScale(1.0); }' },
    { body: "#if NEVER\nfloat Hidden() { return ProjectScale(1.0); }\n#endif\nfloat Call() { return ProjectScale(1.0); }" },
    { body: "#define INVOKE(x) ProjectScale(x)\nfloat Call() { return INVOKE(1.0); }" },
    { body: "#if defined(SHADER_STAGE_VERTEX)\nfloat x;\n#endif\nfloat Call() { return ProjectScale(1.0); }" },
    { body: [
      "#pragma multi_compile _ A", "#if defined(A)", "#define VALUE float3(1,2,3)", "#else",
      "#define VALUE 1.0", "#endif", "void Call() { ProjectScale(VALUE); }",
    ].join("\n") },
    { body: [
      ...Array.from({ length: 7 }, (_, i) => `#pragma shader_feature_local _ K${i}`),
      "float Call() { return ProjectScale(1.0); }",
    ].join("\n") },
    { body: '#include "Shared.hlsl"', extra: {
      "Project/Assets/Shared.hlsl": "float Call() { return ProjectScale(1.0); }",
      "Project/Assets/Another.shader": shader('float ProjectScale(float x) { return x + 1; }\n#include "Shared.hlsl"'),
    } },
  ];
  for (const { body, extra } of fixtures) {
    const project = testProject(t, {
      [`Project/${lib}`]: declaration,
      [`Project/${consumer}`]: shader('#include "Library.hlsl"\n' + body),
      ...extra,
    });
    const at = editor(t, project);
    assert.ok(await at.analyses.projectIndex(project.root));
    assert.equal(await at.rename("Scaled"), null, body);
  }
});

test("package code that cannot change where the name is used does not prevent a rename", async (t) => {
  const single = "float ProjectScale(float x) { return x; }\n";
  const keywords = Array.from({ length: 8 }, (_, i) => `#pragma multi_compile _ K${i}`);
  const project = testProject(t, {
    [`Project/${lib}`]: single,
    [`Project/${consumer}`]: shader([
      ...keywords, "#pragma shader_feature_local _ OWN", '#include "Packages/com.example.core/Common.hlsl"', '#include "Library.hlsl"',
      "float Call() { return ProjectScale(1.0); }",
      "#if defined(OWN)", "float Variant() { return ProjectScale(2.0); }", "#endif",
    ].join("\n")),
    "Package/Common.hlsl": [
      "#if defined(SHADER_API_PSSL)", '#include "Console.hlsl"', "#endif",
      "#if defined(SHADER_STAGE_COMPUTE)", "#define STAGE 1", "#endif",
      ...keywords.map((_, i) => `#if defined(K${i})\nfloat Common${i};\n#endif`),
    ].join("\n"),
    "Package/Closed.shader": shader([...keywords, '#include "Common.hlsl"', "float Unrelated() { return 1; }"].join("\n")),
  });
  project.packages = [{ name: "com.example.core", path: path.resolve(project.root, "../Package"),
    version: "1.0.0", source: "registry", readOnly: true }];
  const at = editor(t, project);
  at.set(lib, single, 2);
  assert.ok(await at.analyses.projectIndex(project.root));
  const edit = await at.rename("Scaled");
  assert.deepEqual(edit?.documentChanges?.map((change) => "textDocument" in change
    ? [change.textDocument.uri, change.edits.map((entry) => entry.range.start.line)] : null).sort(),
  [[at.uri(lib), [0]], [at.uri(consumer), [13, 15]]].sort());
  assert.equal(await at.rename("Common3"), null, "a name only an unchecked variant declares is a conflict");
});

test("one read-only reference prevents all edits", async (t) => {
  const project = testProject(t, {
    [`Project/${lib}`]: declaration,
    "Package/Closed.shader": shader('#include "Assets/Library.hlsl"\nfloat Call() { return ProjectScale(1.0); }'),
  });
  project.packages = [{ name: "com.example.readonly", path: path.resolve(project.root, "../Package"),
    version: "1.0.0", source: "registry", readOnly: true }];
  const at = editor(t, project);
  assert.ok(await at.analyses.projectIndex(project.root));
  assert.equal(await at.rename("Scaled"), null);
});

test("changed disk inputs and an edit after worker validation both discard the whole rename", async (t) => {
  const project = testProject(t, { [`Project/${lib}`]: declaration, [`Project/${consumer}`]: consumerText });
  const pathOfConsumer = path.join(project.root, consumer);
  let updated = false;
  let invalidated = false;
  const at = editor(t, project, () => {
    if (updated) {
      invalidated = true;
      at.set(lib, declaration + "\nfloat Extra;\n", 2);
    }
  });
  assert.ok(await at.analyses.projectIndex(project.root));
  fs.writeFileSync(pathOfConsumer, consumerText.replace("2.0", "3.0"));
  assert.equal(await at.rename("Scaled"), null, "detect a closed edit before watchers report it");
  fs.writeFileSync(pathOfConsumer, consumerText);
  updated = true;
  assert.equal(await at.rename("Scaled"), null, "discard a validated result after a newer buffer revision");
  assert.ok(invalidated, "the edit arrived after the worker had confirmed the rename");
});
