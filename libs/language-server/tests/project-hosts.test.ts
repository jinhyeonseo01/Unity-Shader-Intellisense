import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { projectReferences } from "../src/features/project-search";
import { shaderContext } from "../src/features/shader-context";
import { IndexWorker } from "../src/indexing/index-worker-client";
import { ProjectAnalyses } from "../src/project/project-analyses";
import { testProject } from "./fixture-tree";

const filename = fileURLToPath(new URL("../src/indexing/index-worker.ts", import.meta.url));
const header = "Assets/Header.hlsl";
const forwarding = "Assets/Lit.Shader";
const backup = "Assets/ZBackup.shader";
const source = "float ReadHost() { return HOST_VALUE; }\n";

test("indexed closed passes prefer the current profile's actual includes and discard an edited overlay", async (t) => {
  const files = {
    [`Project/${header}`]: source,
    [`Project/${forwarding}`]: [
      'Shader "Test/Forward" { SubShader { Pass { Name "ForwardLit"',
      "HLSLPROGRAM",
      "#define HOST_VALUE 1",
      "#if defined(SHADER_API_VULKAN)",
      '#include "Header.hlsl"',
      "#endif",
      "ENDHLSL",
      '} Pass { Name "ShadowCaster"',
      "HLSLPROGRAM",
      '#include "Header.hlsl"',
      "ENDHLSL",
      "} } }",
    ].join("\n"),
    [`Project/${backup}`]: [
      'Shader "Test/Backup" { SubShader { Pass { Name "ForwardOther"',
      "HLSLPROGRAM",
      '#include "Header.hlsl"',
      "ENDHLSL",
      "} } }",
    ].join("\n"),
  };
  for (const platform of ["d3d12", "vulkan-android"]) {
    const project = testProject(t, files, [], platform);
    const analyses = new ProjectAnalyses([project], process.platform, undefined, { runner: new IndexWorker(filename) });
    t.after(() => analyses.dispose());
    const uri = (id: string) => pathToFileURL(path.join(project.root, id)).href;
    const document = uri(header);
    analyses.setDocument(document, source, 1);
    assert.equal((await analyses.documentContext(document))?.profile.host, null);
    assert.ok(await analyses.projectIndex(project.root));
    const context = await analyses.documentContext(document);
    assert.ok(context);
    const shown = await shaderContext(context, 0);
    if (platform === "d3d12") {
      assert.deepEqual([shown.shader, shown.pass], [backup, "ForwardOther"]);
      continue;
    }
    // The Pass source order and literal include alone cannot decide this.
    assert.deepEqual([shown.shader, shown.pass], [forwarding, "ForwardLit"]);
    const edit = files[`Project/${forwarding}`].replace('Name "ForwardLit"', 'Name "ForwardActive"');
    const scope = analyses.indexScopes()[0];
    const pending = analyses.searchIndex(scope, { kind: "hosts", fileId: header }, new AbortController().signal);
    analyses.setDocument(uri(backup), files[`Project/${backup}`].replace('#include "Header.hlsl"', ""), 1);
    analyses.setDocument(uri(forwarding), edit, 1);
    assert.equal(await pending, null);
    assert.equal((await analyses.documentContext(document))?.profile.host?.shader, forwarding);
    assert.ok(await analyses.projectIndex(project.root));
    const updated = await analyses.documentContext(document);
    assert.ok(updated);
    assert.deepEqual((await shaderContext(updated, 0)).pass, "ForwardActive");
    assert.equal((await analyses.documentView(document))?.view?.diagnostics?.length, 0);
    analyses.closeDocument(uri(backup));
    analyses.closeDocument(uri(forwarding));
    assert.ok(await analyses.projectIndex(project.root));
    const restored = await analyses.documentContext(document);
    assert.ok(restored);
    assert.deepEqual((await shaderContext(restored, 0)).pass, "ForwardLit");
  }
});

test("a declaration in a header hosted by a closed shader still finds its alternate-profile references", async (t) => {
  const text = "float Choose(float x) { return x; }\nfloat3 Choose(float3 x) { return x; }\n";
  const project = testProject(t, {
    [`Project/${header}`]: text,
    [`Project/${backup}`]: [
      'Shader "Test/Reference" { SubShader { Pass { Name "Forward"',
      "HLSLPROGRAM",
      '#include "Header.hlsl"',
      "#pragma shader_feature_local _ A",
      "#pragma shader_feature_local _ B",
      "#if defined(A) && defined(B)",
      "float Wanted() { return Choose(1.0); }",
      "float3 Other() { return Choose(float3(1,2,3)); }",
      "#endif",
      "ENDHLSL",
      "} } }",
    ].join("\n"),
  });
  const analyses = new ProjectAnalyses([project], process.platform, undefined, { runner: new IndexWorker(filename) });
  t.after(() => analyses.dispose());
  const uri = pathToFileURL(path.join(project.root, header)).href;
  analyses.setDocument(uri, text, 1);
  assert.ok(await analyses.projectIndex(project.root));
  assert.equal((await analyses.documentContext(uri))?.profile.host?.shader, backup);
  const result = await projectReferences(analyses, uri, { line: 0, character: 7 }, false, new AbortController().signal, () => true);
  assert.deepEqual(result.locations.map(({ uri, range }) => [uri, range.start.line]),
    [[pathToFileURL(path.join(project.root, backup)).href, 6]]);
});
