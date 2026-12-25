using System.Collections.Generic;
using System.Linq;
using UnityEditor;
using UnityEditor.Rendering;
using UnityEngine;
using UnityEngine.Rendering;

namespace Clerin.ShaderIntelliSense
{
    /// <summary>
    /// Compiles the passes a material is drawn with, under its keywords and
    /// those that are on for all shaders now. One stage at a time, so that the
    /// editor goes on between them.
    /// </summary>
    internal sealed class MaterialCheck
    {
        public sealed class Pass
        {
            public string Name;
            /// <summary>The stages that are not compiled yet.</summary>
            public int Left;
            public bool Failed;
        }

        readonly Queue<(Pass pass, Request request)> left = new();
        readonly int stages;
        string refusal;

        /// <summary>What it was started for. The answer is not that of a material that has changed since.</summary>
        public readonly string Of;
        /// <summary>Those that have code.</summary>
        public readonly List<Pass> Passes = new();

        public MaterialCheck(SelectedMaterials.Entry material, string of)
        {
            Of = of;
            var shader = AssetDatabase.LoadAssetAtPath<Shader>(material.shader);
            var data = shader ? ShaderUtil.GetShaderData(shader) : null;
            if (data == null || data.ActiveSubshaderIndex < 0) return;
            var keywords = material.keywords.Concat(Shader.enabledGlobalKeywords.Select(keyword => keyword.name)).Distinct().ToArray();
            for (var index = 0; index < data.ActiveSubshader.PassCount; index++)
            {
                var pass = data.ActiveSubshader.GetPass(index);
                var own = new[] { ShaderType.Vertex, ShaderType.Fragment }.Where(pass.HasShaderStage).ToArray();
                if (own.Length == 0) continue;
                var state = new Pass { Name = pass.Name, Left = own.Length };
                Passes.Add(state);
                foreach (var stage in own)
                    left.Enqueue((state, new Request
                    {
                        asset = material.shader, subShader = data.ActiveSubshaderIndex, pass = index, passName = pass.Name, stage = stage.ToString(), keywords = keywords,
                        platform = Platform, target = Target,
                    }));
            }
            stages = left.Count;
        }

        public bool Running => left.Count > 0;
        /// <summary>From 0 to 1.</summary>
        public float Progress => stages == 0 ? 1 : 1 - (float)left.Count / stages;
        public bool Failed => refusal != null || Passes.Any(pass => pass.Failed);

        public void Next()
        {
            var (pass, request) = left.Dequeue();
            var result = CompiledVariant.Compile(request);
            pass.Left--;
            if (result is CompiledVariant { success: false }) pass.Failed = true;
            if (result.error == "") return;
            refusal = result.error;
            left.Clear();
            Passes.Clear();
        }

        /// <summary>What came of it, or what it is doing.</summary>
        public string Summary => refusal switch
        {
            null when Running => $"Compiling {Passes.First(pass => pass.Left > 0).Name}",
            null when Passes.Count == 0 => "The shader has no pass with code",
            null when Failed => $"{Passes.Count(pass => pass.Failed)} of {Passes.Count} passes failed for {SystemInfo.graphicsDeviceType}",
            null => $"{(Passes.Count == 1 ? "1 pass" : $"{Passes.Count} passes")} compiled for {SystemInfo.graphicsDeviceType}",
            "unread" => "Unity has not read the last change of the shader yet",
            "missing" => "The shader is gone",
            "platform" => $"Unity cannot compile for {SystemInfo.graphicsDeviceType} here",
            _ => $"Unity could not compile it: {refusal}",
        };

        static string Platform => SystemInfo.graphicsDeviceType switch
        {
            GraphicsDeviceType.Direct3D11 => nameof(ShaderCompilerPlatform.D3D),
            GraphicsDeviceType.Direct3D12 => nameof(ShaderCompilerPlatform.D3D12),
            // The others that draw the editor have the same name in both.
            var api => api.ToString(),
        };

#if UNITY_EDITOR_WIN
        const string Target = nameof(BuildTarget.StandaloneWindows64);
#elif UNITY_EDITOR_OSX
        const string Target = nameof(BuildTarget.StandaloneOSX);
#else
        const string Target = nameof(BuildTarget.StandaloneLinux64);
#endif
    }
}
