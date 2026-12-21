import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { projectMaterial, projectShaderMaterials } from "../src/features/materials";
import { IndexWorker } from "../src/indexing/index-worker-client";
import { ProjectAnalyses } from "../src/project/project-analyses";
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
  assert.equal((await projectShaderMaterials(analyses, { projectRoot: project.root, shaderGuid: shaderGuid.toUpperCase() },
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
