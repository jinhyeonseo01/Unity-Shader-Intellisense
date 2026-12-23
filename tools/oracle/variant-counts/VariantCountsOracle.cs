// The variants Unity makes for each stage of the case shaders when it builds
// them with their materials, before any script removes some.
// tools/oracle/variant-counts-oracle.mjs writes the cases and runs this.

using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Rendering;
using UnityEngine;
using UnityEngine.Rendering;

public class VariantCountsOracle : IPreprocessShaders
{
    [Serializable] public class MaterialKeywords { public string[] keywords; }
    [Serializable] public class Case { public string name; public string[] pragmas; public MaterialKeywords[] materials; public Stage[] built; }
    [Serializable] public class Stage { public string stage; public string[] variants; }
    [Serializable] public class Cases { public string unity; public Case[] cases; }

    const string Prefix = "Hidden/VariantCountsOracle/";
    static readonly Dictionary<string, SortedDictionary<string, List<string>>> Built = new Dictionary<string, SortedDictionary<string, List<string>>>();

    public int callbackOrder => int.MinValue;

    public void OnProcessShader(Shader shader, ShaderSnippetData snippet, IList<ShaderCompilerData> data)
    {
        if (!shader.name.StartsWith(Prefix)) return;
        var name = shader.name.Substring(Prefix.Length);
        if (!Built.TryGetValue(name, out var stages)) Built[name] = stages = new SortedDictionary<string, List<string>>();
        var stage = snippet.shaderType.ToString().ToLowerInvariant();
        if (!stages.TryGetValue(stage, out var variants)) stages[stage] = variants = new List<string>();
        foreach (var item in data)
        {
            if (item.shaderCompilerPlatform != ShaderCompilerPlatform.D3D) continue;
            variants.Add(string.Join(" ", item.shaderKeywordSet.GetShaderKeywords().Select(keyword => keyword.name).OrderBy(keyword => keyword, StringComparer.Ordinal)));
        }
    }

    public static void Run()
    {
        var cases = JsonUtility.FromJson<Cases>(File.ReadAllText("cases.json"));
        cases.unity = Application.unityVersion;
        PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.StandaloneWindows64, false);
        PlayerSettings.SetGraphicsAPIs(BuildTarget.StandaloneWindows64, new[] { GraphicsDeviceType.Direct3D11 });
        var assets = new List<string>();
        foreach (var item in cases.cases)
        {
            var path = "Assets/" + item.name + ".shader";
            var shader = AssetDatabase.LoadAssetAtPath<Shader>(path);
            assets.Add(path);
            for (var i = 0; i < item.materials.Length; i++)
            {
                var material = new Material(shader) { shaderKeywords = item.materials[i].keywords };
                var file = "Assets/" + item.name + i + ".mat";
                AssetDatabase.CreateAsset(material, file);
                assets.Add(file);
            }
        }
        AssetDatabase.SaveAssets();
        Directory.CreateDirectory("Bundles");
        BuildPipeline.BuildAssetBundles("Bundles", new[] { new AssetBundleBuild { assetBundleName = "cases", assetNames = assets.ToArray() } },
            BuildAssetBundleOptions.ForceRebuildAssetBundle, BuildTarget.StandaloneWindows64);
        foreach (var item in cases.cases)
        {
            item.built = Built.TryGetValue(item.name, out var stages)
                ? stages.Select(stage => new Stage { stage = stage.Key, variants = stage.Value.OrderBy(keywords => keywords, StringComparer.Ordinal).ToArray() }).ToArray()
                : new Stage[0];
        }
        File.WriteAllText("counts.json", JsonUtility.ToJson(cases, true));
        EditorApplication.Exit(0);
    }
}
