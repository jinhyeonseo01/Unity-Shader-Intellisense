// The templates of the editor's "New Shader", analyzed over Unity's sources as
// a new file of a project is.
import { test } from "node:test";
import assert from "node:assert/strict";
import { LanguageService } from "../src/language-service/language-service";
import { SHADER_TEMPLATES } from "../src/shaderlab/shader-template-list";
import { buildShaderTemplateFiles } from "../src/shaderlab/shader-templates";
import { HARDWARE_RAY_TRACING_PROFILE } from "../src/unit/unified-ray-tracing";
import { createPackageSourceFiles } from "../../../tools/_lib/package-source-files.mjs";

const packages = createPackageSourceFiles();
// It is in the editor and not among the sources of `Packages/`.
const MESH_UTILS = "UnityRayTracingMeshUtils.cginc";
const MESH_UTILS_TEXT = `#define kVertexAttributeNormal 1
#define kVertexAttributeTexCoord0 4
uint3 UnityRayTracingFetchTriangleIndices(uint primitiveIndex);
float2 UnityRayTracingFetchVertexAttribute2(uint vertexIndex, uint attributeType);
float3 UnityRayTracingFetchVertexAttribute3(uint vertexIndex, uint attributeType);`;
const source = (fileId: string): string | null => fileId.endsWith(`/${MESH_UTILS}`) && !fileId.startsWith("Assets/") ? MESH_UTILS_TEXT : packages.load(fileId)?.text ?? null;

for (const { id, extension } of SHADER_TEMPLATES) {
  test(`${id} is analyzed without a problem, and a name of any language makes a valid one`, async () => {
    for (const stem of ["Sample", "새 셰이더 1"]) {
      const files = buildShaderTemplateFiles(`${stem}.${extension}`, id);
      const service = new LanguageService({
        listDirectory: async () => [], fetchSource: async (fileId) => source(fileId), exists: (fileId) => source(fileId) !== null,
        declarations: () => null, packageContext: async () => null, ready: async () => undefined,
      });
      for (const { fileName, source: text } of files) service.setDocument(`Assets/${fileName}`, text, 1);
      for (const keywords of extension === "urtshader" ? [[], [HARDWARE_RAY_TRACING_PROFILE]] : [[]]) {
        const view = await service.fileView(`Assets/${files[0].fileName}`, { keywords, host: null });
        assert.deepEqual(view?.diagnostics?.map(({ code, message, line }) => `${line} ${code} ${JSON.stringify(message)}`), []);
      }
    }
  });
}

test("a pass with hit shaders is analyzed as one of the ray tracing stage, and the others of its shader are not", async () => {
  const id = "Assets/Rays.shader";
  const program = (pragma: string) => ["        Pass {", "HLSLPROGRAM", pragma, "#if defined(SHADER_STAGE_RAY_TRACING) && defined(UNITY_COMPILER_DXC) && !defined(SHADER_STAGE_FRAGMENT)",
    "float InRays;", "#endif", "#ifdef SHADER_STAGE_FRAGMENT", "float InFragment;", "#endif", "ENDHLSL", "        }"];
  const text = ['Shader "Test/Rays" {', "    SubShader {", ...program("#pragma fragment Fragment"), ...program("#pragma raytracing Hits"), "    }", "}"].join("\n");
  const service = new LanguageService({
    listDirectory: async () => [], fetchSource: async () => null, exists: () => false, declarations: () => null, packageContext: async () => null, ready: async () => undefined,
  });
  service.setDocument(id, text, 1);
  // One pass keeps the first name and the other the second (measured with Unity 6000.7.1f1).
  const names = (await service.documentSymbols(id, { keywords: [], host: null })).map(({ name }) => name);
  assert.deepEqual(names.filter((name) => name.startsWith("In")), ["InFragment", "InRays"]);
});
