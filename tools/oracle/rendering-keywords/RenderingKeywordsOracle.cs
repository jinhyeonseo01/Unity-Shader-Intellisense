// Which of URP's global keywords are on in a pass, for environments of the
// site's and the extension's rules: tools/oracle/rendering-keywords-oracle.mjs
// says how it is run.
//
// Each case is a URP Asset, a renderer and a scene of its own, rendered with
// shaders that draw the state of eight keywords each as a row of squares. The
// rows are drawn by the pass itself, so they show what a shader's variant gets
// and not what the C# meant to set.
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Text;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.SceneManagement;
using Object = UnityEngine.Object;

public static class RenderingKeywordsOracle
{
    const int Square = 8;
    const int KeywordsPerRow = 8;
    // The keywords of a row, three squares of its number, and one that is always on.
    const int Columns = KeywordsPerRow + 4;
    const int Always = Columns - 1;
    const int Width = Columns * Square;

    static string[] keywords;
    static int rows;
    static readonly List<Object> made = new List<Object>();

    public static void Run()
    {
        keywords = File.ReadAllLines("OracleInput/keywords.txt");
        rows = (keywords.Length + KeywordsPerRow - 1) / KeywordsPerRow;
        ShaderUtil.allowAsyncCompilation = false;
        var pipeline = (UniversalRenderPipelineAsset)GraphicsSettings.currentRenderPipeline;
        var renderer = Read<ScriptableRendererData[]>(pipeline, "m_RendererDataList").OfType<UniversalRendererData>().First();
        var stage = new Stage();
        var output = new StringBuilder();
        foreach (var line in File.ReadAllLines("OracleInput/cases.txt"))
        {
            var parts = line.Split('\t');
            var values = parts[1].Split(';').Select(pair => pair.Split('=')).ToDictionary(pair => pair[0], pair => pair[1]);
            var found = Measure(new Case(values), stage, pipeline, renderer);
            output.Append(parts[0]).Append('\t').AppendJoin('\t', found.Select(pass => pass.Key + "=" + string.Join(" ", pass.Value))).Append('\n');
        }
        Directory.CreateDirectory("OracleOutput");
        File.WriteAllText("OracleOutput/keywords.txt", $"{Application.unityVersion}\t{SystemInfo.graphicsDeviceType}\n{output}");
    }

    /** The environment of a case, by the names of its settings. */
    class Case
    {
        readonly Dictionary<string, string> values;
        public Case(Dictionary<string, string> values) { this.values = values; }
        public string this[string name] => values[name];
        public bool On(string name) => values[name] == "true";
        public int Int(string name) => int.Parse(values[name]);
        /** The place of the value among these names. */
        public int Index(string name, params string[] names)
        {
            var index = Array.IndexOf(names, values[name]);
            return index >= 0 ? index : throw new Exception($"{name}={values[name]} is not known");
        }
        public bool Deferred => values["settings.renderingPath"].StartsWith("deferred");
    }

    /** The objects every case is rendered with. */
    class Stage
    {
        public readonly Camera Camera;
        public readonly Light Sun, Spot;
        public readonly Texture2D Cookie;
        public readonly ScreenSpaceAmbientOcclusionVolumeOverride Occlusion;
        public readonly ScreenSpaceReflectionVolumeSettings Reflection;
        public readonly FogVolumeComponent Fog;
        /** Shaders with a GBuffer pass, and those that deferred draws in its forward pass. */
        public readonly GameObject Lit, ForwardOnly;

        public Stage()
        {
            // It unloads what no scene uses, so everything else is made after it.
            EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
            Cookie = new Texture2D(16, 16);
            // Something in view that takes and casts shadows, without which URP makes no shadow maps.
            Cube(new Vector3(0, 0, 6), Vector3.one);
            Cube(new Vector3(0, -1, 6), new Vector3(10, 0.1f, 10));
            Sun = MakeLight(LightType.Directional, new Vector3(0, 5, 0), Quaternion.Euler(50, -30, 0));
            Sun.intensity = 2;
            Spot = MakeLight(LightType.Spot, new Vector3(0, 4, 6), Quaternion.Euler(90, 0, 0));
            Spot.range = 20;
            Spot.spotAngle = 80;
            Camera = new GameObject("Camera").AddComponent<Camera>();
            Camera.nearClipPlane = 0.1f;
            Camera.farClipPlane = 100;
            Camera.clearFlags = CameraClearFlags.SolidColor;
            Camera.backgroundColor = Color.black;
            Camera.gameObject.AddComponent<UniversalAdditionalCameraData>();
            Camera.enabled = false;
            // A volume over those of the project, as the volume of a scene is.
            var volume = new GameObject("Volume").AddComponent<Volume>();
            volume.isGlobal = true;
            volume.priority = 10000;
            volume.sharedProfile = ScriptableObject.CreateInstance<VolumeProfile>();
            Occlusion = volume.sharedProfile.Add<ScreenSpaceAmbientOcclusionVolumeOverride>(true);
            Reflection = volume.sharedProfile.Add<ScreenSpaceReflectionVolumeSettings>(true);
            Fog = volume.sharedProfile.Add<FogVolumeComponent>(true);
            Lit = Rows(false);
            ForwardOnly = Rows(true);
        }

        static void Cube(Vector3 position, Vector3 scale)
        {
            var cube = GameObject.CreatePrimitive(PrimitiveType.Cube);
            cube.transform.position = position;
            cube.transform.localScale = scale;
            cube.GetComponent<Renderer>().sharedMaterial = GraphicsSettings.currentRenderPipeline.defaultMaterial;
        }

        static Light MakeLight(LightType type, Vector3 position, Quaternion rotation)
        {
            var light = new GameObject(type.ToString()).AddComponent<Light>();
            light.type = type;
            light.transform.SetPositionAndRotation(position, rotation);
            return light;
        }

        static GameObject Rows(bool forwardOnly)
        {
            var parent = new GameObject(forwardOnly ? "ForwardOnly" : "Lit");
            for (var row = 0; row < rows; row++)
            {
                var quad = GameObject.CreatePrimitive(PrimitiveType.Quad);
                quad.transform.SetParent(parent.transform);
                quad.transform.position = new Vector3(0, 0, 3);
                var renderer = quad.GetComponent<Renderer>();
                renderer.sharedMaterial = new Material(ShaderUtil.CreateShaderAsset(RowShader(row, forwardOnly), true));
                renderer.shadowCastingMode = ShadowCastingMode.Off;
            }
            return parent;
        }
    }

    /** A shader that draws whether the keywords of a row are on, in each of its passes. It includes nothing of URP, whose files define some of the keywords. */
    static string RowShader(int row, bool forwardOnly)
    {
        var mine = keywords.Skip(row * KeywordsPerRow).Take(KeywordsPerRow).ToArray();
        var head = new StringBuilder();
        foreach (var keyword in mine) head.Append($"#pragma multi_compile_fragment _ {keyword}\n");
        head.Append($"float square(int2 p) {{\nclip(p.y / {Square} == {row} ? 1 : -1);\nuint state = {(row << KeywordsPerRow) | (1 << Always)}u;\n");
        for (var i = 0; i < mine.Length; i++) head.Append($"#if defined({mine[i]})\nstate |= {1 << i}u;\n#endif\n");
        head.Append($"return (state >> (p.x / {Square})) & 1u;\n}}\n");
        string Pass(string mode, string body) =>
            $"Pass {{ Name \"{mode}\" Tags {{ \"LightMode\"=\"{mode}\" }} Cull Off ZWrite On ZTest Always\nHLSLPROGRAM\n#pragma target 4.5\n#pragma vertex vert\n#pragma fragment frag\n{head}{body}ENDHLSL }}\n";
        // The forward pass also shows the row of the depth-normals pass, which it reads from its texture.
        var passes = Pass(forwardOnly ? "UniversalForwardOnly" : "UniversalForward",
            "Texture2D _CameraNormalsTexture;\nfloat4 frag(float4 p : SV_POSITION) : SV_Target { return float4(4 * square(int2(p.xy)), 4 * _CameraNormalsTexture.Load(int3(p.xy, 0)).x, 0, 1); }\n");
        if (!forwardOnly)
        {
            // The fourth target is the light the GBuffer pass adds itself.
            passes += Pass("UniversalGBuffer",
                "struct Targets { float4 a : SV_Target0; float4 b : SV_Target1; float4 c : SV_Target2; float4 light : SV_Target3; };\n"
                + "Targets frag(float4 p : SV_POSITION) { Targets o; o.a = 0; o.b = 0; o.c = float4(0, 0, 1, 0); o.light = float4(4 * square(int2(p.xy)), 0, 0, 1); return o; }\n");
        }
        passes += Pass(forwardOnly ? "DepthNormalsOnly" : "DepthNormals", "float4 frag(float4 p : SV_POSITION) : SV_Target { return float4(square(int2(p.xy)), 0, 0, 0); }\n");
        return $"Shader \"Hidden/RenderingKeywords{row}{(forwardOnly ? "ForwardOnly" : "")}\" {{ SubShader {{ Tags {{ \"RenderPipeline\"=\"UniversalPipeline\" \"UniversalMaterialType\"=\"Unlit\" }}\n"
            + "HLSLINCLUDE\nfloat4 vert(float4 p : POSITION) : SV_POSITION { return float4(p.xy * 2, 0.9, 1); }\nENDHLSL\n" + passes + "} }";
    }

    /** The keywords that are on in each pass that runs, by the names the rules have for the passes. */
    static Dictionary<string, List<string>> Measure(Case c, Stage stage, UniversalRenderPipelineAsset pipeline, UniversalRendererData renderer)
    {
        try
        {
            var asset = Pipeline(c, pipeline, Renderer(c, renderer));
            QualitySettings.renderPipeline = asset;
            QualitySettings.billboardsFaceCameraPosition = c.On("settings.billboardsFaceCameraPosition");
            QualitySettings.shadowmaskMode = c["settings.shadowmaskMode"] == "shadowmask" ? ShadowmaskMode.Shadowmask : ShadowmaskMode.DistanceShadowmask;
            SetGraphics(c);
            SetScene(c, stage);
            var found = new Dictionary<string, List<string>>();
            var forward = Render(c, stage, c.Deferred);
            found["forward"] = Keywords(forward, 0) ?? throw new Exception("the forward pass drew nothing");
            if (Keywords(forward, 1) is { } depthNormals) found["depth-normals"] = depthNormals;
            if (c.Deferred) found["gbuffer"] = Keywords(Render(c, stage, false), 0) ?? throw new Exception("the GBuffer pass drew nothing");
            return found;
        }
        finally
        {
            QualitySettings.renderPipeline = null;
            foreach (var o in made) if (o) Object.DestroyImmediate(o);
            made.Clear();
        }
    }

    static T Make<T>(T o) where T : Object
    {
        made.Add(o);
        return o;
    }

    static UniversalRendererData Renderer(Case c, UniversalRendererData original)
    {
        var data = Make(Object.Instantiate(original));
        data.rendererFeatures.Clear();
        Read<IList>(data, "m_RendererFeatureMap").Clear();
        data.renderingMode = new[] { RenderingMode.Forward, RenderingMode.ForwardPlus, RenderingMode.Deferred, RenderingMode.DeferredPlus }[
            c.Index("settings.renderingPath", "forward", "forward-plus", "deferred", "deferred-plus")];
        data.accurateGbufferNormals = c.On("settings.accurateGbufferNormals");
        ScriptableRendererFeature Feature(string type)
        {
            var feature = (ScriptableRendererFeature)Make(ScriptableObject.CreateInstance(
                typeof(UniversalRenderPipelineAsset).Assembly.GetType($"UnityEngine.Rendering.Universal.{type}", true)));
            feature.name = type;
            data.rendererFeatures.Add(feature);
            return feature;
        }
        if (c.On("settings.ssao")) Feature("ScreenSpaceAmbientOcclusion");
        if (c.On("settings.screenSpaceShadows")) Feature("ScreenSpaceShadows");
        if (c.On("settings.screenSpaceReflection"))
        {
            ((ScreenSpaceReflectionRendererFeature)Feature("ScreenSpaceReflectionRendererFeature")).afterOpaque = c.On("settings.screenSpaceReflectionAfterOpaque");
        }
        if (c.On("settings.volumetricFog")) Feature("VolumetricFogRendererFeature");
        if (c["settings.decal"] != "none")
        {
            var settings = Read<object>(Feature("DecalRendererFeature"), "m_Settings");
            Write(settings, "technique", c.Index("settings.decal", "automatic", "dbuffer", "screen-space"));
            Write(settings, "decalLayers", c.On("settings.decalLayers"));
            foreach (var part in new[] { "dBufferSettings", "screenSpaceSettings" })
            {
                if (Read<object>(settings, part) == null) Write(settings, part, Activator.CreateInstance(Field(settings, part).FieldType));
            }
            Write(Read<object>(settings, "dBufferSettings"), "surfaceData", c.Index("settings.decalSurfaceData", "albedo", "albedo-normal", "albedo-normal-maos"));
        }
        return data;
    }

    static UniversalRenderPipelineAsset Pipeline(Case c, UniversalRenderPipelineAsset original, ScriptableRendererData renderer)
    {
        var asset = Make(Object.Instantiate(original));
        Write(asset, "m_RendererDataList", new[] { renderer });
        Write(asset, "m_DefaultRendererIndex", 0);
        Write(asset, "m_MSAA", c.On("settings.msaa") ? 4 : 1);
        Write(asset, "m_MainLightRenderingMode", c.On("settings.mainLightPerPixel") ? 1 : 0);
        Write(asset, "m_MainLightShadowsSupported", c.On("settings.mainLightShadows"));
        Write(asset, "m_AdditionalLightsRenderingMode", c.Index("settings.additionalLights", "disabled", "per-pixel", "per-vertex"));
        Write(asset, "m_AdditionalLightShadowsSupported", c.On("settings.additionalLightShadows"));
        Write(asset, "m_ShadowCascadeCount", c.Int("settings.cascadeCount"));
        Write(asset, "m_SoftShadowsSupported", c.On("settings.softShadows"));
        Write(asset, "m_SupportsLightLayers", c.On("settings.renderingLayers"));
        Write(asset, "m_SupportsLightCookies", c.On("settings.lightCookies"));
        Write(asset, "m_MixedLightingSupported", c.On("settings.mixedLighting"));
        Write(asset, "m_ReflectionProbeBlending", c.On("settings.reflectionProbeBlending"));
        Write(asset, "m_ReflectionProbeBoxProjection", c.On("settings.reflectionProbeBoxProjection"));
        Write(asset, "m_ReflectionProbeAtlas", c.On("settings.reflectionProbeAtlas"));
        Write(asset, "m_LightProbeSystem", c.On("settings.adaptiveProbeVolumes") ? 1 : 0);
        Write(asset, "m_ProbeVolumeSHBands", c.Int("settings.probeVolumeShBands"));
        Write(asset, "m_ShEvalMode", c.Index("settings.shEvaluation", "auto", "per-vertex", "mixed", "per-pixel"));
        return asset;
    }

    static void SetGraphics(Case c)
    {
        Write(GraphicsSettings.GetRenderPipelineSettings<URPExposureSettings>(), "m_UseExposure", c.On("settings.exposure"));
        Write(GraphicsSettings.GetRenderPipelineSettings<URPLightFalloffSettings>(), "m_LightFalloffMode", c.Index("settings.lightFalloff", "inverse-squared", "quadratic"));
        Write(GraphicsSettings.GetRenderPipelineSettings<URPReflectionProbeSettings>(), "useReflectionProbeRotation", c.On("settings.reflectionProbeRotation"));
        Write(GraphicsSettings.GetRenderPipelineSettings<LightmapSamplingSettings>(), "m_UseBicubicLightmapSampling", c.On("settings.lightmapBicubicSampling"));
    }

    static void SetScene(Case c, Stage stage)
    {
        var shadows = c.On("scene.mainLightSoftShadows") ? LightShadows.Soft : LightShadows.Hard;
        stage.Sun.shadows = c.On("scene.mainLightCastsShadows") ? shadows : LightShadows.None;
        stage.Spot.shadows = c.On("scene.additionalLightsCastShadows") ? shadows : LightShadows.None;
        stage.Spot.enabled = c.On("scene.additionalLightsVisible");
        var baking = new LightBakingOutput();
        if (c["scene.mixedLighting"] != "none")
        {
            baking.isBaked = true;
            baking.lightmapBakeType = LightmapBakeType.Mixed;
            baking.mixedLightingMode = new[] { MixedLightingMode.IndirectOnly, MixedLightingMode.Subtractive, MixedLightingMode.Shadowmask }[
                c.Index("scene.mixedLighting", "baked-indirect", "subtractive", "shadowmask")];
        }
        foreach (var light in new[] { stage.Sun, stage.Spot })
        {
            light.cookie = c.On("scene.cookieLights") ? stage.Cookie : null;
            light.bakingOutput = baking;
        }
        RenderSettings.fog = c["scene.fog"] != "none";
        if (RenderSettings.fog) RenderSettings.fogMode = new[] { FogMode.Linear, FogMode.Exponential, FogMode.ExponentialSquared }[c.Index("scene.fog", "linear", "exp", "exp2")];
        // Without density, since fog covers the squares.
        stage.Fog.analyticFogEnabled.value = c["scene.fogVolume"] == "analytic";
        stage.Fog.volumetricFogEnabled.value = c["scene.fogVolume"] == "volumetric";
        stage.Fog.analyticFogDensity.value = stage.Fog.volumetricFogDensity.value = 0;
        // Weak, since occlusion after opaque objects darkens the squares.
        stage.Occlusion.intensity = c["scene.ssao"] == "none" ? 0 : 0.02f;
        stage.Occlusion.afterOpaque = c["scene.ssao"] == "after-opaque";
        stage.Occlusion.mode = c.On("occlusion.gtao") ? ScreenSpaceAmbientOcclusionMode.GTAO : ScreenSpaceAmbientOcclusionMode.SSAO;
        Write(stage.Reflection.mode, "m_Value", c.Index("scene.screenSpaceReflection", "none", "opaque", "opaque-and-transparent"));
    }

    static Color[] Render(Case c, Stage stage, bool forwardOnly)
    {
        stage.Lit.SetActive(!forwardOnly);
        stage.ForwardOnly.SetActive(forwardOnly);
        // URP leaves some keywords as another renderer set them. Unity itself sets those of the scene's fog, and only when the fog changes.
        foreach (var keyword in keywords.Where(name => !name.StartsWith("FOG_"))) Shader.DisableKeyword(keyword);
        var target = Make(new RenderTexture(Width, rows * Square, 24, RenderTextureFormat.ARGBFloat) { antiAliasing = c.On("settings.msaa") ? 4 : 1 });
        // Twice, since the first frame of a renderer has no textures of the frame before.
        for (var i = 0; i < 2; i++) RenderPipeline.SubmitRenderRequest(stage.Camera, new RenderPipeline.StandardRequest { destination = target });
        var flat = RenderTexture.GetTemporary(target.width, target.height, 0, RenderTextureFormat.ARGBFloat);
        Graphics.Blit(target, flat);
        RenderTexture.active = flat;
        var read = Make(new Texture2D(target.width, target.height, TextureFormat.RGBAFloat, false));
        read.ReadPixels(new Rect(0, 0, target.width, target.height), 0, 0);
        RenderTexture.active = null;
        RenderTexture.ReleaseTemporary(flat);
        return read.GetPixels();
    }

    /** The keywords a color channel shows; null when the pass of the channel did not run. */
    static List<string> Keywords(Color[] pixels, int channel)
    {
        var on = new List<string>();
        for (var y = 0; y < rows; y++)
        {
            float At(int column) => pixels[(y * Square + Square / 2) * Width + column * Square + Square / 2][channel];
            var full = At(Always);
            if (full <= 1e-4f) return null;
            bool Bit(int column) => At(column) > full / 2;
            // Which row it is, since a texture can be upside down.
            var row = (Bit(8) ? 1 : 0) | (Bit(9) ? 2 : 0) | (Bit(10) ? 4 : 0);
            for (var i = 0; i < KeywordsPerRow; i++) if (Bit(i)) on.Add(keywords[row * KeywordsPerRow + i]);
        }
        return on;
    }

    static FieldInfo Field(object o, string name)
    {
        for (var type = o.GetType(); type != null; type = type.BaseType)
        {
            var field = type.GetField(name, BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.DeclaredOnly);
            if (field != null) return field;
        }
        throw new Exception($"{o.GetType().Name} has no field {name}");
    }

    static T Read<T>(object o, string name) => (T)Field(o, name).GetValue(o);

    static void Write(object o, string name, object value)
    {
        var field = Field(o, name);
        field.SetValue(o, field.FieldType.IsEnum ? Enum.ToObject(field.FieldType, Convert.ToInt32(value)) : value);
    }
}
