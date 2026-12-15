// Exports Unity's own preprocessed shader source for the reference shaders.
// This is the ground truth ("oracle") for active/inactive lines per pass and variant.
//
// Run (batch mode):
//   Unity.exe -batchmode -nographics -projectPath tools/oracle/unity-project
//             -executeMethod OracleExport.Run -quit -logFile <log>
//
// Output: tools/oracle/unity-project/OracleOutput/raw/<shader>/<pass>/<stage>.<platform>.<profile>.hlsl
//         plus OracleOutput/raw/index.json describing every exported case.
// tools/oracle/build-preprocess-oracle.mjs turns the raw output into compact
// committed JSON under tools/checks/oracle/preprocess/.

using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using UnityEditor;
using UnityEditor.Rendering;
using UnityEngine;

public static class OracleExport
{
    static readonly string[] ShaderNames =
    {
        "Universal Render Pipeline/Lit",
        "Universal Render Pipeline/Simple Lit",
        "Universal Render Pipeline/Unlit",
        "Universal Render Pipeline/Complex Lit",
        "Universal Render Pipeline/Terrain/Lit",
    };

    // Profiles: the default variant (no keywords requested; VariantKeywords adds
    // the first keyword of each set without "_") plus single-keyword toggles.
    // A keyword a pass does not declare simply leaves the output unchanged.
    static readonly (string id, string[] keywords)[] Profiles =
    {
        ("default", new string[0]),
        ("normalmap", new[] { "_NORMALMAP" }),
        ("alphatest", new[] { "_ALPHATEST_ON" }),
        ("mainlightshadows", new[] { "_MAIN_LIGHT_SHADOWS" }),
        ("additionallights", new[] { "_ADDITIONAL_LIGHTS" }),
        ("lightmap", new[] { "LIGHTMAP_ON" }),
        ("clusterlightloop", new[] { "_CLUSTER_LIGHT_LOOP" }),
    };

    static readonly (string id, ShaderCompilerPlatform platform, BuildTarget target)[] Platforms =
    {
        ("d3d", ShaderCompilerPlatform.D3D, BuildTarget.StandaloneWindows64),
        ("gles3", ShaderCompilerPlatform.GLES3x, BuildTarget.Android),
    };

    static readonly (string id, ShaderType type)[] Stages =
    {
        ("vertex", ShaderType.Vertex),
        ("fragment", ShaderType.Fragment),
    };

    [Serializable]
    class CaseEntry
    {
        public string shader;
        public int subshader;
        public int pass;
        public string passName;
        public string stage;
        public string platform;
        public string profile;
        public string[] keywords;
        public bool success;
        public string messages;
        public string file;
        public int bytes;
    }

    [Serializable]
    class Index
    {
        public string unityVersion;
        public string exportedAt;
        public List<CaseEntry> cases = new List<CaseEntry>();
    }

    static string Slug(string value)
    {
        var sb = new StringBuilder();
        foreach (var ch in value)
            sb.Append(char.IsLetterOrDigit(ch) ? char.ToLowerInvariant(ch) : '-');
        return sb.ToString().Trim('-');
    }

    public static void Run()
    {
        var outRoot = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "OracleOutput", "raw"));
        if (Directory.Exists(outRoot)) Directory.Delete(outRoot, true);
        Directory.CreateDirectory(outRoot);

        var index = new Index
        {
            unityVersion = Application.unityVersion,
            exportedAt = DateTime.UtcNow.ToString("o"),
        };

        foreach (var shaderName in ShaderNames)
        {
            var shader = Shader.Find(shaderName);
            if (shader == null)
            {
                Debug.LogError($"[OracleExport] shader not found: {shaderName}");
                continue;
            }
            var data = ShaderUtil.GetShaderData(shader);
            for (int si = 0; si < data.SubshaderCount; si++)
            {
                var sub = data.GetSubshader(si);
                for (int pi = 0; pi < sub.PassCount; pi++)
                {
                    var pass = sub.GetPass(pi);
                    var passName = string.IsNullOrEmpty(pass.Name) ? $"pass{pi}" : pass.Name;
                    foreach (var platform in Platforms)
                    foreach (var stage in Stages)
                    foreach (var profile in Profiles)
                    {
                        var keywords = VariantKeywords.For(pass, profile.keywords);
                        var result = pass.PreprocessVariant(stage.type, keywords, platform.platform, platform.target, false);
                        var code = result.PreprocessedCode ?? "";
                        if (code.Length == 0 && result.Success) continue; // pass has no such program
                        var rel = Path.Combine(Slug(shaderName), $"s{si}-p{pi}-{Slug(passName)}", $"{stage.id}.{platform.id}.{profile.id}.hlsl");
                        var abs = Path.Combine(outRoot, rel);
                        Directory.CreateDirectory(Path.GetDirectoryName(abs));
                        File.WriteAllText(abs, code, new UTF8Encoding(false));
                        index.cases.Add(new CaseEntry
                        {
                            shader = shaderName,
                            subshader = si,
                            pass = pi,
                            passName = passName,
                            stage = stage.id,
                            platform = platform.id,
                            profile = profile.id,
                            keywords = keywords,
                            success = result.Success,
                            messages = string.Join("\n", (result.Messages ?? new ShaderMessage[0]).Select(m => $"{m.severity}: {m.message} ({m.file}:{m.line})")),
                            file = rel.Replace('\\', '/'),
                            bytes = code.Length,
                        });
                    }
                }
            }
        }

        File.WriteAllText(Path.Combine(outRoot, "index.json"), JsonUtility.ToJson(index, true), new UTF8Encoding(false));
        Debug.Log($"[OracleExport] exported {index.cases.Count} cases to {outRoot}");
    }
}
