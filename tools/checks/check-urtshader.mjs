import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ProjectAnalyses } from "../../libs/language-server/src/project/project-analyses.ts";
import { readUnityProject } from "../../libs/language-server/src/project/unity-project.ts";
import { COMPUTE_RAYGEN_HEADER } from "../../libs/engine/src/unit/unified-ray-tracing.ts";

const root = path.resolve(process.argv[2] ?? "tools/oracle/unity-project");
const env = { platform: process.platform, env: process.env, home: os.homedir() };
const project = readUnityProject(root, { editorPath: null, platform: "auto" }, env);
const core = project.packages?.find((entry) => entry.name === "com.unity.render-pipelines.core");
assert.ok(core?.path, "Open the oracle project in Unity to resolve the Core package.");
const analyses = new ProjectAnalyses([project], env.platform);
const entries = await fs.readdir(core.path, { recursive: true, withFileTypes: true });
const shaders = entries.filter((file) => file.isFile() && file.name.endsWith(".urtshader"));
assert.ok(shaders.length > 0, "The installed Core package contains unified ray tracing shaders.");
const errors = [];
let sampledDefinition = false;
for (const entry of shaders) {
  const file = path.join(entry.parentPath, entry.name);
  const uri = pathToFileURL(file).href;
  const text = await fs.readFile(file, "utf8");
  analyses.setDocument(uri, text, 1);
  const context = await analyses.documentContext(uri);
  assert.ok(context, uri);
  const { service, fileId, profile } = context;
  const analysis = await service.fileViewWithDependencies(fileId, profile);
  assert.ok(analysis?.read.files.includes(COMPUTE_RAYGEN_HEADER), fileId + " reads the Core compute epilogue");
  for (const diagnostic of analysis.view.diagnostics ?? []) {
    if (diagnostic.severity === "error") errors.push(fileId + ":" + diagnostic.line + " " + diagnostic.code + " " + diagnostic.message);
  }
  if (entry.name === "TraceVirtualOffset.urtshader") {
    const lines = text.split(/\r?\n/);
    const index = lines.findIndex((line) => line.includes("TraceRayClosestHit("));
    assert.ok(index >= 0, fileId + " contains the sampled call");
    const definitions = await service.definition(fileId,
      { line: index + 1, col: lines[index].indexOf("TraceRayClosestHit(") + 1 }, profile);
    assert.ok(definitions.some((definition) => definition.fileId.endsWith("/TraceRayProbeVolume.hlsl")),
      fileId + " resolves the compute trace call to the Core probe-volume helper");
    sampledDefinition = true;
  }
  analyses.closeDocument(uri);
}
assert.deepEqual(errors, []);
assert.ok(sampledDefinition, "TraceVirtualOffset is included in the sample.");
console.log("[check:urtshader] " + shaders.length + " Core shaders, zero error diagnostics, TraceVirtualOffset definition confirmed");
