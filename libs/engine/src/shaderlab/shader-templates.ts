// What the editor's "New Shader" starts from: the site's templates that make a
// shader file, and more for the Built-in pipeline and for ray tracing, which
// the site's workspaces do not list.
import { indentBlock } from "./shaderlab-template";
import { buildWorkspaceTemplateFiles, sanitizeSymbolName, toShaderPathName, trimExtension, type WorkspaceTemplateFile } from "./file-templates";
import type { ShaderTemplateId } from "./shader-template-list";

/** The files a template makes. The first is the one that was named. */
export function buildShaderTemplateFiles(fileName: string, template: ShaderTemplateId): WorkspaceTemplateFile[] {
  const one = (source: string) => [{ fileName, source }];
  switch (template) {
    case "shader-builtin-unlit": return one(unlitShader(toShaderPathName(fileName, "Custom")));
    case "shader-builtin-diffuse": return one(diffuseShader(toShaderPathName(fileName, "Custom")));
    case "shader-builtin-image-effect": return one(imageEffectShader(toShaderPathName(fileName, "Hidden/Custom")));
    case "raytrace-camera-rays": return one(CAMERA_RAYS);
    case "shader-ray-hit": return one(rayHitShader(toShaderPathName(fileName, "Custom")));
    case "urtshader-ray-query": return one(rayQuery(sanitizeSymbolName(trimExtension(fileName))));
    default: return buildWorkspaceTemplateFiles(fileName, template);
  }
}

const unlitShader = (name: string) => `Shader "${name}"
{
    Properties
    {
        _MainTex ("Texture", 2D) = "white" {}
        _Color ("Color", Color) = (1, 1, 1, 1)
    }

    SubShader
    {
        Tags { "RenderType" = "Opaque" "Queue" = "Geometry" }
        LOD 100

        Pass
        {
            CGPROGRAM
            #pragma vertex Vertex
            #pragma fragment Fragment
            #pragma multi_compile_fog
            #pragma multi_compile_instancing

            #include "UnityCG.cginc"

            struct Attributes
            {
                float4 vertex : POSITION;
                float2 uv : TEXCOORD0;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            struct Varyings
            {
                float4 pos : SV_POSITION;
                float2 uv : TEXCOORD0;
                UNITY_FOG_COORDS(1)
                UNITY_VERTEX_OUTPUT_STEREO
            };

            sampler2D _MainTex;
            float4 _MainTex_ST;
            fixed4 _Color;

            Varyings Vertex(Attributes input)
            {
                Varyings output;
                UNITY_SETUP_INSTANCE_ID(input);
                UNITY_INITIALIZE_OUTPUT(Varyings, output);
                UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(output);
                output.pos = UnityObjectToClipPos(input.vertex);
                output.uv = TRANSFORM_TEX(input.uv, _MainTex);
                UNITY_TRANSFER_FOG(output, output.pos);
                return output;
            }

            fixed4 Fragment(Varyings input) : SV_Target
            {
                fixed4 color = tex2D(_MainTex, input.uv) * _Color;
                UNITY_APPLY_FOG(input.fogCoord, color);
                return color;
            }
            ENDCG
        }
    }
}
`;

const diffuseShader = (name: string) => `Shader "${name}"
{
    Properties
    {
        _MainTex ("Texture", 2D) = "white" {}
        _Color ("Color", Color) = (1, 1, 1, 1)
    }

    SubShader
    {
        Tags { "RenderType" = "Opaque" "Queue" = "Geometry" }
        LOD 100

        CGINCLUDE
        #include "UnityCG.cginc"
        #include "Lighting.cginc"
        #include "AutoLight.cginc"

        struct Varyings
        {
            float4 pos : SV_POSITION;
            float2 uv : TEXCOORD0;
            float3 positionWS : TEXCOORD1;
            half3 normalWS : TEXCOORD2;
            UNITY_FOG_COORDS(3)
            UNITY_LIGHTING_COORDS(4, 5)
            UNITY_VERTEX_OUTPUT_STEREO
        };

        sampler2D _MainTex;
        float4 _MainTex_ST;
        fixed4 _Color;

        // Unity's lighting macros read the names v, vertex and pos.
        Varyings Vertex(appdata_full v)
        {
            Varyings o;
            UNITY_SETUP_INSTANCE_ID(v);
            UNITY_INITIALIZE_OUTPUT(Varyings, o);
            UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(o);
            o.pos = UnityObjectToClipPos(v.vertex);
            o.uv = TRANSFORM_TEX(v.texcoord, _MainTex);
            o.positionWS = mul(unity_ObjectToWorld, v.vertex).xyz;
            o.normalWS = UnityObjectToWorldNormal(v.normal);
            UNITY_TRANSFER_LIGHTING(o, v.texcoord1.xy);
            UNITY_TRANSFER_FOG(o, o.pos);
            return o;
        }

        // The light of the pass: the main one in ForwardBase, one more in each ForwardAdd.
        fixed4 Shade(Varyings i, half3 ambient)
        {
            fixed4 albedo = tex2D(_MainTex, i.uv) * _Color;
            half3 lightDirection = normalize(UnityWorldSpaceLightDir(i.positionWS));
            UNITY_LIGHT_ATTENUATION(attenuation, i, i.positionWS);
            half diffuse = saturate(dot(normalize(i.normalWS), lightDirection));
            fixed4 color = fixed4(albedo.rgb * (_LightColor0.rgb * diffuse * attenuation + ambient), 1);
            UNITY_APPLY_FOG(i.fogCoord, color);
            return color;
        }
        ENDCG

        Pass
        {
            Name "FORWARD"
            Tags { "LightMode" = "ForwardBase" }

            CGPROGRAM
            #pragma vertex Vertex
            #pragma fragment Fragment
            #pragma multi_compile_fwdbase nolightmap nodynlightmap nodirlightmap
            #pragma multi_compile_fog
            #pragma multi_compile_instancing

            fixed4 Fragment(Varyings i) : SV_Target
            {
                return Shade(i, ShadeSH9(half4(normalize(i.normalWS), 1)));
            }
            ENDCG
        }

        Pass
        {
            Name "FORWARD_DELTA"
            Tags { "LightMode" = "ForwardAdd" }
            Blend One One
            ZWrite Off

            CGPROGRAM
            #pragma vertex Vertex
            #pragma fragment Fragment
            #pragma multi_compile_fwdadd_fullshadows
            #pragma multi_compile_fog

            fixed4 Fragment(Varyings i) : SV_Target
            {
                return Shade(i, 0);
            }
            ENDCG
        }

        Pass
        {
            Name "SHADOWCASTER"
            Tags { "LightMode" = "ShadowCaster" }

            CGPROGRAM
            #pragma vertex ShadowVertex
            #pragma fragment ShadowFragment
            #pragma multi_compile_shadowcaster
            #pragma multi_compile_instancing

            struct ShadowVaryings
            {
                V2F_SHADOW_CASTER;
                UNITY_VERTEX_OUTPUT_STEREO
            };

            ShadowVaryings ShadowVertex(appdata_base v)
            {
                ShadowVaryings o;
                UNITY_SETUP_INSTANCE_ID(v);
                UNITY_INITIALIZE_OUTPUT(ShadowVaryings, o);
                UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(o);
                TRANSFER_SHADOW_CASTER_NORMALOFFSET(o)
                return o;
            }

            float4 ShadowFragment(ShadowVaryings i) : SV_Target
            {
                SHADOW_CASTER_FRAGMENT(i)
            }
            ENDCG
        }
    }
}
`;

const imageEffectShader = (name: string) => `// Draw it with Graphics.Blit(source, destination, material) in OnRenderImage.
Shader "${name}"
{
    Properties
    {
        [HideInInspector] _MainTex ("Source", 2D) = "white" {}
        _Intensity ("Intensity", Range(0, 1)) = 1
    }

    SubShader
    {
        Cull Off
        ZWrite Off
        ZTest Always

        Pass
        {
            CGPROGRAM
            #pragma vertex vert_img
            #pragma fragment Fragment

            #include "UnityCG.cginc"

            UNITY_DECLARE_SCREENSPACE_TEXTURE(_MainTex);
            half _Intensity;

            fixed4 Fragment(v2f_img input) : SV_Target
            {
                UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(input);
                fixed4 color = UNITY_SAMPLE_SCREENSPACE_TEXTURE(_MainTex, input.uv);
                color.rgb = lerp(color.rgb, Luminance(color.rgb).xxx, _Intensity);
                return color;
            }
            ENDCG
        }
    }
}
`;

// The ray and hit templates are used together: what a ray carries and the name
// of the pass are the same in both.
const PAYLOAD = `struct RayPayload
{
    float4 color;
};`;
const RAY_PASS = "RayTracing";

const CAMERA_RAYS = `// One ray for each pixel of the camera. From C#, before DispatchRays("RayGeneration", width, height, 1):
//   shader.SetShaderPass("${RAY_PASS}");   the pass of the materials that has the closest hit shader
//   shader.SetAccelerationStructure("_SceneAccelStruct", accelerationStructure);
//   shader.SetTexture("_Result", renderTexture);   made with enableRandomWrite
//   shader.SetMatrix("_CameraToWorld", camera.cameraToWorldMatrix);
//   shader.SetMatrix("_InverseProjection", camera.projectionMatrix.inverse);
#pragma max_recursion_depth 1

RaytracingAccelerationStructure _SceneAccelStruct;
RWTexture2D<float4> _Result;
float4x4 _CameraToWorld;
float4x4 _InverseProjection;

// The same as in the hit shaders.
${PAYLOAD}

[shader("raygeneration")]
void RayGeneration()
{
    uint2 pixel = DispatchRaysIndex().xy;
    float2 ndc = (pixel + 0.5) / DispatchRaysDimensions().xy * 2.0 - 1.0;
    float3 directionVS = mul(_InverseProjection, float4(ndc, 0.0, 1.0)).xyz;

    RayDesc ray;
    ray.Origin = mul(_CameraToWorld, float4(0.0, 0.0, 0.0, 1.0)).xyz;
    ray.Direction = normalize(mul((float3x3)_CameraToWorld, directionVS));
    ray.TMin = 0.01;
    ray.TMax = 1000.0;

    RayPayload payload;
    payload.color = 0.0;
    // Flags, instance mask, hit group offset, geometry multiplier, miss shader.
    TraceRay(_SceneAccelStruct, RAY_FLAG_NONE, 0xFF, 0, 1, 0, ray, payload);
    _Result[pixel] = payload.color;
}

[shader("miss")]
void Miss(inout RayPayload payload : SV_RayPayload)
{
    float height = saturate(WorldRayDirection().y * 0.5 + 0.5);
    payload.color = float4(lerp(float3(0.9, 0.9, 0.9), float3(0.4, 0.6, 1.0), height), 1.0);
}
`;

const rayHitShader = (name: string) => `Shader "${name}"
{
    Properties
    {
        _BaseMap ("Base Map", 2D) = "white" {}
        _BaseColor ("Base Color", Color) = (1, 1, 1, 1)
    }

    SubShader
    {
        Tags { "RenderType" = "Opaque" "Queue" = "Geometry" }

        // What the camera sees. Without a LightMode both URP and the Built-in pipeline draw it.
        Pass
        {
            Name "Unlit"

            HLSLPROGRAM
            #pragma vertex Vertex
            #pragma fragment Fragment

            #include "UnityCG.cginc"

            struct Varyings
            {
                float4 pos : SV_POSITION;
                float2 uv : TEXCOORD0;
                UNITY_VERTEX_OUTPUT_STEREO
            };

            sampler2D _BaseMap;
            float4 _BaseMap_ST;
            float4 _BaseColor;

            Varyings Vertex(appdata_base input)
            {
                Varyings output;
                UNITY_SETUP_INSTANCE_ID(input);
                UNITY_INITIALIZE_OUTPUT(Varyings, output);
                UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(output);
                output.pos = UnityObjectToClipPos(input.vertex);
                output.uv = TRANSFORM_TEX(input.texcoord, _BaseMap);
                return output;
            }

            float4 Fragment(Varyings input) : SV_Target
            {
                return tex2D(_BaseMap, input.uv) * _BaseColor;
            }
            ENDHLSL
        }

        // What a ray sees.
        Pass
        {
            // The name that SetShaderPass("${RAY_PASS}") looks for.
            Name "${RAY_PASS}"
            Tags { "LightMode" = "${RAY_PASS}" }

            HLSLPROGRAM
            #pragma raytracing HitShaders

            #include "UnityRayTracingMeshUtils.cginc"

            Texture2D<float4> _BaseMap;
            SamplerState sampler_BaseMap;
            float4 _BaseMap_ST;
            float4 _BaseColor;

            // The same as in the .raytrace file.
${indentBlock(PAYLOAD, 3)}

            struct TriangleAttributes
            {
                float2 barycentrics;
            };

            [shader("closesthit")]
            void ClosestHit(inout RayPayload payload : SV_RayPayload, TriangleAttributes attributes : SV_IntersectionAttributes)
            {
                uint3 indices = UnityRayTracingFetchTriangleIndices(PrimitiveIndex());
                float3 weights = float3(1.0 - attributes.barycentrics.x - attributes.barycentrics.y, attributes.barycentrics);

                float3 normalOS = 0.0;
                float2 uv = 0.0;
                for (uint corner = 0; corner < 3; corner++)
                {
                    normalOS += UnityRayTracingFetchVertexAttribute3(indices[corner], kVertexAttributeNormal) * weights[corner];
                    uv += UnityRayTracingFetchVertexAttribute2(indices[corner], kVertexAttributeTexCoord0) * weights[corner];
                }
                float3 normalWS = normalize(mul(normalOS, (float3x3)WorldToObject3x4()));

                // A ray has no screen derivatives: choose the mip level.
                float4 color = _BaseMap.SampleLevel(sampler_BaseMap, uv * _BaseMap_ST.xy + _BaseMap_ST.zw, 0.0) * _BaseColor;
                // Lit from the ray's origin.
                payload.color = float4(color.rgb * saturate(dot(normalWS, -WorldRayDirection())), 1.0);
            }
            ENDHLSL
        }
    }
}
`;

const rayQuery = (name: string) => `// Traces rays on the GPU's ray tracing hardware or, without it, in a compute shader.
// Unity's Core package compiles it for both: load it with RayTracingContext.CreateRayTracingShader.
#pragma only_renderers d3d11 vulkan metal xboxseries ps5
#define UNIFIED_RT_GROUP_SIZE_X 64
#define UNIFIED_RT_GROUP_SIZE_Y 1
#define UNIFIED_RT_RAYGEN_FUNC ${name}RayGen

#include "Packages/com.unity.render-pipelines.core/Runtime/UnifiedRayTracing/TraceRayAndQueryHit.hlsl"

UNIFIED_RT_DECLARE_ACCEL_STRUCT(_AccelStruct);

StructuredBuffer<float3> _Origins;
StructuredBuffer<float3> _Directions;
// The distance to what each ray hits, or -1.
RWStructuredBuffer<float> _Distances;
float _MaxDistance;

void ${name}RayGen(UnifiedRT::DispatchInfo dispatchInfo)
{
    uint index = dispatchInfo.globalThreadIndex;

    UnifiedRT::Ray ray;
    ray.origin = _Origins[index];
    ray.direction = _Directions[index];
    ray.tMin = 0.001;
    ray.tMax = _MaxDistance;

    UnifiedRT::RayTracingAccelStruct accelStruct = UNIFIED_RT_GET_ACCEL_STRUCT(_AccelStruct);
    UnifiedRT::Hit hit = UnifiedRT::TraceRayClosestHit(dispatchInfo, accelStruct, 0xFFFFFFFF, ray, UnifiedRT::kRayFlagNone);
    _Distances[index] = hit.IsValid() ? hit.hitDistance : -1.0;
}
`;
