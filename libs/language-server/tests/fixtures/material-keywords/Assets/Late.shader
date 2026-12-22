Shader "Hidden/MaterialKeywordsOracle/Late"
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
            #pragma shader_feature_local ORACLE_A
            #pragma shader_feature_local ORACLE_B
            #pragma shader_feature_local ORACLE_C
            #include "UnityCG.cginc"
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
