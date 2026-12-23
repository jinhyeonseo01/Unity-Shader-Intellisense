// What HLSL reads from a material property through each declared type, and
// what the SRP Batcher answers for each way of declaring UnityPerMaterial.
//
// tools/oracle/shader-properties-oracle.mjs runs this on a temporary project
// with URP. Needs a graphics device: run without -nographics.

using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Reflection;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

public static class ShaderPropertiesOracle
{
    public static void Run()
    {
        ShaderUtil.allowAsyncCompilation = false;
        var renderer = ScriptableObject.CreateInstance<UniversalRendererData>();
        AssetDatabase.CreateAsset(renderer, "Assets/Renderer.asset");
        var pipeline = UniversalRenderPipelineAsset.Create(renderer);
        AssetDatabase.CreateAsset(pipeline, "Assets/Pipeline.asset");
        GraphicsSettings.defaultRenderPipeline = pipeline;
        QualitySettings.renderPipeline = null;
        GraphicsSettings.useScriptableRenderPipelineBatching = true;

        Write("values", Shaders("Values").Select(Value));
        Write("batcher", Shaders("Batcher").Select(Batcher));
        Write("rendered", Shaders("Rendered").Select(Rendered));
        var urp = UnityEditor.PackageManager.PackageInfo.FindForAssetPath("Packages/com.unity.render-pipelines.universal/package.json");
        File.WriteAllText("OracleOutput/editor.json", "{" + string.Join(", ", new[]
        {
            Pair("unityVersion", Text(Application.unityVersion)),
            Pair("graphicsApi", Text(SystemInfo.graphicsDeviceType.ToString())),
            Pair("urpVersion", Text(urp.version)),
        }) + "}\n");
    }

    static IEnumerable<Shader> Shaders(string folder) => AssetDatabase.FindAssets("t:Shader", new[] { $"Assets/{folder}" })
        .Select(AssetDatabase.GUIDToAssetPath).OrderBy(path => path, System.StringComparer.Ordinal).Select(AssetDatabase.LoadAssetAtPath<Shader>);

    // The color the first pass draws, with a texture of the property's own kind where it is one.
    static string Value(Shader shader)
    {
        var material = new Material(shader);
        for (var i = 0; i < shader.GetPropertyCount(); i++)
            if (shader.GetPropertyType(i) == ShaderPropertyType.Texture)
                material.SetTexture(shader.GetPropertyName(i), Filled(shader.GetPropertyTextureDimension(i)));
        var pixel = Drawn(material, 0);
        return "{" + string.Join(", ", new[]
        {
            Pair("shader", Text(shader.name)),
            Pair("drawn", "[" + string.Join(", ", new[] { pixel.r, pixel.g, pixel.b, pixel.a }.Select(Number)) + "]"),
            Pair("messages", Messages(shader)),
        }) + "}";
    }

    static string Batcher(Shader shader)
    {
        var material = new Material(shader);
        DrawPasses(material);
        foreach (var keyword in shader.keywordSpace.keywords.Where(keyword => keyword.type == ShaderKeywordType.UserDefined))
        {
            material.EnableKeyword(keyword);
            DrawPasses(material);
            material.DisableKeyword(keyword);
        }
        const BindingFlags any = BindingFlags.Static | BindingFlags.NonPublic | BindingFlags.Public;
        var code = (int)typeof(ShaderUtil).GetMethod("GetSRPBatcherCompatibilityCode", any).Invoke(null, new object[] { shader, 0 });
        var reason = code == 0 ? "" : (string)typeof(ShaderUtil).GetMethod("GetSRPBatcherCompatibilityIssueReason", any).Invoke(null, new object[] { shader, 0, code });
        return "{" + string.Join(", ", new[]
        {
            Pair("shader", Text(shader.name)), Pair("code", code.ToString()), Pair("reason", Text(reason)), Pair("messages", Messages(shader)),
        }) + "}";
    }

    static void DrawPasses(Material material)
    {
        for (var pass = 0; pass < material.passCount; pass++)
        {
            ShaderUtil.CompilePass(material, pass, true);
            Drawn(material, pass);
        }
    }

    static string Rendered(Shader shader)
    {
        var quad = GameObject.CreatePrimitive(PrimitiveType.Quad);
        quad.GetComponent<MeshRenderer>().sharedMaterial = new Material(shader);
        quad.transform.localScale = Vector3.one * 100;
        var camera = new GameObject().AddComponent<Camera>();
        camera.transform.position = Vector3.back * 5;
        camera.clearFlags = CameraClearFlags.SolidColor;
        camera.backgroundColor = Color.clear;
        camera.allowHDR = false;
        var target = new RenderTexture(4, 4, 24, RenderTextureFormat.ARGBFloat, RenderTextureReadWrite.Linear);
        camera.targetTexture = target;
        for (var frame = 0; frame < 3; frame++) camera.Render();
        RenderTexture.active = target;
        var texture = new Texture2D(1, 1, TextureFormat.RGBAFloat, false, true);
        texture.ReadPixels(new Rect(2, 2, 1, 1), 0, 0);
        RenderTexture.active = null;
        var pixel = texture.GetPixel(0, 0);
        Object.DestroyImmediate(quad);
        Object.DestroyImmediate(camera.gameObject);
        return "{" + string.Join(", ", new[]
        {
            Pair("shader", Text(shader.name)), Pair("drawn", "[" + string.Join(", ", new[] { pixel.r, pixel.g }.Select(Number)) + "]"),
            Pair("messages", Messages(shader)),
        }) + "}";
    }

    static string Messages(Shader shader) => "[" + string.Join(", ", ShaderUtil.GetShaderMessages(shader)
        .Select(message => $"{message.severity} line {message.line}: {message.message}").Distinct().Select(Text)) + "]";

    // Every texel is (0.25, 0.5, 0.75, 1).
    static Texture Filled(TextureDimension dimension)
    {
        var color = new Color(0.25f, 0.5f, 0.75f, 1);
        switch (dimension)
        {
            case TextureDimension.Tex2D: { var t = new Texture2D(1, 1, TextureFormat.RGBAFloat, false, true); t.SetPixels(new[] { color }); t.Apply(); return t; }
            case TextureDimension.Tex2DArray: { var t = new Texture2DArray(1, 1, 1, TextureFormat.RGBAFloat, false, true); t.SetPixels(new[] { color }, 0); t.Apply(); return t; }
            case TextureDimension.Tex3D: { var t = new Texture3D(1, 1, 1, TextureFormat.RGBAFloat, false); t.SetPixels(new[] { color }); t.Apply(); return t; }
            case TextureDimension.Cube: { var t = new Cubemap(1, TextureFormat.RGBAFloat, false); for (var f = 0; f < 6; f++) t.SetPixels(new[] { color }, (CubemapFace)f); t.Apply(); return t; }
            default: { var t = new CubemapArray(1, 1, TextureFormat.RGBAFloat, false, true); for (var f = 0; f < 6; f++) t.SetPixels(new[] { color }, (CubemapFace)f, 0); t.Apply(); return t; }
        }
    }

    static Color Drawn(Material material, int pass)
    {
        var target = RenderTexture.GetTemporary(1, 1, 0, RenderTextureFormat.ARGBFloat, RenderTextureReadWrite.Linear);
        Graphics.Blit(null, target, material, pass);
        var previous = RenderTexture.active;
        RenderTexture.active = target;
        var texture = new Texture2D(1, 1, TextureFormat.RGBAFloat, false, true);
        texture.ReadPixels(new Rect(0, 0, 1, 1), 0, 0);
        RenderTexture.active = previous;
        RenderTexture.ReleaseTemporary(target);
        return texture.GetPixel(0, 0);
    }

    static void Write(string name, IEnumerable<string> rows)
    {
        Directory.CreateDirectory("OracleOutput");
        File.WriteAllText($"OracleOutput/{name}.json", "[\n" + string.Join(",\n", rows) + "\n]\n");
    }

    static string Number(float value) => float.IsNaN(value) || float.IsInfinity(value) ? "null" : System.Math.Round(value, 4).ToString(CultureInfo.InvariantCulture);
    static string Pair(string key, string value) => $"\"{key}\": {value}";
    static string Text(string value) => "\"" + value.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\n", "\\n").Replace("\r", "") + "\"";
}
