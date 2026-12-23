import assert from "node:assert/strict";
import { cpSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { LanguageService } from "@clerin/shader-engine/language-service/language-service";
import { projectMaterial, projectShaderMaterials } from "../src/features/materials";
import { runIndexJob } from "../src/indexing/index-job";
import { IndexWorker } from "../src/indexing/index-worker-client";
import { indexMaterials, materialChain } from "../src/indexing/project-materials";
import { ProjectAnalyses } from "../src/project/project-analyses";
import { diskProjectHost, ProjectFiles } from "../src/project/project-files";
import { testProject } from "./fixture-tree";

test("material requests require a current project snapshot and keep signed Unity file IDs intact", async (t) => {
  const guid = "a".repeat(32);
  const shaderGuid = "b".repeat(32);
  const fileId = "-9007199254740993";
  const project = testProject(t, {
    "Project/Assets/A.shader": 'Shader "Test/A" { SubShader { Pass {} } }',
    "Project/Assets/A.shader.meta": "guid: " + shaderGuid,
    "Project/Assets/M.mat.meta": "guid: " + guid,
    "Project/Assets/M.mat": [
      "%YAML 1.1", "--- !u!21 &" + fileId, "Material:", "  m_Name: Sample",
      "  m_Shader: {fileID: 4800000, guid: " + shaderGuid + ", type: 3}",
    ].join("\n"),
  });
  const runner = new IndexWorker(fileURLToPath(new URL("../src/indexing/index-worker.ts", import.meta.url)));
  const analyses = new ProjectAnalyses([project], process.platform, undefined, { runner });
  t.after(() => analyses.dispose());
  const signal = new AbortController().signal;
  const live = () => true;
  const params = { projectRoot: project.root, guid: guid.toUpperCase(), fileId };
  const read = () => projectMaterial(analyses, params, signal, live);
  assert.equal(await read(), null);
  assert.ok(await analyses.projectIndex(project.root));
  assert.equal((await read())?.chain[0]?.fileId, fileId);
  assert.equal((await projectShaderMaterials(analyses, { projectRoot: project.root, shader: "Assets/A.shader" },
    signal, live))?.materials[0]?.guid, guid);
  for (const invalid of [{ projectRoot: "." }, { projectRoot: path.dirname(project.root) }, { guid: "invalid" }, { fileId: "2.5" }]) {
    assert.equal(await projectMaterial(analyses, { ...params, ...invalid }, signal, live), null);
  }
  assert.equal(await projectMaterial(analyses, params, AbortSignal.abort(), live), null);
  const pending = read();
  analyses.fileChanged(pathToFileURL(path.join(project.root, "Assets/M.mat")).href);
  assert.equal(await pending, null);
  assert.equal(await read(), null);
});

type UnityMaterial = { path: string; guid: string; fileId: string; parent: string | null; enabledKeywords: string[]; drawn: string[] };

test("a material's keywords open the branches Unity draws with it", async (t) => {
  const measured = JSON.parse(readFileSync(new URL("./fixtures/material-keywords.unity.json", import.meta.url), "utf8")) as { read: UnityMaterial[] };
  const project = testProject(t, {});
  cpSync(new URL("./fixtures/material-keywords/Assets", import.meta.url), path.join(project.root, "Assets"), { recursive: true });
  const index = await runIndexJob({ project, platform: process.platform, openDocuments: new Map() }, null, () => true);
  assert.ok(index);
  const service = new LanguageService(diskProjectHost(new ProjectFiles(project, process.platform)));
  for (const row of measured.read) {
    const material = materialChain(index.materials, row.guid, row.fileId);
    assert.equal(material.status, "resolved", row.path);
    assert.ok(material.status === "resolved");
    assert.equal(material.chain[1]?.path ?? null, row.parent, row.path);
    const shader = material.chain[0].shaderPath!;
    const text = readFileSync(path.join(project.root, shader), "utf8");
    service.setDocument(shader, text, 1);
    const profile = { keywords: material.keywords, host: null };
    const declared = (await service.keywordContext(shader, profile)).keywords;
    assert.deepEqual(material.keywords.filter((name) => declared.includes(name)), row.enabledKeywords, row.path);
    const { inactive } = (await service.fileView(shader, profile))!;
    const drawn = text.split(/\r?\n/).flatMap((line, i) => {
      const name = /#ifdef (ORACLE_\w)/.exec(line)?.[1];
      return name && !inactive.some(({ startLine, endLine }) => startLine <= i + 2 && i + 2 <= endLine) ? [name] : [];
    });
    assert.deepEqual(drawn, row.drawn, row.path);
  }
});

test("only a material without its GUID can be missing from a shader's materials", () => {
  const shader = "Packages/com.unity.test/Documentation~/Examples/Blit.shader";
  const index = indexMaterials(new Map([[shader, 'Shader "Test/Blit" {}']]));
  assert.ok(index.complete);
  // A shader Unity has not imported yet.
  assert.ok(indexMaterials(new Map([["Assets/Blit.shader", 'Shader "Test/Blit" {}']])).complete);
  assert.equal(indexMaterials(new Map([["Assets/Blit.mat", "--- !u!21 &2100000\nMaterial:\n  m_Shader: {fileID: 0}\n"]])).complete, false);
});

test("a material's keywords are unknown unless its chain is one Unity saves", () => {
  const guid = (digit: string) => digit.repeat(32);
  const asset = (name: string, parent: string | null, lists = "  m_ValidKeywords:\n  - A\n  m_InvalidKeywords: []", shader = guid("f")) => [
    "%YAML 1.1", "--- !u!21 &2100000", "Material:", "  m_Name: " + name,
    "  m_Shader: {fileID: 4800000, guid: " + shader + ", type: 3}",
    "  m_Parent: " + (parent ? "{fileID: 2100000, guid: " + parent + ", type: 2}" : "{fileID: 0}"), lists, ""].join("\n");
  const read = (files: Record<string, string>) => {
    const guids = new Map([["Child", guid("a")], ["Parent", guid("b")]]);
    return materialChain(indexMaterials(new Map<string, string>(Object.entries(files).flatMap(([name, text]) => [
      [`Assets/${name}.mat`, text], [`Assets/${name}.mat.meta`, "guid: " + (guids.get(name) ?? guid("b"))],
    ]))), guid("a"));
  };
  const Child = asset("Child", guid("b"));
  const Parent = asset("Parent", null);
  const status = (files: Record<string, string>) => {
    const result = read(files);
    assert.equal("keywords" in result, result.status === "resolved");
    return result.status;
  };
  assert.equal(status({ Child, Parent }), "resolved");
  assert.equal(status({ Child }), "missing");
  assert.equal(status({ Child, Parent, Copy: Parent }), "ambiguous");
  assert.equal(status({ Child, Parent: asset("Parent", guid("a")) }), "cycle");
  assert.equal(status({ Child, Parent: asset("Parent", null, undefined, guid("e")) }), "shaderMismatch");
  assert.equal(status({ Child: asset("Child", guid("b"), "  m_ValidKeywords: []"), Parent }), "unsupported");
  assert.equal(status({ Child: asset("Child", guid("b"), "  m_ShaderKeywords: A"), Parent }), "unsupported");
  const empty = read({ Child: asset("Child", guid("b"), "  m_ValidKeywords: []\n  m_InvalidKeywords: []"), Parent });
  assert.deepEqual(empty.status === "resolved" && empty.keywords, []);
});
