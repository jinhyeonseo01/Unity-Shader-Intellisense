#!/usr/bin/env node
// Builds the variant counts oracle: which variants Unity makes for each stage
// of small shaders in a build with their materials.
//
//   pnpm oracle:variant-counts --unity "<path to Unity.exe>"   (or UNITY_EXE)
//
// Runs VariantCountsOracle on a temporary project and writes
// libs/engine/tests/variant-count.unity.json, which the engine's tests compare
// profile/variant-count.ts with. Needs Windows, for its build target.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTemporaryProject, unityExecutable } from "../_lib/unity-editor.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const unity = unityExecutable("oracle:variant-counts");

const cases = {
  Independent: [["multi_compile _ A", "multi_compile_local _ B C"], [[]]],
  Repeated: [["multi_compile _ A", "multi_compile _ A"], [[]]],
  Shared: [["multi_compile _ A B", "multi_compile _ B C"], [[]]],
  Stages: [["multi_compile _ A", "multi_compile_fragment _ B C", "multi_compile_vertex _ D"], [[]]],
  NoNone: [["multi_compile A B", "shader_feature C D"], [[], ["D"]]],
  Features: [["shader_feature A", "shader_feature_local _ B C", "multi_compile _ M"], [["A"], ["A"], ["A", "C"]]],
  FeatureStages: [["shader_feature_fragment A", "shader_feature_vertex B", "multi_compile_fragment _ M"], [[], ["A"], ["B"], ["A", "B"]]],
  FeatureUnused: [["shader_feature A", "multi_compile _ M"], []],
  Dynamic: [["dynamic_branch _ A", "multi_compile _ M"], [["A"], []]],
  Instancing: [["multi_compile_instancing", "multi_compile _ M"], [[]]],
  Fog: [["multi_compile_fog"], [[]]],
  ForwardBase: [["multi_compile_fwdbase"], [[]]],
};
const shader = (name, pragmas) => `Shader "Hidden/VariantCountsOracle/${name}"
{
    SubShader
    {
        Pass
        {
            Tags { "LightMode" = "ForwardBase" }
            HLSLPROGRAM
            #pragma vertex Vertex
            #pragma fragment Fragment
${pragmas.map((pragma) => `            #pragma ${pragma}\n`).join("")}            #include "UnityCG.cginc"
            float4 Vertex(appdata_img input) : SV_POSITION { return UnityObjectToClipPos(input.vertex); }
            float4 Fragment() : SV_Target { return 1; }
            ENDHLSL
        }
    }
}
`;

const project = createTemporaryProject("oracle:variant-counts", unity);
project.write("Packages/manifest.json", '{ "dependencies": { "com.unity.modules.assetbundle": "1.0.0" } }\n');
for (const [name, [pragmas]] of Object.entries(cases)) project.write(`Assets/${name}.shader`, shader(name, pragmas));
project.addEditorScript("tools/oracle/variant-counts/VariantCountsOracle.cs");
project.write("cases.json", JSON.stringify({ cases: Object.entries(cases).map(([name, [pragmas, materials]]) =>
  ({ name, pragmas, materials: materials.map((keywords) => ({ keywords })) })) }));

// The method ends the editor itself, after the builds.
project.run("VariantCountsOracle.Run", []);
const { unity: version, cases: counted } = JSON.parse(fs.readFileSync(project.at("counts.json"), "utf8"));
const out = path.join(repoRoot, "libs", "engine", "tests", "variant-count.unity.json");
fs.writeFileSync(out, `${JSON.stringify({ unity: version, cases: counted.map(({ name, pragmas, materials, built }) =>
  ({ name, pragmas, materials: materials.map(({ keywords }) => keywords), built: Object.fromEntries(built.map(({ stage, variants }) => [stage, variants])) })) }, null, 2)}\n`);
project.remove();
console.log(`[oracle:variant-counts] ${counted.length} shaders in Unity ${version} -> ${path.relative(repoRoot, out)}`);
