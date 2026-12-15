// Keywords, property types and values in lower case, a Category, and LOD in a pass.
shader "ShaderLabCheck/Case"
{
    properties
    {
        _Float ("Float", float) = 1
        _Range ("Range", range(0, 2)) = 0.5
        _Tex ("Tex", 2d) = "white" {}
    }
    category
    {
        zwrite off
        subshader
        {
            tags { "RenderType" = "Opaque" "Queue" = "Geometry+1" }
            lod 200
            pass
            {
                name "MixedCase"
                tags { "LightMode" = "SRPDefaultUnlit" }
                lod 50
                cull back ztest lequal blend srcalpha oneminussrcalpha
                HLSLPROGRAM
                #pragma vertex vert
                #pragma fragment frag
                float4 vert(float4 p : POSITION) : SV_POSITION { return p; }
                half4 frag() : SV_Target { return 0; }
                ENDHLSL
            }
        }
    }
    fallback off
}
