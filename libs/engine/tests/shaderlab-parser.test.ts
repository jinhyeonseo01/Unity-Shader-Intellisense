import { test } from "node:test";
import assert from "node:assert/strict";
import { SourceFile } from "../src/text/source-file";
import { parseShaderLab } from "../src/shaderlab/shaderlab-parser";
import { passListLabel, shaderStructureOutline } from "../src/shaderlab/shaderlab-outline";
import { formatMessage } from "../src/text/message";

test("ShaderLab preserves the exact name token for shader objects, named Passes, and links", () => {
  const text = [
    'Shader /* object name */ "Group/Nested/Main" {',
    '  SubShader { Pass { Name "MixedCase" } UsePass /* source */ "Group/Other/FORWARD" }',
    '  Fallback /* branch */ "Group/Base"',
    '  Dependency "BaseMapShader" = "Group/Dependency"',
    '  Fallback Off',
    '}',
  ].join("\n");
  const doc = parseShaderLab(new SourceFile("Assets/Main.shader", text));
  const tokens = [doc.nameToken, doc.subShaders[0].passes[0].nameToken, doc.subShaders[0].passes[1].usePassToken,
    doc.fallbacks[0].nameToken, doc.dependencies[0].shaderToken, doc.fallbacks[1].nameToken];
  assert.deepEqual(tokens.map((token) => token?.closed ? text.slice(token.start + 1, token.end - 1) : null),
    ["Group/Nested/Main", "MixedCase", "Group/Other/FORWARD", "Group/Base", "Group/Dependency", null]);
  const incomplete = parseShaderLab(new SourceFile("Assets/Incomplete.shader", 'Shader "Test/Main" { Fallback "Unclosed\\"'));
  assert.equal(incomplete.fallbacks[0].nameToken?.closed, false);
});

test("ShaderLab: `Pass` inside a Stencil block is the stencil operation, not a pass", () => {
  const text = [
    'Shader "Check/Stencil"',
    "{",
    "    SubShader",
    "    {",
    "        Pass",
    "        {",
    '            Name "First"',
    "            Stencil {",
    "                Ref 1",
    "                Comp Equal",
    "                Pass Keep",
    "            }",
    '            Tags { "LightMode" = "UniversalForward" }',
    "            Stencil { Ref 2 Comp Always Pass Replace }",
    "            HLSLPROGRAM",
    "            ENDHLSL",
    "        }",
    "        Pass",
    "        {",
    '            Name "Second"',
    "        }",
    "    }",
    "}",
  ].join("\n");
  const structure = parseShaderLab(new SourceFile("check.shader", text));
  const passes = structure.subShaders[0].passes;
  assert.deepEqual(passes.map((p) => [p.line, p.name]), [[5, "First"], [18, "Second"]]);
  assert.equal(passes[0].program?.startLine, 16);
});

test("ShaderLab: a pass's LightMode tag, outline names and list labels", () => {
  const text = [
    'Shader "Check/Passes"',
    "{",
    "    SubShader",
    "    {",
    '        Tags { "RenderPipeline" = "UniversalPipeline" }',
    "        Pass",
    "        {",
    '            Name "ForwardLit"',
    "            Tags",
    "            {",
    '                "LightMode" = "UniversalForward"',
    "            }",
    "        }",
    "        Pass",
    "        {",
    '            Name "ShadowCaster"',
    '            Tags { "LightMode" = "ShadowCaster" }',
    "        }",
    "        Pass",
    "        {",
    '            Name "ForwardLit"',
    "        }",
    "        Pass { }",
    "    }",
    "}",
  ].join("\n");
  const file = new SourceFile("Check.shader", text);
  const structure = parseShaderLab(file);
  assert.deepEqual(structure.subShaders[0].passes.map((p) => p.lightMode), ["UniversalForward", "ShadowCaster", null, null]);
  const passes = shaderStructureOutline(file, structure).filter((r) => r.kind === "pass");
  assert.deepEqual(passes.map((r) => r.name), ["ForwardLit", "ShadowCaster", "ForwardLit #2", "Pass 3"]);
  assert.deepEqual(
    passes.map((r) => passListLabel({ name: r.name, lightMode: r.lightMode, subShader: 0 }, 1)),
    ["ForwardLit (UniversalForward)", "ShadowCaster", "ForwardLit #2", "Pass 3"],
  );
  assert.equal(passListLabel({ name: "GBuffer", lightMode: "UniversalGBuffer", subShader: 1 }, 2), "SubShader 1 · GBuffer (UniversalGBuffer)");
});

const parse = (text: string) => parseShaderLab(new SourceFile("Check.shader", text));
const PROGRAM = ["HLSLPROGRAM", "#pragma vertex vert", "ENDHLSL"].join("\n");

test("ShaderLab: render state on one line splits into commands; [_Property] arguments", () => {
  const doc = parse(`Shader "Check/State" { SubShader { Pass {
    ZTest Always ZWrite Off Cull [_Cull] Blend One Zero, One OneMinusSrcAlpha
    Offset -1, -1
    Stencil { Ref [_Ref] Comp Equal Pass Keep }
    Frobnicate 3
  } } }`);
  const commands = doc.subShaders[0].passes[0].commands;
  assert.deepEqual(commands.map((c) => c.name), ["ZTest", "ZWrite", "Cull", "Blend", "Offset", "Stencil", "Frobnicate"]);
  assert.deepEqual(commands[2].args.map((a) => [a.text, a.property]), [["[_Cull]", "_Cull"]]);
  assert.deepEqual(commands[3].args.map((a) => a.text), ["One", "Zero", ",", "One", "OneMinusSrcAlpha"]);
  assert.deepEqual(commands[4].args.map((a) => a.text), ["-1", ",", "-1"]);
  assert.deepEqual(commands[5].block?.map((c) => [c.name, c.args.map((a) => a.text).join(" ")]), [["Ref", "[_Ref]"], ["Comp", "Equal"], ["Pass", "Keep"]]);
  assert.deepEqual(doc.errors.map((e) => formatMessage(e.message)), ["Unknown ShaderLab command 'Frobnicate'."]);
});

test("ShaderLab: Properties with attributes, types and defaults", () => {
  const doc = parse(`Shader "Check/Properties"
{
    Properties
    {
        [MainTexture] [NoScaleOffset] _BaseMap ("Base Map", 2D) = "white" {}
        [Header(Surface Options)] _Cutoff ("Alpha Cutoff", Range(0.0, 1.0)) = 0.5
        [Enum(UnityEngine.Rendering.CullMode)] _Cull ("Cull", Float) = 2
        _BaseColor ("Color", Color) = (1, 1, 1, 1)
        _Steps ("Steps", Integer) = -3
        _Bump ("Bump", 2D) = "bump"
    }
}`);
  assert.deepEqual(doc.properties.map((p) => [p.name, p.displayName, p.type, p.line]), [
    ["_BaseMap", "Base Map", "2D", 5], ["_Cutoff", "Alpha Cutoff", "Range", 6], ["_Cull", "Cull", "Float", 7],
    ["_BaseColor", "Color", "Color", 8], ["_Steps", "Steps", "Integer", 9], ["_Bump", "Bump", "2D", 10],
  ]);
  assert.deepEqual(doc.properties.map((p) => p.default), [
    { kind: "texture", name: "white" }, { kind: "number", value: 0.5 }, { kind: "number", value: 2 },
    { kind: "vector", values: [1, 1, 1, 1] }, { kind: "number", value: -3 }, { kind: "texture", name: "bump" },
  ]);
  assert.deepEqual(doc.properties[0].attributes.map((a) => a.name), ["MainTexture", "NoScaleOffset"]);
  assert.deepEqual(doc.properties[1].attributes.map((a) => [a.name, a.args, a.text]), [["Header", "Surface Options", "Header(Surface Options)"]]);
  assert.deepEqual(doc.properties[1].range, [0, 1]);
  assert.deepEqual(doc.errors, []);
});

test("ShaderLab: keywords ignore case; a Category's settings go to its SubShaders; Shader-level statements", () => {
  const doc = parse(`shader "Check/Case"
{
    category
    {
        zwrite off
        tags { "RenderType" = "Opaque" }
        subshader
        {
            PackageRequirements { "com.unity.render-pipelines.universal": "[17.0,18.0)" "unity" }
            pass { name "P" LOD 50
${PROGRAM}
            }
        }
    }
    CustomEditorForRenderPipeline "Check.Editor" "UnityEngine.Rendering.Universal.UniversalRenderPipelineAsset"
    Dependency "AddPassShader" = "Hidden/Check/Add"
    FallBack Off
}`);
  const sub = doc.subShaders[0];
  assert.deepEqual([doc.name, sub.line, sub.passes[0].name, sub.passes[0].lod, sub.passes[0].program?.startLine], ["Check/Case", 7, "P", 50, 12]);
  assert.deepEqual(sub.commands.map((c) => c.name), ["ZWrite"]);
  assert.deepEqual(sub.tags.map((t) => `${t.key}=${t.value}`), ["RenderType=Opaque"]);
  assert.deepEqual(sub.packageRequirements.map((r) => [r.name, r.version]), [["com.unity.render-pipelines.universal", "[17.0,18.0)"], ["unity", null]]);
  assert.deepEqual(doc.customEditors.map((e) => [e.className, e.pipeline]), [["Check.Editor", "UnityEngine.Rendering.Universal.UniversalRenderPipelineAsset"]]);
  assert.deepEqual(doc.dependencies.map((d) => [d.name, d.shader]), [["AddPassShader", "Hidden/Check/Add"]]);
  assert.deepEqual(doc.fallbacks.map((f) => f.name), [null]);
  assert.deepEqual(doc.errors, []);
});

test("ShaderLab: a commented-out pass is no pass", () => {
  const doc = parse(`Shader "Check/Comment" { SubShader {
    /* Pass { Name "Old" }
       Pass { Name "Older" } */
    // Pass { Name "Line" }
    Pass { Name "Kept" }
  } }`);
  assert.deepEqual(doc.subShaders[0].passes.map((p) => p.name), ["Kept"]);
});

test("ShaderLab: errors point at the mistake and keep what came before", () => {
  const errors = (text: string) => {
    const file = new SourceFile("Check.shader", text);
    return parseShaderLab(file).errors.map((e) => `${file.positionOf(e.start).line}:${file.positionOf(e.start).col} ${formatMessage(e.message)}`);
  };
  assert.deepEqual(errors(`Shader "A" { Properties { _X ("X", Float) = 1e2 } }`), ["1:45 Expected a number, found '1e2'."]);
  assert.deepEqual(errors(`Shader "A" { SubShader { Pass {\nHLSLPROGRAM\nfloat4 f;\n} } }`), [
    "1:12 This '{' is not closed.", "1:24 This '{' is not closed.", "1:31 This '{' is not closed.", "2:1 'HLSLPROGRAM' has no closing ENDHLSL.",
  ]);
  assert.deepEqual(errors(`Shader "A" {\nHLSLPROGRAM\nENDHLSL\n}`), ["2:1 A program block belongs in a Pass."]);
  assert.deepEqual(errors(`Shader "A" { SubShader { Tags { "Queue" } } } extra`), ["1:41 Expected '=', found '}'.", "1:47 Expected 'Shader', found 'extra'."]);
  const doc = parse(`Shader "A" { Properties { _A ("A", Float) = 1\n _B ("B", } SubShader { Pass { Name "P" } } }`);
  assert.deepEqual([doc.properties.map((p) => p.name), doc.subShaders[0]?.passes[0]?.name], [["_A", "_B"], "P"]);
});
