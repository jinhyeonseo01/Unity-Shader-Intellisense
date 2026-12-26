using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using Unity.Scripting.LifecycleManagement;
using UnityEditor;
using UnityEngine;

namespace Clerin.ShaderIntelliSense
{
    /// <summary>
    /// shaders.json: the names of the shaders that no .shader file of the
    /// project declares, which are Unity's own and those of Shader Graph, and
    /// what Unity last made of each graph.
    /// ShaderUtil.GetAllShaderInfo knows them too, but loads every shader of
    /// the project.
    /// </summary>
    [NoAutoStaticsCleanup]
    internal sealed class ShaderNames : StateFile
    {
        const string BuiltInKey = "Clerin.ShaderIntelliSense.BuiltInShaders";
        static readonly string[] BuiltInFiles = { "Resources/unity_builtin_extra", "Library/unity default resources" };
        /// <summary>The menu path of a graph, which its file has once. Its name is that of the file.</summary>
        static readonly Regex MenuPath = new(@"^\s*""m_Path"": ""((?:[^""\\]|\\.)*)""", RegexOptions.Multiline);
        /// <summary>Unity gives a graph that is only a template for others a hidden name.</summary>
        static readonly Regex Template = new(@"^  (?:m_U|u)seAsTemplate: 1\s*$", RegexOptions.Multiline);
        static readonly Regex Exposed = new(@"^  (?:m_E|e)xposeTemplateAsShader: 1\s*$", RegexOptions.Multiline);

        /// <summary>URP makes two more shaders of a graph for terrain, which are named after it.</summary>
        static readonly Regex Terrain = new(@"^\s*""m_Type"": ""[\w.]+\.UniversalTerrainLitSubTarget""", RegexOptions.Multiline);
        static readonly string[] TerrainShaders = { "_AddPass", "_BaseMapGen" };

        [Serializable]
        class Names : Content
        {
            public string[] names;
            /// <summary>Those that Unity made a shader of. The extension asks again for the code of one that changed.</summary>
            public Graph[] graphs;
        }

        [Serializable]
        class Graph
        {
            public string asset;
            /// <summary>Of everything its import read.</summary>
            public string hash;
        }

        readonly Dictionary<string, (DateTime changed, string[] names)> graphs = new();

        public ShaderNames() : base("shaders") { }

        protected override int Stamp() => ImportCount;

        protected override Content Read()
        {
            var files = AssetDatabase.FindAssets("t:Shader").Select(AssetDatabase.GUIDToAssetPath).Where(path => path.EndsWith(".shadergraph", StringComparison.OrdinalIgnoreCase)).Distinct().ToArray();
            foreach (var gone in graphs.Keys.Except(files).ToArray()) graphs.Remove(gone);
            return new Names
            {
                names = BuiltIn().Concat(files.SelectMany(NamesOf)).Distinct().OrderBy(name => name, StringComparer.Ordinal).ToArray(),
                graphs = files.Select(asset => new Graph { asset = asset, hash = AssetDatabase.GetAssetDependencyHash(asset).ToString() }).ToArray(),
            };
        }

        /// <summary>They are the same until Unity quits.</summary>
        static string[] BuiltIn()
        {
            var known = SessionState.GetString(BuiltInKey, "");
            if (known == "") SessionState.SetString(BuiltInKey, known = string.Join("\n", BuiltInFiles.SelectMany(AssetDatabase.LoadAllAssetsAtPath).OfType<Shader>().Select(shader => shader.name)));
            return known.Split('\n', StringSplitOptions.RemoveEmptyEntries);
        }

        string[] NamesOf(string asset)
        {
            var disk = CompiledFiles.OnDisk(asset);
            if (!File.Exists(disk)) return Array.Empty<string>();
            var meta = disk + ".meta";
            var changed = new[] { disk, meta }.Max(File.GetLastWriteTimeUtc);
            if (graphs.TryGetValue(asset, out var known) && known.changed == changed) return known.names;
            var graph = File.ReadAllText(disk);
            var path = MenuPath.Match(graph).Groups[1].Value;
            var settings = File.Exists(meta) ? File.ReadAllText(meta) : "";
            var hidden = Template.IsMatch(settings) && !Exposed.IsMatch(settings) ? "Hidden/" : "";
            var name = $"{hidden}{Regex.Unescape(path)}/{Path.GetFileNameWithoutExtension(asset)}";
            var names = Terrain.IsMatch(graph) ? TerrainShaders.Select(end => $"Hidden/{name}{end}").Prepend(name).ToArray() : new[] { name };
            graphs[asset] = (changed, names);
            return names;
        }
    }
}
