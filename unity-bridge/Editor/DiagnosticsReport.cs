using System.Linq;
using System.Text;
using Unity.CodeEditor;
using UnityEditor.PackageManager;
using UnityEngine;

namespace Clerin.ShaderIntelliSense
{
    /// <summary>What the bridge found and did, as text to put in an issue.</summary>
    internal static class DiagnosticsReport
    {
        public static string Create()
        {
            var report = new StringBuilder();
            void Line(string name, string value) => report.Append(name).Append(": ").AppendLine(string.IsNullOrEmpty(value) ? "none" : value);
            Line("Bridge", PackageInfo.FindForAssembly(typeof(DiagnosticsReport).Assembly)?.version);
            Line("Unity", Application.unityVersion);
            Line("System", SystemInfo.operatingSystem);
            Line("Open shaders in VS Code", BridgeSettings.OpenShaders ? "on" : "off");
            Line("External Script Editor", CodeEditor.CurrentEditorPath);
            Line("Chosen VS Code", BridgeSettings.VsCodePath);
            Line("Found VS Code", string.Join(", ", VsCode.Installations()));
            Line("Last opened", ShaderOpener.LastOpen);
            Line("Last failure", ShaderOpener.LastFailure);
            Line("Send state to VS Code", BridgeSettings.SendState ? "on" : "off");
            Line("Last sent", EditorSession.LastSent);
            Line("Last failure to send", EditorSession.LastFailure);
            return report.ToString();
        }
    }
}
