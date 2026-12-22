import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { formatMessage } from "../../libs/engine/src/text/message.ts";
import { ProjectAnalyses } from "../../libs/language-server/src/project/project-analyses.ts";
import { readUnityProject } from "../../libs/language-server/src/project/unity-project.ts";
import { HARDWARE_RAY_TRACING_PROFILE, UNIFIED_RT_RAYGEN_HEADERS } from "../../libs/engine/src/unit/unified-ray-tracing.ts";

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
const sampledDefinitions = new Set();
for (const entry of shaders) {
  const file = path.join(entry.parentPath, entry.name);
  const uri = pathToFileURL(file).href;
  const text = await fs.readFile(file, "utf8");
  analyses.setDocument(uri, text, 1);
  const context = await analyses.documentContext(uri);
  assert.ok(context, uri);
  const { service, fileId, profile } = context;
  for (const [backend, header] of Object.entries(UNIFIED_RT_RAYGEN_HEADERS)) {
    const query = backend === "hardware" ? { ...profile, keywords: [...profile.keywords, HARDWARE_RAY_TRACING_PROFILE] } : profile;
    const target = fileId + " [" + backend + "]";
    const analysis = await service.fileViewWithDependencies(fileId, query);
    assert.ok(analysis?.read.files.includes(header), target + " reads the correct Core epilogue");
    const other = UNIFIED_RT_RAYGEN_HEADERS[backend === "hardware" ? "compute" : "hardware"];
    assert.ok(!analysis.read.files.includes(other), target + " excludes the other Core epilogue");
    for (const include of analysis.read.unresolved) errors.push(target + ": unresolved include " + include);
    for (const diagnostic of analysis.view.diagnostics ?? []) {
      if (diagnostic.severity === "error") errors.push(target + ":" + diagnostic.line + " " + diagnostic.code + " " + formatMessage(diagnostic.message));
    }
    if (entry.name === "TraceVirtualOffset.urtshader") {
      const lines = text.split(/\r?\n/);
      const index = lines.findIndex((line) => line.includes("TraceRayClosestHit("));
      assert.ok(index >= 0, target + " contains the sampled call");
      const definitions = await service.definition(fileId,
        { line: index + 1, col: lines[index].indexOf("TraceRayClosestHit(") + 1 }, query);
      assert.ok(definitions.some((definition) => definition.fileId.endsWith("/TraceRayProbeVolume.hlsl")),
        target + " resolves the trace call to the Core probe-volume helper");
      sampledDefinitions.add(backend);
    }
  }
  analyses.closeDocument(uri);
}
assert.deepEqual(errors, []);
assert.deepEqual([...sampledDefinitions], ["compute", "hardware"], "TraceVirtualOffset is checked on both backends.");
console.log("[check:urtshader] " + shaders.length + " Core shaders on both backends, zero error diagnostics, TraceVirtualOffset definition confirmed");
