using System;
using System.IO;
using System.Linq;
using Unity.CodeEditor;
using UnityEditor;
using UnityEditor.Callbacks;
using UnityEngine;

namespace Clerin.ShaderIntelliSense
{
    /// <summary>Opens shader sources in VS Code, whatever editor Unity opens scripts in.</summary>
    internal static class ShaderOpener
    {
        const string MenuPath = "Assets/Open Shader in VS Code";
        const string LastOpenKey = "Clerin.ShaderIntelliSense.LastOpen";
        const string LastFailureKey = "Clerin.ShaderIntelliSense.LastFailure";

        /// <summary>The file types the extension analyzes (SOURCE_EXTENSIONS of the language server).</summary>
        static readonly string[] SourceExtensions = { ".shader", ".compute", ".hlsl", ".hlsli", ".cginc", ".urtshader", ".raytrace" };

        /// <summary>What the last attempts came to, for the diagnostics report. Kept until Unity quits.</summary>
        public static string LastOpen => SessionState.GetString(LastOpenKey, "");
        public static string LastFailure => SessionState.GetString(LastFailureKey, "");

        /// <summary>Unity's own integration opens shaders in VS Code when that is the External Script Editor.</summary>
        public static bool UnityOpensVsCode => VsCode.Is(CodeEditor.CurrentEditorPath);

        // Before Unity's code editor, which has the default order.
        [OnOpenAsset(-1)]
        static bool OnOpenAsset(EntityId entityId, int line, int column)
        {
            var asset = AssetDatabase.GetAssetPath(entityId);
            if (!IsShaderSource(asset)) return false;
            if (!UnityOpensVsCode) return BridgeSettings.OpenShaders && Open(asset, line, column);
            OpenedShader.Set(asset);
            return false;
        }

        [MenuItem(MenuPath, true)]
        static bool CanOpenSelected() => SelectedShaderSource() != null;

        [MenuItem(MenuPath, false, 20)]
        static void OpenSelected() => Open(SelectedShaderSource(), 1, 1);

        /// <summary>The selected shader file, or the file of the selected material's shader. Null for a built-in shader and a Shader Graph.</summary>
        static string SelectedShaderSource()
        {
            var selected = Selection.activeObject;
            var asset = AssetDatabase.GetAssetPath(selected is Material material ? material.shader : selected);
            return IsShaderSource(asset) ? asset : null;
        }

        static bool IsShaderSource(string asset) =>
            !string.IsNullOrEmpty(asset) && SourceExtensions.Contains(Path.GetExtension(asset).ToLowerInvariant());

        static bool Open(string asset, int line, int column)
        {
            // A package Unity downloaded is not at its asset path.
            var file = Path.GetFullPath(FileUtil.GetPhysicalPath(asset));
            var executable = VsCode.Find();
            if (executable == null)
                return Fail(asset, BridgeSettings.VsCodePath == "" ? "VS Code was not found." : $"There is no VS Code at {BridgeSettings.VsCodePath}.");
            if (!File.Exists(file)) return Fail(asset, $"There is no file {file}.");
            try
            {
                VsCode.Open(executable, Path.GetDirectoryName(Application.dataPath), file, line, column);
            }
            catch (Exception error)
            {
                return Fail(asset, $"{executable} did not start: {error.Message}");
            }
            SessionState.SetString(LastOpenKey, $"{asset}:{line}:{column}");
            OpenedShader.Set(asset);
            return true;
        }

        static bool Fail(string asset, string reason)
        {
            // Said once: every shader opened after that would fail in the same way.
            if (reason != LastFailure)
                Debug.LogWarning($"Shader IntelliSense could not open {asset} in VS Code. {reason} Choose it in Preferences > Shader IntelliSense.");
            SessionState.SetString(LastFailureKey, reason);
            return false;
        }
    }
}
