using UnityEditor;

namespace Clerin.ShaderIntelliSense
{
    /// <summary>The user's own settings. They stay out of the project, so that a team does not share them.</summary>
    internal static class BridgeSettings
    {
        const string Prefix = "Clerin.ShaderIntelliSense.";

        public static bool OpenShaders
        {
            get => EditorPrefs.GetBool(Prefix + nameof(OpenShaders), true);
            set => EditorPrefs.SetBool(Prefix + nameof(OpenShaders), value);
        }

        /// <summary>Whether the extension may know the editor's state (EditorSession).</summary>
        public static bool SendState
        {
            get => EditorPrefs.GetBool(Prefix + nameof(SendState), true);
            set => EditorPrefs.SetBool(Prefix + nameof(SendState), value);
        }

        /// <summary>The executable the user chose; empty to look for VS Code.</summary>
        public static string VsCodePath
        {
            get => EditorPrefs.GetString(Prefix + nameof(VsCodePath), "");
            set => EditorPrefs.SetString(Prefix + nameof(VsCodePath), value);
        }
    }
}
