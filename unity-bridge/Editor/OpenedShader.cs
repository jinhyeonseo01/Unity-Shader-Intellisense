using System;
using Unity.Scripting.LifecycleManagement;
using UnityEditor;

namespace Clerin.ShaderIntelliSense
{
    /// <summary>opened.json: the shader file that was last opened in VS Code from Unity. The first one shows the extension's views beside it.</summary>
    [NoAutoStaticsCleanup]
    internal sealed class OpenedShader : StateFile
    {
        // Kept until Unity quits, also when scripts are compiled.
        const string AssetKey = "Clerin.ShaderIntelliSense.OpenedShader";
        static int opens;

        [Serializable]
        class Opened : Content
        {
            /// <summary>Empty before the first.</summary>
            public string asset;
        }

        public OpenedShader() : base("opened") { }

        public static void Set(string asset)
        {
            SessionState.SetString(AssetKey, asset);
            opens++;
        }

        protected override int Stamp() => opens;
        protected override Content Read() => new Opened { asset = SessionState.GetString(AssetKey, "") };
    }
}
