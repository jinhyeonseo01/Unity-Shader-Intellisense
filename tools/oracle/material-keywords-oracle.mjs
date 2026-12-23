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
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const fixture = path.join(repoRoot, "libs", "language-server", "tests", "fixtures", "material-keywords");
const probe = path.join(repoRoot, "tools", "oracle", "material-keywords", "MaterialKeywordsOracle.cs");

const index = process.argv.indexOf("--unity");
const unity = (index >= 0 ? process.argv[index + 1] : undefined) ?? process.env.UNITY_EXE;
if (!unity || !fs.existsSync(unity)) {
  console.error("[oracle:material-keywords] give the Unity editor: --unity <path to Unity.exe> or UNITY_EXE");
  process.exit(2);
}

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

const project = fs.mkdtempSync(path.join(os.tmpdir(), "material-keywords-oracle-"));
const at = (...names) => path.join(project, ...names);
const write = (file, text) => {
  fs.mkdirSync(path.dirname(at(file)), { recursive: true });
  fs.writeFileSync(at(file), text);
};
write("Packages/manifest.json", '{ "dependencies": {} }\n');
write("Assets/Pair.shader", shader("Pair", ["ORACLE_A", "ORACLE_B"]));
write("Assets/Late.shader", shader("Late", ["ORACLE_A", "ORACLE_B"]));
write("Assets/Lost.shader", shader("Lost", ["ORACLE_A", "ORACLE_B"]));
write("Assets/Editor/MaterialKeywordsOracle.cs", fs.readFileSync(probe, "utf8"));

function run(method) {
  const logPath = at(`${method}.log`);
  console.log(`[oracle:material-keywords] ${method}: running Unity on ${project} (a few minutes)`);
  const { status } = spawnSync(unity, ["-batchmode", "-projectPath", project,
    "-executeMethod", `MaterialKeywordsOracle.${method}`, "-quit", "-logFile", logPath], { stdio: "inherit" });
  if (status === 0) return;
  console.error(`[oracle:material-keywords] Unity failed (exit ${status}); see ${logPath}`);
  process.exit(1);
}
const output = (name) => JSON.parse(fs.readFileSync(at("OracleOutput", `${name}.json`), "utf8"));

run("Create");
const cases = at("Assets", "Cases");
for (const name of fs.readdirSync(cases)) {
  const donor = path.join(cases, name, "donor");
  if (!fs.existsSync(donor)) continue;
  fs.copyFileSync(path.join(donor, "parent.mat"), path.join(cases, name, "parent.mat"));
  fs.rmSync(donor, { recursive: true });
  fs.rmSync(`${donor}.meta`);
}
write("Assets/Late.shader", shader("Late", ["ORACLE_A", "ORACLE_B", "ORACLE_C"]));
write("Assets/Lost.shader", shader("Lost", ["ORACLE_A"]));
fs.rmSync(at("Library"), { recursive: true, force: true });
// The files as the new process finds them, before it can write any of them.
fs.rmSync(fixture, { recursive: true, force: true });
fs.cpSync(at("Assets"), path.join(fixture, "Assets"), { recursive: true,
  filter: (file) => !path.relative(at("Assets"), file).startsWith("Editor") });
run("Read");

const { unityVersion, graphicsApi, serialization } = output("editor");
const row = (value) => `    ${JSON.stringify(value)}`;
fs.writeFileSync(`${fixture}.unity.json`, `{
  "unityVersion": ${JSON.stringify(unityVersion)},
  "graphicsApi": ${JSON.stringify(graphicsApi)},
  "serialization": ${JSON.stringify(serialization)},
  "created": [
${output("created").map(row).join(",\n")}
  ],
  "read": [
${output("read").map(row).join(",\n")}
  ]
}
`);
fs.rmSync(project, { recursive: true, force: true });
console.log(`[oracle:material-keywords] ${path.relative(repoRoot, `${fixture}.unity.json`)}`);
