using System;
using UnityEditor;
using UnityEditor.Rendering;
using UnityEngine;

namespace Clerin.ShaderIntelliSense
{
    /// <summary>One stage of a pass under the keywords of a request.</summary>
    internal readonly struct Variant
    {
        public readonly ShaderData.Pass Pass;
        public readonly ShaderType Stage;
        public readonly string[] Keywords;
        public readonly ShaderCompilerPlatform Platform;
        public readonly BuildTarget Target;

        Variant(ShaderData.Pass pass, ShaderType stage, string[] keywords, ShaderCompilerPlatform platform, BuildTarget target) =>
            (Pass, Stage, Keywords, Platform, Target) = (pass, stage, keywords, platform, target);

        /// <summary>Returns why Unity cannot compile it as the extension sees it, or null.</summary>
        public static string Find(Request request, out Variant variant)
        {
            variant = default;
            var shader = AssetDatabase.LoadAssetAtPath<Shader>(request.asset);
            if (!shader) return "missing";
            var data = ShaderUtil.GetShaderData(shader);
            if (request.subShader >= data.SubshaderCount || request.pass >= data.GetSubshader(request.subShader).PassCount) return "unread";
            var pass = data.GetSubshader(request.subShader).GetPass(request.pass);
            // Another pass would be compiled where Unity counts them differently.
            if (!string.IsNullOrEmpty(request.passName) && !pass.Name.Equals(request.passName, StringComparison.OrdinalIgnoreCase)) return "pass";
            if (!CompiledFiles.AreRead(CompiledFiles.FilesOf(request.asset, pass.SourceCode))) return "unread";
            if (!Enum.TryParse(request.stage, true, out ShaderType stage) || !Enum.TryParse(request.platform, out ShaderCompilerPlatform platform) || !Enum.TryParse(request.target, out BuildTarget target)
                || !BuildPipeline.IsBuildTargetSupported(BuildPipeline.GetBuildTargetGroup(target), target)) return "platform";
            variant = new Variant(pass, stage, request.keywords ?? Array.Empty<string>(), platform, target);
            return null;
        }
    }
}
