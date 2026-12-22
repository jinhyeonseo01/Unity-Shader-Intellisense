using System;
using System.Diagnostics;
using UnityEditor.PackageManager;
using UnityEngine;

namespace Clerin.ShaderIntelliSense
{
    /// <summary>editor.json: the editor itself. The server takes the session for ended when the process is gone.</summary>
    internal sealed class EditorState : StateFile
    {
        [Serializable]
        class Editor : Content
        {
            public string bridge;
            public string unity;
            public int process;
        }

        public EditorState() : base("editor") { }

        protected override int Stamp() => 1;

        protected override Content Read() => new Editor
        {
            bridge = PackageInfo.FindForAssembly(typeof(EditorState).Assembly)?.version,
            unity = Application.unityVersion,
            process = Process.GetCurrentProcess().Id,
        };
    }
}
