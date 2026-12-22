// Which local keywords Unity enables for materials and material variants, as
// a new editor process loads them from their files.
//
// tools/oracle/material-keywords-oracle.mjs runs this twice on a temporary
// project:
//   Create: makes the materials of every case and saves them.
//   Read:   in a new process, loads them and writes, for each material, the
//           keywords the API reports and the branches its pass really takes,
//           read from the pixels it draws.
// Needs a graphics device: run without -nographics.

using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

public static class MaterialKeywordsOracle
{
    const string Root = "Assets/Cases";
    const string A = "ORACLE_A";
    const string B = "ORACLE_B";
    const string C = "ORACLE_C";

    static string folder;
    static readonly List<string> log = new List<string>();

    public static void Create()
    {
        Case("plain-none", () => New("material"));
        Case("plain-a", () => New("material", null, A));
        Case("plain-b", () => New("material", null, B));
        Case("plain-ab", () => New("material", null, A, B));

        Case("child", () => New("child", New("parent", null, A)));
        Case("child-parent-changed", () =>
        {
            var parent = New("parent", null, A);
            New("child", parent);
            Set(parent, A, false);
            Set(parent, B, true);
        });
        Case("child-enables", () => New("child", New("parent", null, A), B));
        Case("child-enables-parent-changed", () =>
        {
            var parent = New("parent", null, A);
            New("child", parent, B);
            Set(parent, A, false);
        });
        Case("child-disables", () => Set(New("child", New("parent", null, A)), A, false));
        Case("child-disables-parent-toggled", () =>
        {
            var parent = New("parent", null, A);
            Set(New("child", parent), A, false);
            Set(parent, A, false);
            Set(parent, A, true);
        });
        Case("child-disables-parent-enables-other", () =>
        {
            var parent = New("parent", null, A);
            Set(New("child", parent), A, false);
            Set(parent, B, true);
        });
        Case("child-overrides-property", () =>
        {
            var parent = New("parent", null, A);
            Number(New("child", parent), 2);
            Set(parent, A, false);
            Set(parent, B, true);
        });
        Case("child-reverts-property", () =>
        {
            var parent = New("parent", null, A);
            var child = New("child", parent, B);
            Number(child, 2);
            child.RevertPropertyOverride(Shader.PropertyToID("_Number"));
            Save(child, "revert _Number");
        });
        Case("child-reverts-all", () =>
        {
            var parent = New("parent", null, A);
            var child = New("child", parent, B);
            Number(child, 2);
            child.RevertAllPropertyOverrides();
            Save(child, "revert all");
            Set(parent, A, false);
        });

        Case("grandchild", () => Family());
        Case("grandchild-disables", () => Set(Family()[2], A, false));
        Case("grandchild-disables-parent-changed", () =>
        {
            var family = Family();
            Set(family[2], A, false);
            Set(family[0], A, false);
            Set(family[0], A, true);
        });
        Case("grandchild-disables-child-changed", () =>
        {
            var family = Family();
            Set(family[2], A, false);
            Set(family[1], B, false);
        });

        // A copy of the parent, as the editor's Create > Material Variant makes.
        Case("copied-child", () => Copy("child", New("parent", null, A)));
        Case("copied-child-parent-changed", () =>
        {
            var parent = New("parent", null, A);
            Copy("child", parent);
            Set(parent, A, false);
            Set(parent, B, true);
        });

        // The driver script puts the donor in the parent's place before the
        // materials are read, as a version control update does.
        Case("replaced-parent", () =>
        {
            New("child", New("parent", null, A));
            Donor(B);
        });
        Case("replaced-parent-child-enables", () =>
        {
            New("child", New("parent", null, A), B);
            Donor();
        });
        Case("replaced-parent-child-disables", () =>
        {
            Set(New("child", New("parent", null, A)), A, false);
            Donor(A, B);
        });
        Case("replaced-parent-copied-child", () =>
        {
            Copy("child", New("parent", null, A));
            Donor(B);
        });

        // The shader of this case gains or loses a declaration before the
        // materials are read.
        Case("late-declaration", () => New("material", null, A, C), "Late");
        Case("lost-declaration", () => New("material", null, A, B), "Lost");

        AssetDatabase.SaveAssets();
        Write("created", log);
    }

    public static void Read()
    {
        ShaderUtil.allowAsyncCompilation = false;
        var rows = new List<string>();
        // Variants before their parents, so that no parent is in memory first.
        var paths = AssetDatabase.FindAssets("t:Material", new[] { Root }).Select(AssetDatabase.GUIDToAssetPath)
            .OrderBy(path => path, System.StringComparer.Ordinal).ToList();
        foreach (var path in paths)
        {
            var material = AssetDatabase.LoadAssetAtPath<Material>(path);
            AssetDatabase.TryGetGUIDAndLocalFileIdentifier(material, out var guid, out long fileId);
            AssetDatabase.TryGetGUIDAndLocalFileIdentifier(material.shader, out var shaderGuid, out long _);
            var parent = material.parent ? AssetDatabase.GetAssetPath(material.parent) : null;
            rows.Add("{" + string.Join(", ", new[]
            {
                Pair("path", Text(path)),
                Pair("guid", Text(guid)),
                Pair("fileId", Text(fileId.ToString())),
                Pair("shaderGuid", Text(shaderGuid)),
                Pair("parent", parent == null ? "null" : Text(parent)),
                Pair("enabledKeywords", Names(material.enabledKeywords.Select(keyword => keyword.name))),
                Pair("isKeywordEnabled", Names(new[] { A, B, C }.Where(material.IsKeywordEnabled))),
                Pair("drawn", Names(Drawn(material))),
            }) + "}");
        }
        Write("read", rows);
        File.WriteAllText("OracleOutput/editor.json", "{" + string.Join(", ", new[]
        {
            Pair("unityVersion", Text(Application.unityVersion)),
            Pair("graphicsApi", Text(SystemInfo.graphicsDeviceType.ToString())),
            Pair("serialization", Text(EditorSettings.serializationMode.ToString())),
        }) + "}\n");
    }

    static Material[] Family()
    {
        var parent = New("parent", null, A);
        var child = New("child", parent, B);
        return new[] { parent, child, New("grandchild", child) };
    }

    static void Case(string name, System.Action make, string shader = "Pair")
    {
        folder = $"{Root}/{name}";
        Directory.CreateDirectory(folder);
        AssetDatabase.Refresh();
        shaderName = $"Hidden/MaterialKeywordsOracle/{shader}";
        make();
    }

    static string shaderName;

    static Material New(string name, Material parent = null, params string[] keywords)
    {
        var material = new Material(Shader.Find(shaderName));
        AssetDatabase.CreateAsset(material, $"{folder}/{name}.mat");
        if (parent) material.parent = parent;
        foreach (var keyword in keywords) material.EnableKeyword(keyword);
        Save(material, "create " + string.Join(" ", keywords));
        return material;
    }

    static void Copy(string name, Material parent)
    {
        var material = new Material(parent) { parent = parent };
        AssetDatabase.CreateAsset(material, $"{folder}/{name}.mat");
        Save(material, "copy parent");
    }

    static void Donor(params string[] keywords)
    {
        var outer = folder;
        folder += "/donor";
        Directory.CreateDirectory(folder);
        AssetDatabase.Refresh();
        New("parent", null, keywords);
        folder = outer;
    }

    static void Set(Material material, string keyword, bool on)
    {
        material.SetKeyword(new LocalKeyword(material.shader, keyword), on);
        Save(material, (on ? "enable " : "disable ") + keyword);
    }

    static void Number(Material material, float value)
    {
        material.SetFloat("_Number", value);
        Save(material, "set _Number");
    }

    // Every material of the case as it stands after the step, in memory and
    // on disk: a variant whose file changes with its parent shows here.
    static void Save(Material material, string step)
    {
        EditorUtility.SetDirty(material);
        AssetDatabase.SaveAssets();
        var states = Directory.GetFiles(folder, "*.mat").OrderBy(path => path, System.StringComparer.Ordinal).Select(file =>
        {
            var path = file.Replace('\\', '/');
            var loaded = AssetDatabase.LoadAssetAtPath<Material>(path);
            return "{" + string.Join(", ", new[]
            {
                Pair("material", Text(Path.GetFileNameWithoutExtension(path))),
                Pair("enabledKeywords", Names(loaded.enabledKeywords.Select(keyword => keyword.name))),
                Pair("fileKeywords", Names(FileKeywords(path))),
            }) + "}";
        });
        log.Add("{" + string.Join(", ", new[]
        {
            Pair("folder", Text(folder)),
            Pair("step", Text($"{material.name}: {step.Trim()}")),
            Pair("materials", "[" + string.Join(", ", states) + "]"),
        }) + "}");
    }

    static IEnumerable<string> FileKeywords(string path) => File.ReadAllLines(path)
        .SkipWhile(line => !line.StartsWith("  m_ValidKeywords:")).Skip(1)
        .TakeWhile(line => line.StartsWith("  - ")).Select(line => line.Substring(4));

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
