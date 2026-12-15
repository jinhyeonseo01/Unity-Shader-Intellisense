// Workspace include edges (graph overlay, editor include targets) resolve like the analysis worker.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  collectWorkspaceIncludeEdges,
  createWorkspaceIncludeResolver,
} from "../../src/scripts/shader-ide/state/workspace-include-edges";

const packageFiles = new Set([
  "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl",
  "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl",
  "Packages/com.unity.render-pipelines.core/ShaderLibrary/Common.hlsl",
]);
const workspaceFiles = new Set([
  "Assets/Shaders/Toon.shader",
  "Assets/Shaders/Common/ToonLighting.hlsl",
  "Assets/Shared.hlsl",
]);
const resolveInclude = createWorkspaceIncludeResolver({
  isPackageFile: (fileId) => packageFiles.has(fileId),
  isWorkspaceFile: (fileId) => workspaceFiles.has(fileId),
});

test("package, relative and `Assets/` includes resolve; bare names do not match by file name", () => {
  const source = [
    "Shader \"Toon\" {",
    "  HLSLPROGRAM",
    "  #include \"Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl\"",
    "  #include_with_pragmas \"Common/ToonLighting.hlsl\"",
    "  #  include \"../Shared.hlsl\"",
    "  #include \"Assets/Shared.hlsl\"",
    "  #include \"Lighting.hlsl\"",
    "  // #include \"Common/ToonLighting.hlsl\"",
    "  #include \"Missing.hlsl\"",
    "  ENDHLSL",
    "}",
  ].join("\r\n");
  const edges = collectWorkspaceIncludeEdges(
    { fileId: "Assets/Shaders/Toon.shader", language: "shaderlab", source },
    resolveInclude,
  );
  assert.deepEqual(
    edges.map((edge) => [edge.target, edge.kind, edge.range.start.line, edge.range.start.col]),
    [
      ["Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl", "include", 3, 13],
      ["Assets/Shaders/Common/ToonLighting.hlsl", "include_with_pragmas", 4, 26],
      ["Assets/Shared.hlsl", "include", 5, 15],
      ["Assets/Shared.hlsl", "include", 6, 13],
    ],
  );
  assert.ok(edges.every((edge) => edge.sourceFileId === "Assets/Shaders/Toon.shader"));
  assert.ok(edges.every((edge) => edge.languageContext === "embedded-hlsl"));
  assert.equal(edges[0].range.end.col, 13 + "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl".length);
});

test("a workspace include of a file the workspace does not have resolves to nothing", () => {
  const edges = collectWorkspaceIncludeEdges(
    { fileId: "Assets/Shared.hlsl", language: "hlsl", source: "#include \"Gone.hlsl\"\n#include \"Shared.hlsl\"\n" },
    resolveInclude,
  );
  assert.deepEqual(edges, []);
});
