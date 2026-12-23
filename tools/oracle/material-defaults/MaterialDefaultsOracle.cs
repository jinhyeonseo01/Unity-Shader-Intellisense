// Which keywords Unity gives a new material, which keyword of a group a pass
// uses when several are on, and which keywords the inspectors of URP's
// shaders set for the usual surface settings.
//
// tools/oracle/material-defaults-oracle.mjs runs this on a temporary project
// with URP. Needs a graphics device: run without -nographics.

using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.PackageManager;
using UnityEngine;
using UnityEngine.Rendering;

/// An inspector that sets no keywords.
public class OracleEmptyShaderGUI : ShaderGUI { }

public static class MaterialDefaultsOracle
{
    const string A = "ORACLE_A";
    const string B = "ORACLE_B";
    const string C = "ORACLE_C";
    static readonly string[] SurfaceShaders = { "Lit", "Complex Lit", "Simple Lit", "Baked Lit", "Unlit" };

    public static void Run()
    {
        ShaderUtil.allowAsyncCompilation = false;
        Write("created", Shaders("Drawers").SelectMany(shader => Created(shader)));
        Write("groups", Shaders("Groups").SelectMany(shader => Groups(shader)));
        Write("surface-created", SurfaceShaders.SelectMany(name => Created(Shader.Find($"Universal Render Pipeline/{name}"))));
        Write("presets", SurfaceShaders.SelectMany(Presets));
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

    // The ways a user or a script gives a material its shader.
    static IEnumerable<string> Created(Shader shader)
    {
        yield return Way(shader, "new Material", new Material(shader));

        AssetDatabase.CreateAsset(new Material(shader), "Assets/Created.mat");
        AssetDatabase.SaveAssets();
        Resources.UnloadAsset(AssetDatabase.LoadAssetAtPath<Material>("Assets/Created.mat"));
        yield return Way(shader, "saved asset", AssetDatabase.LoadAssetAtPath<Material>("Assets/Created.mat"));
        AssetDatabase.DeleteAsset("Assets/Created.mat");

        yield return Way(shader, "shader property", new Material(Shader.Find("Hidden/MaterialDefaultsOracle/Plain")) { shader = shader });

        var swapped = new Material(Shader.Find("Hidden/MaterialDefaultsOracle/Plain"));
        var editor = (MaterialEditor)Editor.CreateEditor(swapped);
        editor.SetShader(shader);
        yield return Way(shader, "inspector shader menu", swapped);
        Object.DestroyImmediate(editor);

        var drawn = new Material(shader);
        MaterialEditor.ApplyMaterialPropertyDrawers(drawn);
        yield return Way(shader, "ApplyMaterialPropertyDrawers", drawn);
    }

    static string Way(Shader shader, string way, Material material) => "{" + string.Join(", ", new[]
    {
        Pair("shader", Text(shader.name)), Pair("way", Text(way)), Pair("keywords", Names(material.shaderKeywords)),
    }) + "}";

    // Local keywords on in the material, and global ones where the group is global.
    static IEnumerable<string> Groups(Shader shader)
    {
        var names = new[] { A, B, C };
        foreach (var material in new[] { new string[0], new[] { A }, new[] { B }, new[] { C }, new[] { A, B }, new[] { B, A }, new[] { A, C }, new[] { B, C }, new[] { C, B }, names })
            yield return Group(shader, new string[0], material);
        if (!shader.name.EndsWith("Global")) yield break;
        foreach (var global in names)
            foreach (var material in names.Where(name => name != global))
                yield return Group(shader, new[] { global }, new[] { material });
    }

    static string Group(Shader shader, string[] global, string[] keywords)
    {
        var material = new Material(shader);
        foreach (var keyword in global) Shader.EnableKeyword(keyword);
        foreach (var keyword in keywords) material.EnableKeyword(keyword);
        var drawn = Drawn(material).ToList();
        foreach (var keyword in global) Shader.DisableKeyword(keyword);
        return "{" + string.Join(", ", new[]
        {
            Pair("shader", Text(shader.name)), Pair("global", Names(global)),
            Pair("material", "[" + string.Join(", ", keywords.Select(Text)) + "]"), Pair("drawn", Names(drawn)),
        }) + "}";
    }

    // The value each setting of the inspector writes, then the inspector's own keyword pass.
    static IEnumerable<string> Presets(string name)
    {
        var shader = Shader.Find($"Universal Render Pipeline/{name}");
        var texture = Texture2D.grayTexture;
        var presets = new (string, string[], System.Action<Material>)[]
        {
            ("default", new string[0], material => { }),
            ("alphaClip", new[] { "_AlphaClip" }, material => material.SetFloat("_AlphaClip", 1)),
            ("transparentAlpha", new[] { "_Surface", "_Blend" }, material => Transparent(material, 0)),
            ("transparentPremultiply", new[] { "_Surface", "_Blend" }, material => Transparent(material, 1)),
            ("transparentAdditive", new[] { "_Surface", "_Blend" }, material => Transparent(material, 2)),
            ("transparentMultiply", new[] { "_Surface", "_Blend" }, material => Transparent(material, 3)),
            ("specularWorkflow", new[] { "_WorkflowMode" }, material => material.SetFloat("_WorkflowMode", 0)),
            ("normalMap", new[] { "_BumpMap" }, material => material.SetTexture("_BumpMap", texture)),
            ("detailMap", new[] { "_DetailAlbedoMap" }, material => material.SetTexture("_DetailAlbedoMap", texture)),
            ("emission", new[] { "_EmissionColor" }, material =>
            {
                material.SetColor("_EmissionColor", Color.white);
                material.globalIlluminationFlags = MaterialGlobalIlluminationFlags.RealtimeEmissive | MaterialGlobalIlluminationFlags.RealtimeDirectEmission;
            }),
        };
        foreach (var (preset, properties, set) in presets)
        {
            var material = new Material(shader);
            if (!properties.All(material.HasProperty)) continue;
            set(material);
            var editor = (MaterialEditor)Editor.CreateEditor(material);
            editor.customShaderGUI.ValidateMaterial(material);
            Object.DestroyImmediate(editor);
            yield return "{" + string.Join(", ", new[]
            {
                Pair("shader", Text(shader.name)), Pair("path", Text(AssetDatabase.GetAssetPath(shader))),
                Pair("preset", Text(preset)), Pair("keywords", Names(material.shaderKeywords)),
            }) + "}";
        }
    }

    static void Transparent(Material material, float blend)
    {
        material.SetFloat("_Surface", 1);
        material.SetFloat("_Blend", blend);
    }

    // The pass writes one channel for each keyword its program was compiled with.
    static IEnumerable<string> Drawn(Material material)
    {
        var target = RenderTexture.GetTemporary(1, 1, 0, RenderTextureFormat.ARGB32, RenderTextureReadWrite.Linear);
        Graphics.Blit(null, target, material, 0);
        var previous = RenderTexture.active;
        RenderTexture.active = target;
        var texture = new Texture2D(1, 1, TextureFormat.RGBA32, false, true);
        texture.ReadPixels(new Rect(0, 0, 1, 1), 0, 0);
        RenderTexture.active = previous;
        RenderTexture.ReleaseTemporary(target);
        var pixel = texture.GetPixel(0, 0);
        if (pixel.a < 0.4f || pixel.a > 0.6f) return new[] { $"error: not drawn by the test pass ({pixel})" };
        return new[] { (A, pixel.r), (B, pixel.g), (C, pixel.b) }.Where(channel => channel.Item2 > 0.5f).Select(channel => channel.Item1);
    }

    static void Write(string name, IEnumerable<string> rows)
    {
        Directory.CreateDirectory("OracleOutput");
        File.WriteAllText($"OracleOutput/{name}.json", "[\n" + string.Join(",\n", rows) + "\n]\n");
    }

    static string Pair(string key, string value) => $"\"{key}\": {value}";
    static string Names(IEnumerable<string> names) => "[" + string.Join(", ", names.OrderBy(name => name, System.StringComparer.Ordinal).Select(Text)) + "]";
    static string Text(string value) => "\"" + value.Replace("\\", "\\\\").Replace("\"", "\\\"") + "\"";
}
