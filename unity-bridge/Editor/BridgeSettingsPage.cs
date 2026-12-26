using UnityEditor;
using UnityEngine;

namespace Clerin.ShaderIntelliSense
{
    /// <summary>Preferences > Shader IntelliSense.</summary>
    internal static class BridgeSettingsPage
    {
        public const string Path = "Preferences/Shader IntelliSense";
        const string Repository = "https://github.com/jinhyeonseo01/Unity-Shader-Intellisense";
        const string Extension = "https://marketplace.visualstudio.com/items?itemName=clerin.shader-intellisense-for-unity";

        [SettingsProvider]
        static SettingsProvider Create() => new SettingsProvider(Path, SettingsScope.User)
        {
            guiHandler = _ => Draw(),
            keywords = new[] { "shader", "VS Code", "HLSL", "GitHub" },
        };

        static void Draw()
        {
            EditorGUIUtility.labelWidth = 200;
            EditorGUILayout.Space();
            BridgeSettings.OpenShaders = EditorGUILayout.Toggle(
                new GUIContent("Open shaders in VS Code", "Scripts still open in Unity's External Script Editor."), BridgeSettings.OpenShaders);
            DrawVsCode();
            EditorGUILayout.Space();
            DrawState();
            EditorGUILayout.Space();
            using (new EditorGUILayout.HorizontalScope())
            {
                if (GUILayout.Button("Copy Diagnostics Report", GUILayout.ExpandWidth(false))) EditorGUIUtility.systemCopyBuffer = DiagnosticsReport.Create();
                if (GUILayout.Button(new GUIContent("Open on GitHub", Repository), GUILayout.ExpandWidth(false))) Application.OpenURL(Repository);
                if (GUILayout.Button(new GUIContent("Get the VS Code Extension", Extension), GUILayout.ExpandWidth(false))) Application.OpenURL(Extension);
            }
        }

        static void DrawState()
        {
            var send = EditorGUILayout.Toggle(
                new GUIContent("Send state to VS Code", "Rendering settings, the selected material and compile errors go to Library/ShaderIntelliSense, where the extension reads them and leaves what it asks of Unity."),
                BridgeSettings.SendState);
            if (send != BridgeSettings.SendState) BridgeSettings.SendState = send;
            using (new EditorGUI.DisabledScope(!send)) EditorGUILayout.LabelField("Last sent", send && EditorSession.LastSent != "" ? EditorSession.LastSent : "Never");
        }

        static void DrawVsCode()
        {
            var chosen = BridgeSettings.VsCodePath;
            var executable = VsCode.Find();
            using (new EditorGUILayout.HorizontalScope())
            {
                EditorGUILayout.LabelField("VS Code", executable ?? (chosen == "" ? "Not found" : chosen));
                if (GUILayout.Button("Change...", GUILayout.ExpandWidth(false)))
                {
                    var picked = EditorUtility.OpenFilePanel("VS Code", "", Application.platform switch
                    {
                        RuntimePlatform.WindowsEditor => "exe",
                        RuntimePlatform.OSXEditor => "app",
                        _ => "",
                    });
                    if (picked != "") BridgeSettings.VsCodePath = picked;
                    GUIUtility.ExitGUI();
                }
                if (chosen != "" && GUILayout.Button("Find Automatically", GUILayout.ExpandWidth(false))) BridgeSettings.VsCodePath = "";
            }
            if (executable == null) EditorGUILayout.HelpBox("VS Code was not found there. Unity opens shaders in its own way until you choose it.", MessageType.Warning);
            else if (ShaderOpener.UnityOpensVsCode) EditorGUILayout.HelpBox("Unity's External Script Editor is VS Code, so Unity opens shaders there itself.", MessageType.Info);
        }
    }
}
