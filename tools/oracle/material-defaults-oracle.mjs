#!/usr/bin/env node
// Builds the material defaults oracle: the keywords Unity gives a new
// material, the one of a group a pass uses when several are on, and what the
// inspectors of URP's shaders set for the usual surface settings.
//
//   pnpm oracle:material-defaults --unity "<path to Unity.exe>"   (or UNITY_EXE)
//
// Runs MaterialDefaultsOracle on a temporary project with the editor's URP.
// Writes the shaders it made and what Unity answered to
// libs/engine/tests/material-defaults.unity.json, which the engine's tests
// compare its own answers with, and URP's presets to
// libs/engine/data/urp-material-presets.json, where each URP version has its
// own entry. Needs a graphics device.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const probe = path.join(repoRoot, "tools", "oracle", "material-defaults", "MaterialDefaultsOracle.cs");
const oraclePath = path.join(repoRoot, "libs", "engine", "tests", "material-defaults.unity.json");
const presetsPath = path.join(repoRoot, "libs", "engine", "data", "urp-material-presets.json");

const index = process.argv.indexOf("--unity");
const unity = (index >= 0 ? process.argv[index + 1] : undefined) ?? process.env.UNITY_EXE;
if (!unity || !fs.existsSync(unity)) {
  console.error("[oracle:material-defaults] give the Unity editor: --unity <path to Unity.exe> or UNITY_EXE");
  process.exit(2);
}

// Red, green and blue tell the keywords; alpha tells that this pass drew.
const shader = (name, { properties = ['_Number ("Number", Float) = 1'], pragmas = [], end = "" }) => `Shader "Hidden/MaterialDefaultsOracle/${name}"
{
    Properties
    {
${properties.map((property) => `        ${property}\n`).join("")}    }
    SubShader
    {
        Pass
        {
            Cull Off ZWrite Off ZTest Always
            HLSLPROGRAM
            #pragma vertex Vertex
            #pragma fragment Fragment
${pragmas.map((pragma) => `            #pragma ${pragma}\n`).join("")}            #include "UnityCG.cginc"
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
${end}}
`;

// Each in a shader of its own: Unity drops every property of a shader with one it cannot read.
const DRAWERS = [
  '[Toggle] _On ("a", Float) = 1',
  '[Toggle] _Off ("a", Float) = 0',
  '[Toggle] _Half ("a", Float) = 0.5',
  '[Toggle] _Thousandth ("a", Float) = 0.001',
  '[Toggle] _Above ("a", Float) = 0.0011',
  '[Toggle] _Minus ("a", Float) = -1',
  '[Toggle] mixedCase ("a", Float) = 1',
  '[Toggle] _Integer ("a", Integer) = 1',
  '[Toggle] _Int ("a", Int) = 1',
  '[Toggle] _Range ("a", Range(0, 1)) = 1',
  '[Toggle] _Color ("a", Color) = (1, 1, 1, 1)',
  '[Toggle] _Vector ("a", Vector) = (1, 1, 1, 1)',
  '[Toggle(NAMED)] _Named ("a", Float) = 1',
  '[Toggle(lower_name)] _Lower ("a", Float) = 1',
  '[Toggle(ONE, TWO)] _TwoNames ("a", Float) = 1',
  '[toggle] _SmallAttribute ("a", Float) = 1',
  '[HideInInspector] [Toggle] _Hidden ("a", Float) = 1',
  '[Header(Title)] [Toggle] [Space] _Decorated ("a", Float) = 1',
  '[ToggleOff] _OffOn ("a", Float) = 1',
  '[ToggleOff] _OffOff ("a", Float) = 0',
  '[ToggleOff] _OffAbove ("a", Float) = 0.0011',
  '[ToggleOff(NAMED_OFF)] _OffNamed ("a", Float) = 0',
  '[ToggleUI] _Ui ("a", Float) = 1',
  '[MaterialToggle] _Legacy ("a", Float) = 1',
  '[Toggle(FIRST)] [Toggle(LAST)] _Twice ("a", Float) = 1',
  '[Toggle(FIRST)] [ToggleUI] _ThenUi ("a", Float) = 1',
  '[ToggleUI] [Toggle(LAST)] _ThenToggle ("a", Float) = 1',
  '[KeywordEnum(None, Add, Multiply)] _First ("a", Float) = 0',
  '[KeywordEnum(None, Add, Multiply)] _Second ("a", Float) = 1',
  '[KeywordEnum(One Two, Three)] _Space ("a", Float) = 0',
  '[KeywordEnum(One-Two, Three)] _Hyphen ("a", Float) = 0',
  '[KeywordEnum(One, Two)] _Over ("a", Float) = 5',
  '[KeywordEnum(One, Two)] _Under ("a", Float) = -1',
  '[KeywordEnum(One, Two)] _Fraction ("a", Float) = 1.9',
  '[KeywordEnum(One, Two)] _EnumInteger ("a", Integer) = 1',
  '[KeywordEnum(One, Two)] mixedEnum ("a", Float) = 1',
  '[KeywordEnum(A, B, C, D, E, F, G, H, I)] _Nine ("a", Float) = 8',
  '[KeywordEnum(A, B, C, D, E, F, G, H, I, J)] _Ten ("a", Float) = 1',
  '[Enum(Off, 0, On, 1)] _Plain ("a", Float) = 1',
];
const drawers = DRAWERS.map((property) => {
  const name = `Drawer${property.match(/(\w+) \("a"/)[1]}`;
  return [`Assets/Drawers/${name}.shader`, shader(name, { properties: [property] })];
});
const files = {
  "Assets/Plain.shader": shader("Plain", {}),
  ...Object.fromEntries(drawers),
  "Assets/Drawers/Declared.shader": shader("Declared", { properties: ['[Toggle] _On ("a", Float) = 1', '[KeywordEnum(X, Y)] _Kind ("a", Float) = 1'],
    pragmas: ["shader_feature_local _ON_ON", "shader_feature_local _KIND_X _KIND_Y"] }),
  "Assets/Drawers/EmptyGui.shader": shader("EmptyGui", { properties: ['[Toggle] _On ("a", Float) = 1'], end: '    CustomEditor "OracleEmptyShaderGUI"\n' }),
  "Assets/Drawers/MissingGui.shader": shader("MissingGui", { properties: ['[Toggle] _On ("a", Float) = 1'], end: '    CustomEditor "OracleNoSuchGUI"\n' }),
  "Assets/Groups/Feature.shader": shader("Feature", { pragmas: ["shader_feature_local _ ORACLE_A ORACLE_B ORACLE_C"] }),
  "Assets/Groups/FeatureReversed.shader": shader("FeatureReversed", { pragmas: ["shader_feature_local _ ORACLE_C ORACLE_B ORACLE_A"] }),
  "Assets/Groups/FeatureMixed.shader": shader("FeatureMixed", { pragmas: ["shader_feature_local _ ORACLE_B ORACLE_C ORACLE_A"] }),
  "Assets/Groups/NoOff.shader": shader("NoOff", { pragmas: ["multi_compile_local ORACLE_C ORACLE_B ORACLE_A"] }),
  "Assets/Groups/OffLast.shader": shader("OffLast", { pragmas: ["multi_compile_local ORACLE_B ORACLE_A _"] }),
  "Assets/Groups/TwoGroups.shader": shader("TwoGroups", { pragmas: ["shader_feature_local _ ORACLE_B ORACLE_A", "shader_feature_local ORACLE_C"] }),
  "Assets/Groups/Overlap.shader": shader("Overlap", { pragmas: ["shader_feature_local _ ORACLE_A ORACLE_B", "shader_feature_local _ ORACLE_B ORACLE_C"] }),
  "Assets/Groups/Global.shader": shader("Global", { pragmas: ["multi_compile _ ORACLE_B ORACLE_A ORACLE_C"] }),
};

const urpVersion = JSON.parse(fs.readFileSync(path.join(repoRoot, "Packages", "com.unity.render-pipelines.universal", "package.json"), "utf8")).version;
const project = fs.mkdtempSync(path.join(os.tmpdir(), "material-defaults-oracle-"));
const at = (...names) => path.join(project, ...names);
const write = (file, text) => {
  fs.mkdirSync(path.dirname(at(file)), { recursive: true });
  fs.writeFileSync(at(file), text);
};
write("Packages/manifest.json", `${JSON.stringify({ dependencies: { "com.unity.render-pipelines.universal": urpVersion } })}\n`);
for (const [file, text] of Object.entries(files)) write(file, text);
write("Assets/Editor/MaterialDefaultsOracle.cs", fs.readFileSync(probe, "utf8"));

const logPath = at("unity.log");
console.log(`[oracle:material-defaults] running Unity on ${project} (a few minutes)`);
const { status } = spawnSync(unity, ["-batchmode", "-projectPath", project,
  "-executeMethod", "MaterialDefaultsOracle.Run", "-quit", "-logFile", logPath], { stdio: "inherit" });
if (status !== 0) {
  console.error(`[oracle:material-defaults] Unity failed (exit ${status}); see ${logPath}`);
  process.exit(1);
}

const errors = fs.readFileSync(logPath, "utf8").split(/\r?\n/).filter((line) => /^(?:Shader error|Parse error)|MaterialDefaultsOracle.*(?:error|Exception)/.test(line));
for (const error of new Set(errors)) console.log(`[oracle:material-defaults] ${error}`);
const output = (name) => JSON.parse(fs.readFileSync(at("OracleOutput", `${name}.json`), "utf8"));
const editor = output("editor");
// The ways that gave one shader the same keywords are one row.
const created = new Map();
for (const { shader: name, way, keywords } of [...output("created"), ...output("surface-created")]) {
  const key = JSON.stringify([name, keywords]);
  const same = created.get(key) ?? { shader: name, keywords, ways: [] };
  created.set(key, same);
  same.ways.push(way);
}
const rows = (values) => `[\n${values.map((value) => `    ${JSON.stringify(value)}`).join(",\n")}\n  ]`;
fs.writeFileSync(oraclePath, `{
  "unityVersion": ${JSON.stringify(editor.unityVersion)},
  "graphicsApi": ${JSON.stringify(editor.graphicsApi)},
  "urpVersion": ${JSON.stringify(editor.urpVersion)},
  "shaders": ${JSON.stringify(Object.fromEntries(Object.values(files).map((text) => [text.match(/"(.*?)"/)[1], text])), null, 2).replaceAll("\n", "\n  ")},
  "created": ${rows([...created.values()])},
  "groups": ${rows(output("groups"))}
}
`);

const versions = fs.existsSync(presetsPath) ? JSON.parse(fs.readFileSync(presetsPath, "utf8")) : {};
const measured = {};
for (const { path: file, preset, keywords } of output("presets")) (measured[file] ??= {})[preset] = keywords;
versions[editor.urpVersion] = { unityVersion: editor.unityVersion, shaders: measured };
const preset = ([name, keywords]) => `        ${JSON.stringify(name)}: ${JSON.stringify(keywords)}`;
const shaderRow = ([file, presets]) => `      ${JSON.stringify(file)}: {\n${Object.entries(presets).map(preset).join(",\n")}\n      }`;
const version = ([name, { unityVersion, shaders }]) =>
  `  ${JSON.stringify(name)}: {\n    "unityVersion": ${JSON.stringify(unityVersion)},\n    "shaders": {\n${Object.entries(shaders).map(shaderRow).join(",\n")}\n    }\n  }`;
fs.writeFileSync(presetsPath, `{\n${Object.entries(versions).map(version).join(",\n")}\n}\n`);
fs.rmSync(project, { recursive: true, force: true });
for (const file of [oraclePath, presetsPath]) console.log(`[oracle:material-defaults] ${path.relative(repoRoot, file)}`);
