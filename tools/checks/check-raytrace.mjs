import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { formatMessage } from "../../libs/engine/src/text/message.ts";
import { ProjectAnalyses } from "../../libs/language-server/src/project/project-analyses.ts";
import { builtInPackagesFolder } from "../../libs/language-server/src/project/unity-editor.ts";
import { readUnityProject } from "../../libs/language-server/src/project/unity-project.ts";

const root = path.resolve(process.argv[2] ?? "tools/oracle/unity-project");
const host = { platform: process.platform, env: process.env, home: os.homedir() };
const project = readUnityProject(root, { editorPath: null, platform: "d3d12" }, host);
assert.ok(project.editorPath, "The HDRP sweep requires the matching Unity Editor.");
const builtins = builtInPackagesFolder(project.editorPath, host.platform);
const hdrpName = "com.unity.render-pipelines.high-definition";
const packages = [...(project.packages ?? [])];
for (const name of [hdrpName, hdrpName + "-config", "com.unity.render-pipelines.core", "com.unity.shadergraph", "com.unity.visualeffectgraph"]) {
  if (packages.some((entry) => entry.name === name && entry.path)) continue;
  const packagePath = path.join(builtins, name);
  const { version } = JSON.parse(await fs.readFile(path.join(packagePath, "package.json"), "utf8"));
  packages.push({ name, version, source: "builtin", path: packagePath, readOnly: true });
}
const hdrp = packages.find((entry) => entry.name === hdrpName && entry.path);
const analyses = new ProjectAnalyses([{ ...project, packages }], host.platform);
const entries = await fs.readdir(hdrp.path, { recursive: true, withFileTypes: true });
const shaders = entries.filter((entry) => entry.isFile() && entry.name.endsWith(".raytrace"));
assert.ok(shaders.length > 0, "The installed HDRP ships native ray tracing shaders.");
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
  const answer = await service.fileViewWithDependencies(fileId, profile);
  assert.ok(answer, fileId);
  for (const include of answer.read.unresolved) errors.push(fileId + ": unresolved include " + include);
  for (const diagnostic of answer.view.diagnostics ?? []) {
    if (diagnostic.severity === "error") errors.push(fileId + ":" + diagnostic.line + " " + diagnostic.code + " " + formatMessage(diagnostic.message));
  }
  if (entry.name === "RTASDebug.raytrace") {
    const lines = text.split(/\r?\n/);
    const index = lines.findIndex((line) => line.includes("GetPrimaryCameraPosition("));
    assert.ok(index >= 0);
    const target = await service.definition(fileId,
      { line: index + 1, col: lines[index].indexOf("GetPrimaryCameraPosition(") + 1 }, profile);
    assert.ok(target.some((hit) => hit.fileId.endsWith("/ShaderVariablesFunctions.hlsl")), fileId);
    sampledDefinition = true;
  }
  analyses.closeDocument(uri);
}
assert.deepEqual(errors, []);
assert.ok(sampledDefinition, "RTASDebug is included in the sample.");
console.log("[check:raytrace] HDRP " + hdrp.version + ", " + shaders.length + " shaders, zero errors, RTASDebug definition confirmed");
