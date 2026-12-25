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
        static readonly string[] SourceExtensions = { ".shader", ".compute", ".hlsl", ".hlsli", ".hlslinc", ".cginc", ".urtshader", ".raytrace" };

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
        static bool CanOpenSelected() => SelectedShader() != null;

        [MenuItem(MenuPath, false, 20)]
        static void OpenSelected() => Open(SelectedShader(), 1, 1);

        /// <summary>The selected shader file or Shader Graph, or that of the selected material's shader. Null for a built-in shader.</summary>
        static string SelectedShader()
        {
            var selected = Selection.activeObject;
            var asset = AssetDatabase.GetAssetPath(selected is Material material ? material.shader : selected);
            return CanOpen(asset) ? asset : null;
        }

        public static bool CanOpen(string asset) => IsShaderSource(asset) || IsShaderGraph(asset);

        public static bool IsShaderGraph(string asset) => asset != null && asset.EndsWith(".shadergraph", StringComparison.OrdinalIgnoreCase);

        public static bool IsShaderSource(string asset) =>
            !string.IsNullOrEmpty(asset) && SourceExtensions.Contains(Path.GetExtension(asset).ToLowerInvariant());

        /// <summary>
        /// In the header of the inspector of a shader file, a Shader Graph and a material. Unity's own buttons there open
        /// a graph in Shader Graph and the rest in the External Script Editor, and an include file has none.
        /// </summary>
        [InitializeOnLoadMethod]
        static void AddToInspector() => Editor.finishedDefaultHeaderGUI += editor =>
        {
            if (editor.targets.Length != 1) return;
            var (asset, tooltip) = editor.target switch
            {
                // The material inside a graph is shown below the graph, which has the button.
                Material material when !IsShaderGraph(AssetDatabase.GetAssetPath(material)) => (AssetDatabase.GetAssetPath(material.shader), "Opens the shader of this material"),
                AssetImporter importer => (importer.assetPath, IsShaderGraph(importer.assetPath) ? "Shows the code Unity makes of this graph" : "Opens this file"),
                _ => (null, null),
            };
            if (!CanOpen(asset)) return;
            var button = new GUIContent(" Open in VS Code", ShaderWindow.Logo, tooltip);
            using (new EditorGUILayout.HorizontalScope())
            using (new EditorGUIUtility.IconSizeScope(new Vector2(12, 12)))
            {
                GUILayout.FlexibleSpace();
                // Off for what cannot be edited, which can still be read.
                var enabled = GUI.enabled;
                GUI.enabled = true;
                if (GUILayout.Button(button, EditorStyles.miniButton, GUILayout.ExpandWidth(false))) Open(asset, 1, 1);
                GUI.enabled = enabled;
            }
        };

        public static bool Open(string asset, int line, int column)
        {
            // A package Unity downloaded is not at its asset path.
            var file = Path.GetFullPath(FileUtil.GetPhysicalPath(asset));
            var executable = VsCode.Find();
            if (executable == null)
                return Fail(asset, BridgeSettings.VsCodePath == "" ? "VS Code was not found." : $"There is no VS Code at {BridgeSettings.VsCodePath}.");
            if (!File.Exists(file)) return Fail(asset, $"There is no file {file}.");
            try
            {
                // The code of a graph is in no file: the extension shows it once it is told of the graph.
                VsCode.Open(executable, Path.GetDirectoryName(Application.dataPath), IsShaderGraph(asset) ? null : file, line, column);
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
