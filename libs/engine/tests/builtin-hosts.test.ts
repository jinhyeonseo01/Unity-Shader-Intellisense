// Analysis hosts of the built-in CGIncludes: every pass preprocesses against
// the synced sources with all includes found, and built-in headers pick them.

import test from "node:test";
import assert from "node:assert/strict";
import { parseShaderLab } from "../../src/analysis-core/shaderlab/shaderlab-parser.ts";
import { ANALYSIS_HOST_FILE_IDS, analysisHostIncludes, isAnalysisHost } from "../../src/analysis-core/unit/builtin-hosts.ts";
import { buildHostIndex, defaultHost } from "../../src/analysis-core/unit/host-bridge.ts";
import { WorkspaceAnalyzer } from "../../src/analysis-core/unit/workspace-analyzer.ts";
import { createPackageSourceFiles } from "../../src/lib/package-source-files.mjs";

const { load, resolveInclude } = createPackageSourceFiles();
const index = buildHostIndex({ shaderFileIds: [...ANALYSIS_HOST_FILE_IDS], loadFile: load, resolveInclude });

test("every analysis host include exists and every host has program passes", () => {
  for (const fileId of ANALYSIS_HOST_FILE_IDS) {
    const passes = parseShaderLab(load(fileId)!).subShaders.flatMap((sub) => sub.passes);
    assert.ok(passes.length > 0 && passes.every((pass) => pass.program), fileId);
    for (const include of analysisHostIncludes(fileId)) {
      assert.ok(load(include), `${fileId} includes ${include}`);
      assert.ok(index.get(include)?.some((host) => host.shaderFileId === fileId), `${fileId} reaches ${include}`);
    }
  }
});

test("built-in headers take the first analysis host that includes them", () => {
  const hostOf = (name: string) => defaultHost(index, `<BUILTIN>/${name}`);
  assert.equal(hostOf("UnityCG.cginc")?.shaderFileId, "<unity>/AnalysisHosts/Standard.shader");
  assert.equal(hostOf("UnityCG.cginc")?.passName, "FORWARD");
  assert.equal(hostOf("UnityUI.cginc")?.shaderFileId, "<unity>/AnalysisHosts/UI.shader");
  assert.equal(hostOf("UnityStandardShadow.cginc")?.passName, "ShadowCaster");
});

test("the analyzer reads an analysis host without fetching it", async () => {
  const fetched: string[] = [];
  const analyzer = new WorkspaceAnalyzer({
    fetchSource: async (fileId) => {
      fetched.push(fileId);
      return load(fileId)?.text ?? null;
    },
    exists: (fileId) => load(fileId) !== null,
  });
  const fileId = "<unity>/AnalysisHosts/UI.shader";
  const result = await analyzer.analyze(fileId, 1, { keywords: ["UNITY_UI_CLIP_RECT"] });
  assert.ok(result);
  assert.ok(result.services.unit.result.files.has("<BUILTIN>/UnityUI.cginc"));
  assert.ok(!fetched.some(isAnalysisHost), fetched.join(", "));
  // The keywords its pragmas turn on are not declared there.
  const declared = [...result.services.unit.macros.symbols.values()].filter((s) => isAnalysisHost(s.location.fileId));
  assert.deepEqual(declared.map((s) => s.name), []);
});
