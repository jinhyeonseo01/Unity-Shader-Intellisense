// The rendering settings Unity reads from a project: for each quality level,
// the URP Asset it renders with, that asset's default renderer and renderer
// features, and URP's graphics settings, as Unity holds them once loaded
// (missing fields filled in, older assets upgraded). Written in the names of
// the engine's rendering environment (libs/engine/src/profile/
// rendering-environment.ts) so that the language server's static reading can
// be compared with it.
//
// tools/oracle/rendering-settings-oracle.mjs copies this into a copy of
// libs/language-server/tests/fixtures/urp-settings and runs:
//   Unity.exe -batchmode -nographics -projectPath <copy>
//             -executeMethod RenderingSettingsOracle.Run -quit -logFile <log>
// Output: OracleOutput/rendering-settings.json

using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

public static class RenderingSettingsOracle
{
    public static void Run()
    {
        var names = QualitySettings.names;
        var levels = Enumerable.Range(0, names.Length).Select(index => Level(index, names[index]));
        Directory.CreateDirectory("OracleOutput");
        File.WriteAllText("OracleOutput/rendering-settings.json", "[\n" + string.Join(",\n", levels) + "\n]\n");
    }

    static string Level(int index, string name)
    {
        var pipeline = QualitySettings.GetRenderPipelineAssetAt(index) ?? GraphicsSettings.defaultRenderPipeline;
        var fields = new List<string>
        {
            Pair("name", Text(name)),
            Pair("pipelineAsset", pipeline ? Text(AssetDatabase.GetAssetPath(pipeline)) : "null"),
        };
        var asset = pipeline as UniversalRenderPipelineAsset;
        fields.Add(Pair("settings", asset ? Settings(asset) : "null"));
        fields.Add(Pair("msaa", asset ? Bool(asset.msaaSampleCount > 1) : "null"));
        return "  {" + string.Join(", ", fields) + "}";
    }

    static string Settings(UniversalRenderPipelineAsset asset)
    {
        var a = new SerializedObject(asset);
        int Int(SerializedObject o, string property) => o.FindProperty(property).intValue;
        bool Flag(SerializedObject o, string property) => o.FindProperty(property).boolValue;

        var renderers = a.FindProperty("m_RendererDataList");
        var data = renderers.GetArrayElementAtIndex(Int(a, "m_DefaultRendererIndex")).objectReferenceValue as UniversalRendererData;
        var r = data ? new SerializedObject(data) : null;
        // The first active feature of a type, as URP allows one of each.
        ScriptableRendererFeature Feature(string type) =>
            data ? data.rendererFeatures.FirstOrDefault(feature => feature && feature.isActive && feature.GetType().Name == type) : null;
        var ssao = Feature("ScreenSpaceAmbientOcclusion");
        var decal = Feature("DecalRendererFeature");
        var d = decal ? new SerializedObject(decal) : null;
        var technique = d != null ? new[] { "automatic", "dbuffer", "screen-space" }[Int(d, "m_Settings.technique")] : "automatic";

        var exposure = GraphicsSettings.GetRenderPipelineSettings<URPExposureSettings>();
        var falloff = GraphicsSettings.GetRenderPipelineSettings<URPLightFalloffSettings>();
        var lightmaps = GraphicsSettings.GetRenderPipelineSettings<LightmapSamplingSettings>();
        var probes = GraphicsSettings.GetRenderPipelineSettings<URPReflectionProbeSettings>();

        var settings = new List<string>
        {
            Pair("renderingPath", Text(new[] { "forward", "deferred", "forward-plus", "deferred-plus" }[r != null ? Int(r, "m_RenderingMode") : 0])),
            Pair("accurateGbufferNormals", Bool(r != null && Flag(r, "m_AccurateGbufferNormals"))),
            Pair("mainLightPerPixel", Bool(asset.mainLightRenderingMode == LightRenderingMode.PerPixel)),
            Pair("additionalLights", Text(asset.additionalLightsRenderingMode == LightRenderingMode.Disabled ? "disabled"
                : asset.additionalLightsRenderingMode == LightRenderingMode.PerVertex ? "per-vertex" : "per-pixel")),
            Pair("renderingLayers", Bool(Flag(a, "m_SupportsLightLayers"))),
            Pair("lightCookies", Bool(asset.supportsLightCookies)),
            Pair("mixedLighting", Bool(asset.supportsMixedLighting)),
            Pair("reflectionProbeBlending", Bool(Flag(a, "m_ReflectionProbeBlending"))),
            Pair("reflectionProbeBoxProjection", Bool(Flag(a, "m_ReflectionProbeBoxProjection"))),
            Pair("reflectionProbeAtlas", Bool(Flag(a, "m_ReflectionProbeAtlas"))),
            Pair("adaptiveProbeVolumes", Bool(Int(a, "m_LightProbeSystem") == 1)),
            Pair("probeVolumeShBands", Int(a, "m_ProbeVolumeSHBands") == 2 ? "2" : "1"),
            Pair("shEvaluation", Text(new[] { "auto", "per-vertex", "mixed", "per-pixel" }[Int(a, "m_ShEvalMode")])),
            Pair("mainLightShadows", Bool(asset.supportsMainLightShadows)),
            Pair("cascadeCount", asset.shadowCascadeCount.ToString()),
            Pair("additionalLightShadows", Bool(asset.supportsAdditionalLightShadows)),
            Pair("softShadows", Bool(asset.supportsSoftShadows)),
            Pair("softShadowQuality", Text(new[] { "medium", "low", "medium", "high" }[Int(a, "m_SoftShadowQuality")])),
            Pair("ssao", Bool(ssao)),
            Pair("ssaoAfterOpaque", Bool(ssao && new SerializedObject(ssao).FindProperty("m_Settings.AfterOpaque").boolValue)),
            Pair("screenSpaceShadows", Bool(Feature("ScreenSpaceShadows"))),
            Pair("decal", Text(decal ? technique : "none")),
            Pair("decalSurfaceData", Text(technique == "automatic" ? "albedo-normal-maos"
                : new[] { "albedo", "albedo-normal", "albedo-normal-maos" }[Int(d, "m_Settings.dBufferSettings.surfaceData")])),
            Pair("decalLayers", Bool(d != null && Flag(d, "m_Settings.decalLayers"))),
            Pair("volumetricFog", Bool(Feature("VolumetricFogRendererFeature"))),
            Pair("gpuResidentDrawer", Bool(asset.gpuResidentDrawerMode != GPUResidentDrawerMode.Disabled)),
            Pair("lightmapBicubicSampling", Bool(lightmaps.useBicubicLightmapSampling)),
            Pair("reflectionProbeRotation", Bool(probes.UseReflectionProbeRotation)),
            Pair("exposure", Bool(exposure.UseExposure)),
            Pair("lightFalloff", Text(falloff.lightFalloffMode == LightFalloffMode.Quadratic ? "quadratic" : "inverse-squared")),
            Pair("xrMobile", "false"),
        };
        return "{" + string.Join(", ", settings) + "}";
    }

    static string Pair(string key, string value) => $"\"{key}\": {value}";
    static string Text(string value) => "\"" + value.Replace("\\", "\\\\").Replace("\"", "\\\"") + "\"";
    static string Bool(bool value) => value ? "true" : "false";
}
