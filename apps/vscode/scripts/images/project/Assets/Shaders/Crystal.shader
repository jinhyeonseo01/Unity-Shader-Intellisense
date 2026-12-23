Shader "Samples/Crystal"
{
    Properties
    {
        [MainTexture] _BaseMap ("Base Map", 2D) = "white" {}
        [MainColor] _BaseColor ("Base Color", Color) = (0.2, 0.7, 1, 1)
        [Toggle(_RIM)] _Rim ("Rim Light", Float) = 1
        [HDR] _RimColor ("Rim Color", Color) = (0.6, 0.9, 1, 1)
        _RimPower ("Rim Power", Range(1, 8)) = 3
    }

    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "RenderType" = "Opaque" }

        Pass
        {
            Name "ForwardLit"
            Tags { "LightMode" = "UniversalForward" }

            HLSLPROGRAM
            #pragma vertex Vertex
            #pragma fragment Fragment
            #pragma shader_feature_local_fragment _RIM
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE
            #pragma multi_compile _ _ADDITIONAL_LIGHTS

            #include "CrystalInput.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"

            half4 Fragment(Varyings input) : SV_Target
            {
                half3 normal = normalize(input.normalWS);
                half4 color = SAMPLE_TEXTURE2D(_BaseMap, sampler_BaseMap, input.uv) * _BaseColor;

                float4 shadowCoord = TransformWorldToShadowCoord(input.positionWS);
                Light light = GetMainLight(shadowCoord, true, false);
                half3 radiance = light.color * light.shadowAttenuation;
                half3 lit = LightingLambert(radiance, light.direction, normal);

            #if defined(_ADDITIONAL_LIGHTS)
                uint count = GetAdditionalLightsCount();
                for (uint i = 0; i < count; i++)
                {
                    Light extra = GetAdditionalLight(i, input.positionWS);
                    radiance = extra.color * extra.distanceAttenuation;
                    lit += LightingLambert(radiance, extra.direction, normal);
                }
            #endif

            #if defined(_RIM)
                half3 view = GetWorldSpaceNormalizeViewDir(input.positionWS);
                half rim = pow(1.0 - saturate(dot(normal, view)), _RimPower);
                lit += rim * _RimColor.rgb;
            #endif

                return half4(color.rgb * lit, color.a);
            }
            ENDHLSL
        }
    }
}
