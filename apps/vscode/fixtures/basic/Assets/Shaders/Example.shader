Shader "Examples/Example"
{
    SubShader
    {
        Pass
        {
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Example.hlsl"

            float4 vert(float4 positionOS : POSITION) : SV_POSITION
            {
                return positionOS;
            }

            float4 frag() : SV_Target
            {
                return float4(Tint(float3(1, 1, 1), 0.5), 1);
            }
            ENDHLSL
        }
    }
}
