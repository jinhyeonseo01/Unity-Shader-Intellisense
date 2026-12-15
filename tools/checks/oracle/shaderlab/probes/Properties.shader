// Property types, default shapes and attributes.
Shader "ShaderLabCheck/Properties"
{
    Properties
    {
        [Header(Surface Options)] [Space(10)] _Negative ("Negative", Float) = -1.5
        [IntRange] _Steps ("Steps", Range(1, 8)) = 4
        [PowerSlider(3.0)] _Power ("Power", Range(0.01, 1)) = 0.08
        _Int ("Int", Int) = 2
        _Integer ("Integer", Integer) = 3
        [Enum(UnityEngine.Rendering.CullMode)] _Cull ("Cull", Float) = 2
        [Enum(Off, 0, On, 1)] _ZWrite ("ZWrite", Float) = 1
        [KeywordEnum(None, Add, Multiply)] _Overlay ("Overlay", Float) = 0
        [Toggle(_PROBE_ON)] _Probe ("Probe", Float) = 0
        [ToggleOff] _ProbeOff ("Probe Off", Float) = 1
        [MainColor] [HDR] _Color ("Color", Color) = (1, 0.5, 0.25, 1)
        _Color3 ("Color3", Color) = (0.5, 0.5, 0.5)
        _Vector ("Vector", Vector) = (1, 2, 3, 4)
        _Vector3 ("Vector3", Vector) = (1, 2, 3)
        [MainTexture] [NoScaleOffset] _MainTex ("Main", 2D) = "white" {}
        [Normal] _Bump ("Bump", 2D) = "bump" {}
        _NoBraces ("No Braces", 2D) = "black"
        [Gamma] [PerRendererData] [HideInInspector] _Hidden ("Hidden", Float) = 0
        _Array ("Array", 2DArray) = "" {}
        _Volume ("Volume", 3D) = "" {}
        _Cube ("Cube", Cube) = "grey" {}
        _CubeArray ("CubeArray", CubeArray) = "" {}
    }
    SubShader
    {
        Pass
        {
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            float4 vert(float4 p : POSITION) : SV_POSITION { return p; }
            half4 frag() : SV_Target { return 0; }
            ENDHLSL
        }
    }
}
