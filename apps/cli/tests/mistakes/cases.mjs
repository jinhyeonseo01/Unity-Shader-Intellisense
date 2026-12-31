// Mistakes that show only in a project, and correct files that have none:
// what `check` says to each (tests/mistakes.test.ts), and whether Unity
// compiles it (pnpm oracle:mistakes). The rules of HLSL itself are kept in
// libs/engine/tests with Unity's answers. A mistake that an AI really made is
// added here.
//
//   compiles   what Unity says; null for a file that it compiles no shader of
//   says       every problem: severity, code, a part of the line it is at, and
//              the fix, or `maybe` and a part of each candidate
//   variants   those that come with other keywords
//   misses     what is wrong and not told, for a file that Unity refuses

const CORE = '#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"';
const LIGHTING_ALONE = '#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"';
const LIGHTING = `${CORE}\n            ${LIGHTING_ALONE}`;

const PROPERTIES = '_BaseMap("Map", 2D) = "white" {}\n        _BaseColor("Color", Color) = (1, 1, 1, 1)';
const MATERIAL = `TEXTURE2D(_BaseMap); SAMPLER(sampler_BaseMap);
            CBUFFER_START(UnityPerMaterial)
            float4 _BaseMap_ST;
            half4 _BaseColor;
            CBUFFER_END`;
const VARYINGS = "struct Varyings { float4 positionCS : SV_POSITION; float2 uv : TEXCOORD0; float3 normalWS : TEXCOORD1; };";
const VERTEX = `output.positionCS = TransformObjectToHClip(input.positionOS.xyz);
                output.uv = TRANSFORM_TEX(input.uv, _BaseMap);
                output.normalWS = TransformObjectToWorldNormal(input.normalOS);`;

/** An unlit URP shader that is correct but for what the case changes. */
const shader = ({ properties = PROPERTIES, pragmas = "", include = CORE, material = MATERIAL, varyings = VARYINGS, functions = "", vertex = VERTEX, fragment = "return _BaseColor;" }) => `Shader "Mistakes/NAME"
{
    Properties
    {
        ${properties}
    }
    SubShader
    {
        Tags { "RenderType" = "Opaque" "RenderPipeline" = "UniversalPipeline" }
        Pass
        {
            Name "Forward"
            Tags { "LightMode" = "UniversalForward" }
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            ${pragmas}
            ${include}
            ${material}
            struct Attributes { float4 positionOS : POSITION; float3 normalOS : NORMAL; float2 uv : TEXCOORD0; };
            ${varyings}
            ${functions}
            Varyings vert(Attributes input)
            {
                Varyings output;
                ${vertex}
                return output;
            }
            half4 frag(Varyings input) : SV_Target
            {
                ${fragment}
            }
            ENDHLSL
        }
    }
}
`;
const insert = (header) => `insert at line 20: #include "Packages/com.unity.render-pipelines.${header}"`;

export const MISTAKES = {
  "BuiltInFunction.shader": {
    text: shader({ vertex: VERTEX.replace("TransformObjectToHClip(input.positionOS.xyz)", "UnityObjectToClipPos(input.positionOS)") }),
    compiles: false, says: [["warning", "HLSL_UNRESOLVED", "UnityObjectToClipPos", "Write 'TransformObjectToHClip'"]],
  },
  "NameWithMoreWords.shader": {
    text: shader({ vertex: VERTEX.replace("TransformObjectToHClip(", "TransformObjectToHClipPos(") }),
    compiles: false, says: [["warning", "HLSL_UNRESOLVED", "TransformObjectToHClipPos", "Write 'TransformObjectToHClip'"]],
  },
  "NoLighting.shader": {
    text: shader({ fragment: "Light light = GetMainLight();\n                return half4(light.color, 1);" }),
    compiles: false,
    says: [["error", "HLSL_NOT_INCLUDED", "Light light", insert("universal/ShaderLibrary/Lighting.hlsl")], ["warning", "HLSL_NOT_INCLUDED", "GetMainLight", insert("universal/ShaderLibrary/Lighting.hlsl")]],
  },
  "NoDepthTexture.shader": {
    text: shader({ fragment: "return SampleSceneDepth(input.uv);" }),
    compiles: false, says: [["warning", "HLSL_NOT_INCLUDED", "SampleSceneDepth", insert("universal/ShaderLibrary/DeclareDepthTexture.hlsl")]],
  },
  "WrongArguments.shader": {
    text: shader({ include: LIGHTING, fragment: "return UniversalFragmentPBR(_BaseColor, input.normalWS);" }),
    compiles: false, says: [["error", "HLSL_NO_OVERLOAD", "UniversalFragmentPBR"]],
  },
  "MissingMember.shader": {
    text: shader({ fragment: "return half4(GetWorldSpaceNormalizeViewDir(input.positionWS), 1);" }),
    compiles: false, says: [["error", "HLSL_UNKNOWN_MEMBER", "input.positionWS", "maybe", "positionCS"]],
  },
  "OutsideOfTheBuffer.shader": {
    text: shader({ properties: `${PROPERTIES}\n        _Fade("Fade", Float) = 1`, functions: "float _Fade;", fragment: "return _BaseColor * _Fade;" }),
    compiles: true, says: [["info", "SL_SRP_BATCHER", "_Fade"]],
  },
  "NotDeclared.shader": {
    text: shader({ properties: `${PROPERTIES}\n        _Fade("Fade", Float) = 1`, fragment: "return _BaseColor * _Fade;" }),
    compiles: false, says: [["error", "SL_MISSING_VARIABLE", "_Fade", "float _Fade;"]],
  },
  "UnderKeyword.shader": {
    text: shader({ pragmas: "#pragma shader_feature_local _RIM_ON", fragment: "half4 color = _BaseColor;\n                #ifdef _RIM_ON\n                color.rgb += rimStrength;\n                #endif\n                return color;" }),
    compiles: false, says: [], variants: [["warning", "HLSL_UNRESOLVED", "rimStrength"]],
  },
  "OtherLanguage.shader": {
    text: shader({ fragment: "vec3 color = mix(_BaseColor.rgb, input.normalWS, 0.5);\n                return half4(color, 1);" }),
    compiles: false, says: [["error", "HLSL_UNKNOWN_TYPE", "vec3", "Write 'float3'"], ["warning", "HLSL_UNRESOLVED", "mix(", "Write 'lerp'"]],
  },
  "SurfaceShaderHabits.shader": {
    text: shader({ fragment: "fixed4 color = tex2D(_MainTex, input.uv);\n                return color;" }),
    compiles: false, says: [["error", "HLSL_UNKNOWN_TYPE", "fixed4", "Write 'half4'"], ["warning", "HLSL_UNRESOLVED", "_MainTex"]],
  },
  "ReturnOnOneBranch.shader": {
    text: shader({ functions: "half Fade(half x) { if (x > 0) return x; }", fragment: "return _BaseColor * Fade(input.uv.x);" }),
    compiles: false, says: [], misses: "a function that returns a value on one branch only",
  },
  "LightingWithoutCore.shader": {
    text: shader({ include: LIGHTING_ALONE, fragment: "return half4(GetMainLight().color, 1);" }),
    compiles: false, says: [["error", "HLSL_HEADER_NEEDS", "Lighting.hlsl", "ShaderLibrary/Core.hlsl"]],
  },
  "DepthOnOneSide.shader": {
    text: shader({ functions: "half4 Shade(Varyings input, out float depth : SV_DepthLessEqual) : SV_Target { depth = input.positionCS.z; return _BaseColor; }" }).replace("#pragma fragment frag", "#pragma fragment Shade"),
    compiles: false, says: [["error", "HLSL_INTERPOLATION", "positionCS : SV_POSITION", "Add 'linear noperspective centroid'"]],
  },
  "OneRegister.shader": {
    text: shader({ functions: "Texture2D _A : register(t3); Texture2D _B : register(t3);", fragment: "return _A.Load(int3(0, 0, 0)) + _B.Load(int3(0, 0, 0));" }),
    compiles: false, says: [], misses: "two resources in one register",
  },
  "OtherKernel.compute": {
    text: "#pragma kernel First\n#pragma kernel Second OTHER\nRWTexture2D<float4> Result;\n[numthreads(8, 8, 1)]\nvoid First(uint3 id : SV_DispatchThreadID) { Result[id.xy] = 0; }\n#ifdef OTHER\nvoid Second(uint3 id : SV_DispatchThreadID) { Result[id.xy] = 1; }\n#endif\n",
    compiles: false, says: [["error", "HLSL_ENTRY", "void Second"]],
  },
  "Names.cs": {
    text: 'using UnityEngine;\npublic class Names : MonoBehaviour\n{\n    void Start()\n    {\n        var material = new Material(Shader.Find("Mistakes/Correct"));\n        material.SetColor("_BaseColr", Color.red);\n    }\n}\n',
    compiles: null, says: [["warning", "CS_PROPERTY_NOT_FOUND", '"_BaseColr"']],
  },

  // Nothing is to be said of these.
  "Correct.shader": {
    text: shader({
      pragmas: "#pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE _MAIN_LIGHT_SHADOWS_SCREEN\n            #pragma shader_feature_local_fragment _TINT_ON",
      include: LIGHTING,
      fragment: `half4 color = SAMPLE_TEXTURE2D(_BaseMap, sampler_BaseMap, input.uv);
                #ifdef _TINT_ON
                color *= _BaseColor;
                #endif
                Light light = GetMainLight();
                return half4(color.rgb * light.color * saturate(dot(input.normalWS, light.direction)), color.a);`,
    }),
    compiles: true, says: [], variants: [],
  },
  // It compiles and draws without shadows, which can be meant.
  "NoShadowKeywords.shader": {
    text: shader({ include: LIGHTING, fragment: "Light light = GetMainLight(TransformWorldToShadowCoord(input.normalWS));\n                return half4(light.color * light.shadowAttenuation, 1);" }),
    compiles: true, says: [],
  },
  "Correct.compute": {
    text: "#pragma kernel Clear\n#pragma kernel Fill VALUE=2\nRWTexture2D<float4> Result;\n#ifndef VALUE\n#define VALUE 0\n#endif\n[numthreads(8, 8, 1)]\nvoid Clear(uint3 id : SV_DispatchThreadID) { Result[id.xy] = VALUE; }\n[numthreads(8, 8, 1)]\nvoid Fill(uint3 id : SV_DispatchThreadID) { Result[id.xy] = VALUE; }\n",
    compiles: true, says: [],
  },
  "Correct.raytrace": {
    text: '#pragma max_recursion_depth 1\nstruct Payload { float4 color; };\nRWTexture2D<float4> Result;\n[shader("raygeneration")]\nvoid Generate() { Result[DispatchRaysIndex().xy] = 1; }\n[shader("miss")]\nvoid Miss(inout Payload payload : SV_RayPayload) { payload.color = 0; }\n',
    compiles: true, says: [],
  },
};
for (const [name, mistake] of Object.entries(MISTAKES)) mistake.text = mistake.text.replace("Mistakes/NAME", `Mistakes/${name.replace(/\..*/, "")}`);
