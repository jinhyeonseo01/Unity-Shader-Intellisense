using System;
using Unity.Scripting.LifecycleManagement;
using UnityEditor;

namespace Clerin.ShaderIntelliSense
{
    /// <summary>opened.json: the shader file or Shader Graph that was last opened in VS Code from Unity. The first one shows the extension's views beside it, and the extension opens the code of a graph itself.</summary>
    [NoAutoStaticsCleanup]
    internal sealed class OpenedShader : StateFile
    {
        // Kept until Unity quits, also when scripts are compiled.
        const string AssetKey = "Clerin.ShaderIntelliSense.OpenedShader";
        const string TimeKey = "Clerin.ShaderIntelliSense.OpenedShaderTime";
        static int opens;

        [Serializable]
        class Opened : Content
        {
            /// <summary>Empty before the first.</summary>
            public string asset;
            /// <summary>When, in milliseconds since 1970: the same graph can be opened again.</summary>
            public long time;
        }

        public OpenedShader() : base("opened") { }

        public static void Set(string asset)
        {
            SessionState.SetString(AssetKey, asset);
            SessionState.SetString(TimeKey, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds().ToString());
            opens++;
        }

        protected override int Stamp() => opens;
        protected override Content Read() => new Opened { asset = SessionState.GetString(AssetKey, ""), time = long.Parse(SessionState.GetString(TimeKey, "0")) };
    }
}
