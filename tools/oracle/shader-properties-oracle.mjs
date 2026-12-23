#!/usr/bin/env node
// Builds the shader properties oracle: what HLSL reads from a material
// property through each declared type, and what the SRP Batcher answers for
// each way of declaring UnityPerMaterial.
//
//   pnpm oracle:shader-properties --unity "<path to Unity.exe>"   (or UNITY_EXE)
//
// Runs ShaderPropertiesOracle on a temporary project with the editor's URP.
// Writes the shaders it made and what Unity answered to
// libs/engine/tests/shader-properties.unity.json, which the engine's tests
// compare its diagnostics with. Needs a graphics device.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const probe = path.join(repoRoot, "tools", "oracle", "shader-properties", "ShaderPropertiesOracle.cs");
const oraclePath = path.join(repoRoot, "libs", "engine", "tests", "shader-properties.unity.json");

const index = process.argv.indexOf("--unity");
const unity = (index >= 0 ? process.argv[index + 1] : undefined) ?? process.env.UNITY_EXE;
if (!unity || !fs.existsSync(unity)) {
  console.error("[oracle:shader-properties] give the Unity editor: --unity <path to Unity.exe> or UNITY_EXE");
  process.exit(2);
}

const indent = (text) => text.trim().split("\n").map((line) => `            ${line.trim()}\n`).join("");
const pass = ({ name = "First", state = "", pragmas = "", declare, read = "0" }) => `        Pass
        {
            Name "${name}"
            Cull Off ZWrite Off ZTest Always ${state}
            HLSLPROGRAM
            #pragma target 4.5
            #pragma vertex Vertex
            #pragma fragment Fragment
${pragmas ? indent(pragmas) : ""}            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
${declare ? indent(declare) : ""}            float4 Vertex(float4 positionOS : POSITION) : SV_POSITION { return TransformObjectToHClip(positionOS.xyz); }
            float4 Fragment() : SV_Target { return ${read}; }
            ENDHLSL
        }
`;
const shader = (name, properties, passes, rest = "") => `Shader "Hidden/ShaderPropertiesOracle/${name}"
{
    Properties
    {
${properties.map((property) => `        ${property}\n`).join("")}    }
    SubShader
    {
${passes.map(pass).join("")}    }
${rest}}
`;
const buffer = (...members) => `CBUFFER_START(UnityPerMaterial)\n${members.map((member) => `${member};`).join("\n")}\nCBUFFER_END`;

const files = {};
const add = (folder, name, ...parts) => { files[`Assets/${folder}/${name}.shader`] = shader(name, ...parts); };

// How each declared type is turned into the color drawn.
const NUMBERS = {
  float: "float4(_Value, 0, 0, 0)", half: "float4(_Value, 0, 0, 0)", float2: "float4(_Value, 0, 0)", float3: "float4(_Value, 0)", float4: "_Value", half3: "float4(_Value, 0)", half4: "_Value",
  int: "float4(_Value, 0, 0, 0)", uint: "float4(_Value, 0, 0, 0)", bool: "float4(_Value ? 1 : 0, 0, 0, 0)", int4: "_Value", float4x4: "_Value[0]",
};
const NUMBER_PROPERTIES = {
  Float: '_Value ("a", Float) = 3', Range: '_Value ("a", Range(0, 5)) = 3', Int: '_Value ("a", Int) = 3', Integer: '_Value ("a", Integer) = 3',
  Color: '_Value ("a", Color) = (3, 4, 5, 6)', Vector: '_Value ("a", Vector) = (3, 4, 5, 6)',
};
for (const [property, text] of Object.entries(NUMBER_PROPERTIES)) for (const [type, read] of Object.entries(NUMBERS))
  add("Values", `${property}_${type}`, [text], [{ declare: buffer(`${type} _Value`), read }]);
const TEXTURES = {
  TEXTURE2D: "SAMPLE_TEXTURE2D(_Value, sampler_Value, 0.5)", TEXTURE2D_ARRAY: "SAMPLE_TEXTURE2D_ARRAY(_Value, sampler_Value, float2(0, 0), 0)",
  TEXTURE3D: "SAMPLE_TEXTURE3D(_Value, sampler_Value, 0.5)", TEXTURECUBE: "SAMPLE_TEXTURECUBE(_Value, sampler_Value, float3(0, 0, 1))",
  TEXTURECUBE_ARRAY: "SAMPLE_TEXTURECUBE_ARRAY(_Value, sampler_Value, float3(0, 0, 1), 0)",
};
for (const property of ["2D", "2DArray", "3D", "Cube", "CubeArray"]) {
  for (const [macro, read] of Object.entries(TEXTURES))
    add("Values", `${property}_${macro}`, [`_Value ("a", ${property}) = "" {}`], [{ declare: `${macro}(_Value);\nSAMPLER(sampler_Value);`, read }]);
}
add("Values", "2D_float4", ['_Value ("a", 2D) = "white" {}'], [{ declare: buffer("float4 _Value"), read: "_Value" }]);
add("Values", "Color_TEXTURE2D", [NUMBER_PROPERTIES.Color], [{ declare: "TEXTURE2D(_Value);\nSAMPLER(sampler_Value);", read: TEXTURES.TEXTURE2D }]);
add("Values", "Float_TEXTURE2D", [NUMBER_PROPERTIES.Float], [{ declare: "TEXTURE2D(_Value);\nSAMPLER(sampler_Value);", read: TEXTURES.TEXTURE2D }]);

const COLOR = '_Color ("a", Color) = (1, 1, 1, 1)';
const TINT = '_Tint ("a", Color) = (1, 1, 1, 1)';
const AMOUNT = '_Amount ("a", Float) = 1';
const MAP = '_Map ("a", 2D) = "white" {}';
const map = "TEXTURE2D(_Map);\nSAMPLER(sampler_Map);";
const sampled = "SAMPLE_TEXTURE2D(_Map, sampler_Map, TRANSFORM_TEX(float2(0, 0), _Map))";
const both = buffer("float4 _Color", "float4 _Tint", "float _Amount");
const used = "_Color + _Tint * _Amount";
const second = (declare, read = used, more = {}) => ({ name: "Second", declare, read, ...more });
const batcher = (name, properties, passes, rest) => add("Batcher", name, properties, passes, rest);
const three = [COLOR, TINT, AMOUNT];
batcher("Same", three, [{ declare: both, read: used }, second(both)]);
batcher("SecondReadsNothing", three, [{ declare: both, read: used }, second(both, "0")]);
batcher("SecondHasNoBuffer", three, [{ declare: both, read: used }, second("", "0")]);
batcher("SecondLacksMember", three, [{ declare: both, read: used }, second(buffer("float4 _Color", "float4 _Tint"), "_Color + _Tint")]);
batcher("SecondLacksMemberUnread", three, [{ declare: both, read: used }, second(buffer("float4 _Color"), "0")]);
batcher("SecondAddsMember", [...three, '_More ("a", Vector) = (1, 1, 1, 1)'], [{ declare: both, read: used }, second(buffer("float4 _Color", "float4 _Tint", "float _Amount", "float4 _More"), "_Color + _More")]);
batcher("SecondFillsPadding", [...three, '_More ("a", Float) = 1'], [{ declare: both, read: used }, second(buffer("float4 _Color", "float4 _Tint", "float _Amount", "float _More"), "_Color * _More")]);
batcher("SecondReorders", three, [{ declare: both, read: used }, second(buffer("float4 _Tint", "float4 _Color", "float _Amount"))]);
batcher("SecondReordersUnread", three, [{ declare: both, read: used }, second(buffer("float4 _Tint", "float4 _Color", "float _Amount"), "_Amount")]);
batcher("SecondNarrowsType", three, [{ declare: both, read: used }, second(buffer("float4 _Color", "float3 _Tint", "float _Amount"), "_Color + float4(_Tint, 0) * _Amount")]);
batcher("SecondUsesHalf", three, [{ declare: both, read: used }, second(buffer("half4 _Color", "half4 _Tint", "half _Amount"))]);
batcher("SecondRenames", [...three, '_Other ("a", Color) = (1, 1, 1, 1)'], [{ declare: both, read: used }, second(buffer("float4 _Color", "float4 _Other", "float _Amount"), "_Color + _Other")]);
batcher("OutsideRead", three, [{ declare: `${buffer("float4 _Color", "float4 _Tint")}\nfloat _Amount;`, read: used }]);
batcher("OutsideUnread", three, [{ declare: `${buffer("float4 _Color", "float4 _Tint")}\nfloat _Amount;`, read: "_Color + _Tint" }]);
batcher("NoBufferRead", [COLOR], [{ declare: "float4 _Color;", read: "_Color" }]);
batcher("NoBufferUnread", [COLOR], [{ declare: "float4 _Color;", read: "0" }]);
batcher("OutsideInSecond", three, [{ declare: both, read: used }, second(`${buffer("float4 _Color", "float4 _Tint")}\nfloat _Amount;`)]);
batcher("OtherBuffer", three, [{ declare: `${buffer("float4 _Color", "float4 _Tint")}\nCBUFFER_START(Mine)\nfloat _Amount;\nCBUFFER_END`, read: used }]);
batcher("NotAPropertyRead", [COLOR], [{ declare: buffer("float4 _Color", "float4 _Script"), read: "_Color + _Script" }]);
batcher("NotAPropertyUnread", [COLOR], [{ declare: buffer("float4 _Color", "float4 _Script"), read: "_Color" }]);
batcher("GlobalNotAProperty", [COLOR], [{ declare: `${buffer("float4 _Color")}\nfloat4 _Script;`, read: "_Color + _Script" }]);
batcher("TextureHelpers", [MAP], [{ declare: `${map}\n${buffer("float4 _Map_ST", "float4 _Map_TexelSize", "float4 _Map_HDR")}`, read: `${sampled} + _Map_TexelSize + _Map_HDR` }]);
batcher("ScaleOutside", [MAP], [{ declare: `${map}\nfloat4 _Map_ST;`, read: sampled }]);
batcher("TexelSizeOutside", [COLOR, MAP], [{ declare: `${map}\n${buffer("float4 _Color", "float4 _Map_ST")}\nfloat4 _Map_TexelSize;`, read: `_Color + ${sampled} + _Map_TexelSize` }]);
batcher("ScaleMissing", [MAP], [{ declare: map, read: sampled }]);
batcher("TextureOnly", [MAP], [{ declare: map, read: "SAMPLE_TEXTURE2D(_Map, sampler_Map, 0.5)" }]);
batcher("NoScaleOffset", [`[NoScaleOffset] ${MAP}`], [{ declare: `${map}\n${buffer("float4 _Map_ST")}`, read: sampled }]);
batcher("PerRendererDataOutside", [`[PerRendererData] ${COLOR}`], [{ declare: "float4 _Color;", read: "_Color" }]);
batcher("Array", [COLOR], [{ declare: buffer("float4 _Color", "float4 _List[4]"), read: "_Color + _List[2]" }]);
batcher("KeywordMember", ['[Toggle(_MORE)] _Use ("a", Float) = 0', COLOR, TINT],
  [{ pragmas: "#pragma multi_compile_local _ _MORE", declare: "CBUFFER_START(UnityPerMaterial)\nfloat4 _Color;\n#ifdef _MORE\nfloat4 _Tint;\n#endif\nCBUFFER_END", read: "_Color" }]);
batcher("TypeMismatch", ['_Color ("a", Color) = (1, 1, 1, 1)'], [{ declare: buffer("float _Color"), read: "_Color" }]);
batcher("SubShaders", three, [{ declare: both, read: used }], `    SubShader\n    {\n${pass({ name: "Other", declare: buffer("float4 _Tint"), read: "_Tint" })}    }\n`);
batcher("UsePass", three, [{ declare: buffer("float4 _Color"), read: "_Color" }]);
files["Assets/Batcher/UsePass.shader"] = files["Assets/Batcher/UsePass.shader"].replace("    SubShader\n    {\n", '    SubShader\n    {\n        UsePass "Hidden/ShaderPropertiesOracle/Same/FIRST"\n');
batcher("KeywordMemberRead", ['[Toggle(_MORE)] _Use ("a", Float) = 0', COLOR, TINT],
  [{ pragmas: "#pragma multi_compile_local _ _MORE", declare: "CBUFFER_START(UnityPerMaterial)\nfloat4 _Color;\n#ifdef _MORE\nfloat4 _Tint;\n#endif\nCBUFFER_END", read: "_Color\n#ifdef _MORE\n+ _Tint\n#endif\n" }]);
batcher("ToggleUndeclared", ['[Toggle(_NOWHERE)] _Use ("a", Float) = 1', COLOR], [{ declare: buffer("float4 _Color", "float _Use"), read: "_Color * _Use" }]);
batcher("DuplicateProperty", [COLOR, COLOR], [{ declare: buffer("float4 _Color"), read: "_Color" }]);

// What a camera of URP draws with the SRP Batcher: one pass writes red from _Color, the other green from _Tint.
const RED = '_Color ("a", Color) = (0.25, 0, 0, 0)';
const GREEN = '_Tint ("a", Color) = (0, 0.5, 0, 0)';
const rendered = (name, first, other) => add("Rendered", name, [RED, GREEN], [
  { state: 'ColorMask R Tags { "LightMode" = "UniversalForward" }', declare: first, read: "_Color" },
  { name: "Second", state: 'ColorMask G Tags { "LightMode" = "SRPDefaultUnlit" }', declare: other, read: "_Tint" },
]);
rendered("Same", buffer("float4 _Color", "float4 _Tint"), buffer("float4 _Color", "float4 _Tint"));
rendered("Reordered", buffer("float4 _Color", "float4 _Tint"), buffer("float4 _Tint", "float4 _Color"));
rendered("Resized", buffer("float4 _Color", "float4 _Tint"), buffer("float4 _Tint"));
rendered("Outside", buffer("float4 _Color"), `${buffer("float4 _Color")}\nfloat4 _Tint;`);

const urpVersion = JSON.parse(fs.readFileSync(path.join(repoRoot, "Packages", "com.unity.render-pipelines.universal", "package.json"), "utf8")).version;
const project = fs.mkdtempSync(path.join(os.tmpdir(), "shader-properties-oracle-"));
const at = (...names) => path.join(project, ...names);
const write = (file, text) => {
  fs.mkdirSync(path.dirname(at(file)), { recursive: true });
  fs.writeFileSync(at(file), text);
};
write("Packages/manifest.json", `${JSON.stringify({ dependencies: { "com.unity.render-pipelines.universal": urpVersion } })}\n`);
for (const [file, text] of Object.entries(files)) write(file, text);
write("Assets/Editor/ShaderPropertiesOracle.cs", fs.readFileSync(probe, "utf8"));

const logPath = at("unity.log");
console.log(`[oracle:shader-properties] running Unity on ${project} (a few minutes)`);
const { status } = spawnSync(unity, ["-batchmode", "-projectPath", project,
  "-executeMethod", "ShaderPropertiesOracle.Run", "-quit", "-logFile", logPath], { stdio: "inherit" });
if (status !== 0) {
  console.error(`[oracle:shader-properties] Unity failed (exit ${status}); see ${logPath}`);
  process.exit(1);
}

const output = (name) => JSON.parse(fs.readFileSync(at("OracleOutput", `${name}.json`), "utf8"));
const editor = output("editor");
const rows = (values) => `[\n${values.map((value) => `    ${JSON.stringify(value)}`).join(",\n")}\n  ]`;
fs.writeFileSync(oraclePath, `{
  "unityVersion": ${JSON.stringify(editor.unityVersion)},
  "graphicsApi": ${JSON.stringify(editor.graphicsApi)},
  "urpVersion": ${JSON.stringify(editor.urpVersion)},
  "shaders": ${JSON.stringify(Object.fromEntries(Object.values(files).map((text) => [text.match(/"(.*?)"/)[1], text])), null, 2).replaceAll("\n", "\n  ")},
  "values": ${rows(output("values"))},
  "batcher": ${rows(output("batcher"))},
  "rendered": ${rows(output("rendered"))}
}
`);
fs.rmSync(project, { recursive: true, force: true });
console.log(`[oracle:shader-properties] ${path.relative(repoRoot, oraclePath)}`);
