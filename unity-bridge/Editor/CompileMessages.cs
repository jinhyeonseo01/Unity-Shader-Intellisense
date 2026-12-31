using System;
using System.Collections.Generic;
using System.Linq;
using Unity.Scripting.LifecycleManagement;
using UnityEditor;
using UnityEditor.Rendering;
using UnityEngine;
using UnityEngine.Rendering;
using Object = UnityEngine.Object;

namespace Clerin.ShaderIntelliSense
{
    /// <summary>
    /// compile-messages.json: what Unity's compiler said of the project's
    /// shaders. It compiles a variant when the variant is first drawn, so a
    /// shader without a message is not one that compiles.
    /// </summary>
    [NoAutoStaticsCleanup]
    internal sealed class CompileMessages : StateFile
    {
        const int Limit = 1000;
        const int LoadLimit = 100;
        const int VariantLimit = 20;

        [Serializable]
        class Messages : Content
        {
            public Message[] messages;
            public Source[] sources;
        }

        [Serializable]
        public class Message
        {
            /// <summary>The asset of the shader that was compiled, and the asset the message is about.</summary>
            public string shader, file;
            public int line;
            public string severity, message;
            /// <summary>The pass, the stage and the keywords of the variants with the message, of the first ones.</summary>
            public string[] variants;
            public string[] platforms;
        }

        /// <summary>The bytes that were compiled: of the files the messages are about, and of their shaders.</summary>
        [Serializable]
        class Source
        {
            public string file, sha256;
        }

        static int reports;
        /// <summary>By shader asset. A shader that was unloaded keeps its messages until it is imported again.</summary>
        static readonly Dictionary<string, Message[]> ByShader = new();
        static readonly List<Object> Reported = new();
        static readonly HashSet<string> Imported = new();

        public Message[] Known => (Latest as Messages)?.messages ?? Array.Empty<Message>();

        public CompileMessages() : base("compile-messages")
        {
            Application.logMessageReceived += (text, _, _) =>
            {
                if (text.StartsWith("Shader error in", StringComparison.Ordinal) || text.StartsWith("Shader warning in", StringComparison.Ordinal)) reports++;
            };
        }

        /// <summary>A variant was compiled without being drawn, which Unity tells nobody of.</summary>
        public static void Compiled() => reports++;

        class Imports : AssetPostprocessor
        {
            static void OnPostprocessAllAssets(string[] imported, string[] deleted, string[] moved, string[] movedFrom)
            {
                var changed = imported.Concat(deleted).Concat(movedFrom).ToArray();
                foreach (var file in changed) ByShader.Remove(file);
                CompiledFiles.Imported(changed);
                Imported.UnionWith(imported);
            }
        }

        protected override int Stamp()
        {
            var stamp = HashCode.Combine(ImportCount, reports);
            foreach (var shader in Reported) stamp = stamp * 31 + (shader ? Count(shader) : 0);
            return stamp;
        }

        protected override Content Read()
        {
            Reported.Clear();
            LoadImported();
            foreach (var shader in Resources.FindObjectsOfTypeAll<Shader>()) Collect(shader);
            foreach (var shader in Resources.FindObjectsOfTypeAll<ComputeShader>()) Collect(shader);
            foreach (var shader in Resources.FindObjectsOfTypeAll<RayTracingShader>()) Collect(shader);
            var messages = ByShader.OrderBy(entry => entry.Key, StringComparer.Ordinal).SelectMany(entry => entry.Value).Take(Limit).ToArray();
            // An error in a header can be the fault of the shader, and is gone when that is another.
            var files = messages.SelectMany(message => new[] { message.file, message.shader }).Where(CompiledFiles.IsAsset).Distinct();
            return new Messages { messages = messages, sources = files.Select(file => new Source { file = file, sha256 = CompiledFiles.Hash(file) }).ToArray() };
        }

        // Only a loaded shader has its messages, and a shader just saved is not
        // always loaded. Many at once are an import of the project, not a save.
        static void LoadImported()
        {
            var shaders = Imported.Where(file => CompiledFiles.IsAsset(file) && IsShader(AssetDatabase.GetMainAssetTypeAtPath(file))).ToArray();
            Imported.Clear();
            if (shaders.Length > LoadLimit) return;
            foreach (var file in shaders) AssetDatabase.LoadMainAssetAtPath(file);
        }

        static bool IsShader(Type type) => type == typeof(Shader) || type == typeof(ComputeShader) || type == typeof(RayTracingShader);

        static int Count(Object shader) => shader switch
        {
            Shader graphics => ShaderUtil.GetShaderMessageCount(graphics),
            ComputeShader compute => ShaderUtil.GetComputeShaderMessageCount(compute),
            RayTracingShader rays => ShaderUtil.GetRayTracingShaderMessageCount(rays),
            _ => 0,
        };

        static void Collect(Object shader)
        {
            var asset = AssetDatabase.GetAssetPath(shader);
            if (!CompiledFiles.IsAsset(asset)) return;
            if (Count(shader) == 0)
            {
                ByShader.Remove(asset);
                return;
            }
            Reported.Add(shader);
            var messages = shader switch
            {
                Shader graphics => ShaderUtil.GetShaderMessages(graphics),
                ComputeShader compute => ShaderUtil.GetComputeShaderMessages(compute),
                RayTracingShader rays => ShaderUtil.GetRayTracingShaderMessages(rays),
                _ => Array.Empty<ShaderMessage>(),
            };
            ByShader[asset] = Grouped(messages, asset);
        }

        /// <summary>One mistake comes again with every variant, stage and platform.</summary>
        public static Message[] Grouped(IEnumerable<ShaderMessage> messages, string asset) =>
            messages.GroupBy(message => (file: CompiledFiles.AssetOf(message, asset), message.line, message.severity, message.message)).Select(same => new Message
            {
                shader = asset,
                file = same.Key.file,
                line = same.Key.line,
                severity = same.Key.severity.ToString(),
                message = same.Key.message,
                variants = same.Select(message => message.messageDetails.Split('\n')[0]).Where(details => details != "").Distinct().Take(VariantLimit).ToArray(),
                platforms = same.Select(message => message.platform.ToString()).Where(platform => !int.TryParse(platform, out _)).Distinct().ToArray(),
            }).ToArray();
    }
}
