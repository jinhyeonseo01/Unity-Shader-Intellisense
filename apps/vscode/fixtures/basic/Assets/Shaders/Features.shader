Shader "Examples/Features"
{
    SubShader
    {
        Pass
        {
            Name "ShadowCaster"
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Features.hlsl"

            float4 vert(float4 positionOS : POSITION) : SV_POSITION
            {
                return positionOS;
            }

            half4 frag() : SV_Target
            {
                return 0;
            }
            ENDHLSL
        }
        Pass
        {
            Name "ForwardLit"
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #define FEATURE_SCALE 2.0
            #include "Features.hlsl"
            #include "Packages/com.example.shaders/ShaderLibrary/Colors.hlsl"

            struct Surface
            {
                float3 albedo;
                float alpha;
            };

            float4 vert(float4 positionOS : POSITION) : SV_POSITION
            {
                return positionOS;
            }

            half4 frag() : SV_Target
            {
                Surface surface;
                surface.albedo = Grayscale(Scale(float3(1, 1, 1)));
                surface.alpha = Scale(0.5);
                return half4(surface.albedo, surface.alpha);
            }
            ENDHLSL
        }
    }
}
