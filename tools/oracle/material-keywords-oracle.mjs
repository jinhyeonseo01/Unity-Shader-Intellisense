#!/usr/bin/env node
// Builds the material keywords oracle: which local keywords Unity enables for
// materials and material variants it loads from their files.
//
//   pnpm oracle:material-keywords --unity "<path to Unity.exe>"   (or UNITY_EXE)
//
// Runs MaterialKeywordsOracle twice on a temporary project, first to create
// the materials and then, in a new editor process with no import cache, to
// read them. Writes the files Unity saved to
// libs/language-server/tests/fixtures/material-keywords and what it reads from
// them to material-keywords.unity.json beside it, which the server's tests
// compare its own reading with. Needs a graphics device.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTemporaryProject, unityExecutable } from "../_lib/unity-editor.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const fixture = path.join(repoRoot, "libs", "language-server", "tests", "fixtures", "material-keywords");

const unity = unityExecutable("oracle:material-keywords");

// Red, green and blue tell the keywords; alpha tells that this pass drew.
const shader = (name, keywords) => `Shader "Hidden/MaterialKeywordsOracle/${name}"
{
    Properties { _Number ("Number", Float) = 1 }
    SubShader
    {
        Pass
        {
            Cull Off ZWrite Off ZTest Always
            HLSLPROGRAM
            #pragma vertex Vertex
            #pragma fragment Fragment
${keywords.map((keyword) => `            #pragma shader_feature_local ${keyword}\n`).join("")}            #include "UnityCG.cginc"
            float4 Vertex(appdata_img input) : SV_POSITION { return UnityObjectToClipPos(input.vertex); }
            float4 Fragment() : SV_Target
            {
                float4 color = float4(0, 0, 0, 0.5);
                #ifdef ORACLE_A
                color.r = 1;
                #endif
                #ifdef ORACLE_B
                color.g = 1;
                #endif
                #ifdef ORACLE_C
                color.b = 1;
                #endif
                return color;
            }
            ENDHLSL
        }
    }
}
`;

const project = createTemporaryProject("oracle:material-keywords", unity);
project.write("Packages/manifest.json", '{ "dependencies": {} }\n');
project.write("Assets/Pair.shader", shader("Pair", ["ORACLE_A", "ORACLE_B"]));
project.write("Assets/Late.shader", shader("Late", ["ORACLE_A", "ORACLE_B"]));
project.write("Assets/Lost.shader", shader("Lost", ["ORACLE_A", "ORACLE_B"]));
project.addEditorScript("tools/oracle/material-keywords/MaterialKeywordsOracle.cs");

project.run("MaterialKeywordsOracle.Create");
const cases = project.at("Assets", "Cases");
for (const name of fs.readdirSync(cases)) {
  const donor = path.join(cases, name, "donor");
  if (!fs.existsSync(donor)) continue;
  fs.copyFileSync(path.join(donor, "parent.mat"), path.join(cases, name, "parent.mat"));
  fs.rmSync(donor, { recursive: true });
  fs.rmSync(`${donor}.meta`);
}
project.write("Assets/Late.shader", shader("Late", ["ORACLE_A", "ORACLE_B", "ORACLE_C"]));
project.write("Assets/Lost.shader", shader("Lost", ["ORACLE_A"]));
fs.rmSync(project.at("Library"), { recursive: true, force: true });
// The files as the new process finds them, before it can write any of them.
fs.rmSync(fixture, { recursive: true, force: true });
fs.cpSync(project.at("Assets"), path.join(fixture, "Assets"), { recursive: true,
  filter: (file) => !path.relative(project.at("Assets"), file).startsWith("Editor") });
project.run("MaterialKeywordsOracle.Read");

const { unityVersion, graphicsApi, serialization } = project.output("editor");
const row = (value) => `    ${JSON.stringify(value)}`;
fs.writeFileSync(`${fixture}.unity.json`, `{
  "unityVersion": ${JSON.stringify(unityVersion)},
  "graphicsApi": ${JSON.stringify(graphicsApi)},
  "serialization": ${JSON.stringify(serialization)},
  "created": [
${project.output("created").map(row).join(",\n")}
  ],
  "read": [
${project.output("read").map(row).join(",\n")}
  ]
}
`);
project.remove();
console.log(`[oracle:material-keywords] ${path.relative(repoRoot, `${fixture}.unity.json`)}`);
