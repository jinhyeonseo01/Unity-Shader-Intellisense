// Unity's preprocessed Lit passes for rendering environments
// (keyword presets x platforms x engine settings). The cases come from the
// viewer's own pipeline (tools/oracle/environment-cases.mjs: preset ->
// environment -> profile tokens -> keywords per pass), so this measures what
// the IDE shows for each environment.
//
// Run (batch mode, after `node --import ./tools/_lib/ts-register.mjs tools/oracle/environment-cases.mjs`):
//   Unity.exe -batchmode -nographics -projectPath tools/oracle/unity-project
//             -executeMethod EnvironmentOracle.Run -quit -logFile <log>
//
// Input : OracleOutput/environment-cases.json
// Output: OracleOutput/environment-raw/<case>/<pass>/<stage>.hlsl plus index.json
//         (same index format as OracleExport). build-preprocess-oracle.mjs
//         --raw environment-raw --out .../environment-oracle.json compacts it.

using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using UnityEditor;
using UnityEditor.Rendering;
using UnityEngine;

public static class EnvironmentOracle
{
    [Serializable]
    class PassCase
    {
        public string passName;
        public string[] keywords;
    }

    [Serializable]
    class EnvironmentCase
    {
        public string id;          // preset|platform|variation
        public string shader;
        public string platform;    // DefineProbe.Platforms id
        public string variation;   // DefineProbe.SettingVariations id, "" for the defaults
        public string[] profileTokens;
        public List<PassCase> passes = new List<PassCase>();
    }

    [Serializable]
    class CaseList
    {
        public List<EnvironmentCase> cases = new List<EnvironmentCase>();
    }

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
        public string[] profileTokens;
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

    static readonly (string id, ShaderType type)[] Stages =
    {
        ("vertex", ShaderType.Vertex),
        ("fragment", ShaderType.Fragment),
    };

    static string Slug(string value)
    {
        var sb = new StringBuilder();
        foreach (var ch in value)
            sb.Append(char.IsLetterOrDigit(ch) ? char.ToLowerInvariant(ch) : '-');
        return sb.ToString().Trim('-');
    }

    public static void Run()
    {
        var outputRoot = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "OracleOutput"));
        var input = JsonUtility.FromJson<CaseList>(File.ReadAllText(Path.Combine(outputRoot, "environment-cases.json")));
        var outRoot = Path.Combine(outputRoot, "environment-raw");
        if (Directory.Exists(outRoot)) Directory.Delete(outRoot, true);
        Directory.CreateDirectory(outRoot);

        var index = new Index { unityVersion = Application.unityVersion, exportedAt = DateTime.UtcNow.ToString("o") };
        DefineProbe.ApplySettingDefaults();
        var variations = DefineProbe.SettingVariations();

        // Group by platform and variation: switching the graphics API and the
        // settings is the slow part.
        foreach (var group in input.cases.GroupBy(c => (c.platform, c.variation)))
        {
            var platform = DefineProbe.Platforms.FirstOrDefault(p => p.id == group.Key.platform);
            if (platform.id == null
                || !Enum.TryParse(platform.platform, out ShaderCompilerPlatform compilerPlatform)
                || !Enum.TryParse(platform.target, out BuildTarget buildTarget))
            {
                Debug.LogError($"[EnvironmentOracle] unknown platform: {group.Key.platform}");
                continue;
            }
            var variation = variations.FirstOrDefault(v => v.id == group.Key.variation);
            if (!string.IsNullOrEmpty(group.Key.variation) && (variation.id == null || !variation.apply()))
            {
                Debug.LogError($"[EnvironmentOracle] setting variation could not be applied: {group.Key.variation}");
                continue;
            }
            var restoreApi = DefineProbe.UseGraphicsApi(buildTarget, platform.api);
            try
            {
                foreach (var envCase in group) ExportCase(envCase, compilerPlatform, buildTarget, outRoot, index);
            }
            finally
            {
                restoreApi();
                if (variation.id != null) variation.restore();
            }
        }

        File.WriteAllText(Path.Combine(outRoot, "index.json"), JsonUtility.ToJson(index, true), new UTF8Encoding(false));
        Debug.Log($"[EnvironmentOracle] exported {index.cases.Count} cases to {outRoot}");
    }

    static void ExportCase(EnvironmentCase envCase, ShaderCompilerPlatform compilerPlatform, BuildTarget buildTarget, string outRoot, Index index)
    {
        var shader = Shader.Find(envCase.shader);
        if (shader == null)
        {
            Debug.LogError($"[EnvironmentOracle] shader not found: {envCase.shader}");
            return;
        }
        var sub = ShaderUtil.GetShaderData(shader).GetSubshader(0);
        for (int pi = 0; pi < sub.PassCount; pi++)
        {
            var pass = sub.GetPass(pi);
            var passCase = envCase.passes.FirstOrDefault(p => p.passName == pass.Name);
            if (passCase == null) continue;
            foreach (var stage in Stages)
            {
                var keywords = VariantKeywords.For(pass, passCase.keywords);
                var result = pass.PreprocessVariant(stage.type, keywords, compilerPlatform, buildTarget, false);
                var code = result.PreprocessedCode ?? "";
                if (code.Length == 0 && result.Success) continue; // e.g. GL fragment: no separate program
                var rel = Path.Combine(Slug(envCase.id), $"p{pi}-{Slug(pass.Name)}", $"{stage.id}.hlsl");
                var abs = Path.Combine(outRoot, rel);
                Directory.CreateDirectory(Path.GetDirectoryName(abs));
                File.WriteAllText(abs, code, new UTF8Encoding(false));
                index.cases.Add(new CaseEntry
                {
                    shader = envCase.shader,
                    subshader = 0,
                    pass = pi,
                    passName = pass.Name,
                    stage = stage.id,
                    platform = envCase.platform,
                    profile = envCase.id,
                    keywords = keywords,
                    profileTokens = envCase.profileTokens,
                    success = result.Success,
                    messages = string.Join("\n", (result.Messages ?? new ShaderMessage[0]).Select(m => $"{m.severity}: {m.message} ({m.file}:{m.line})")),
                    file = rel.Replace('\\', '/'),
                    bytes = code.Length,
                });
            }
        }
    }
}
