import assert from "node:assert/strict";
import fs from "node:fs";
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

test("a header only a whole-file program includes is analyzed in that program", async (t) => {
  const text = "float Read() { return MAKE(x); }\nfloat Trace() { return HOST_VALUE; }\n";
  const program = '#define HOST_VALUE 1\n#define MAKE(name) 1.0\n#include "Header.hlsl"\n';
  for (const [name, label] of [["Trace.urtshader", "ComputeShader"], ["Trace.raytrace", "RayTracingShader"], ["Trace.compute", "ComputeShader"]]) {
    const id = `Assets/${name}`;
    const project = testProject(t, { [`Project/${header}`]: text, [`Project/${id}`]: program });
    const analyses = new ProjectAnalyses([project], process.platform, undefined, { runner: new IndexWorker(filename) });
    t.after(() => analyses.dispose());
    const uri = (file: string) => pathToFileURL(path.join(project.root, file)).href;
    const answer = async () => {
      const { context, view } = (await analyses.documentView(uri(header)))!;
      const { shader, pass, host, material } = await shaderContext(context, 0);
      return { shader, pass, host, material, codes: view?.diagnostics?.map(({ code }) => code) };
    };
    const hosted = { shader: id, pass: label, host: "auto", material: null, codes: [] };
    analyses.setDocument(uri(header), text, 1);
    const alone = await answer();
    assert.ok(alone.shader === null && alone.codes?.length, name);

    // An open program answers before there is an index, a closed one from it.
    analyses.setDocument(uri(id), program, 1);
    assert.ok(analyses.reachedBy(uri(id), true).includes(uri(header)), name);
    assert.deepEqual(await answer(), hosted, name);
    analyses.closeDocument(uri(id));
    assert.equal((await answer()).shader, null, name);
    assert.ok(await analyses.projectIndex(project.root));
    assert.deepEqual(await answer(), hosted, name);
    assert.deepEqual((await analyses.hostChoices(uri(header)))?.choices, [], name);

    // A pass of a .shader comes first: only that has a material and keywords.
    const shader = `Shader "Test/Host" { SubShader { Pass { Name "ForwardLit"\nHLSLPROGRAM\n${program}ENDHLSL\n} } }`;
    fs.writeFileSync(path.join(project.root, backup), shader);
    analyses.fileChanged(uri(backup));
    assert.ok(await analyses.projectIndex(project.root));
    assert.deepEqual([(await answer()).shader, (await answer()).pass], [backup, "ForwardLit"], name);
  }
});

test("a header keeps its closed host while a change is being indexed, as long as that host still includes it", async (t) => {
  const pass = (body: string) => `Shader "Test/Host" { SubShader { Pass { Name "ForwardLit"\nHLSLPROGRAM\n${body}\nENDHLSL\n} } }`;
  const including = pass('#define HOST_VALUE 1\n#include "Header.hlsl"');
  const project = testProject(t, { [`Project/${header}`]: source, [`Project/${backup}`]: including });
  const analyses = new ProjectAnalyses([project], process.platform, undefined, { runner: new IndexWorker(filename) });
  t.after(() => analyses.dispose());
  const uri = (id: string) => pathToFileURL(path.join(project.root, id)).href;
  const host = async () => (await analyses.documentContext(uri(header)))?.profile.host?.shader ?? null;
  analyses.setDocument(uri(header), source, 1);
  assert.ok(await analyses.projectIndex(project.root));

  // Neither edit waits for an index: the first asks for the candidates after
  // the snapshot was withdrawn, the second reuses them.
  for (const version of [2, 3]) {
    analyses.setDocument(uri(header), source + `// ${version}\n`, version);
    assert.equal(analyses.indexScopes()[0].signal, undefined);
    assert.equal(await host(), backup);
    assert.deepEqual((await analyses.documentView(uri(header)))?.view?.diagnostics, []);
  }
  const during = host();
  analyses.setDocument(uri(backup), including.replace("HOST_VALUE 1", "HOST_VALUE 2"), 1);
  assert.equal(await during, backup, "an edit that cancels the confirmation repeats it");
  analyses.closeDocument(uri(backup));

  fs.writeFileSync(path.join(project.root, backup), pass("float Alone;"));
  analyses.fileChanged(uri(backup));
  assert.equal(await host(), null);
  analyses.setDocument(uri(forwarding), including, 1);
  assert.equal(await host(), forwarding, "an open shader answers when no indexed host is left");
});
