using System;
using System.IO;
using UnityEngine;

namespace Clerin.ShaderIntelliSense
{
    /// <summary>What every file that goes between Unity and the extension has.</summary>
    [Serializable]
    internal class Content
    {
        public int format;
        /// <summary>Tells the files of this run of the editor from those of an earlier one.</summary>
        public string session;
    }

    /// <summary>The folder of the files that go between Unity and the extension.</summary>
    internal static class BridgeFolder
    {
        /// <summary>
        /// A file of another format is not read. Raised only when something that is there gets another meaning:
        /// a reader passes over fields it does not know, and an operation it does not know is answered as "unknown".
        /// </summary>
        public const int Format = 2;
        public const string Path = "Library/ShaderIntelliSense";

        public static string Text(Content content, string session)
        {
            content.format = Format;
            content.session = session;
            return JsonUtility.ToJson(content);
        }

        /// <summary>The reader never sees half a file.</summary>
        public static void Write(string path, string text)
        {
            Directory.CreateDirectory(System.IO.Path.GetDirectoryName(path));
            var temporary = path + ".tmp";
            File.WriteAllText(temporary, text);
            if (File.Exists(path)) File.Replace(temporary, path, null);
            else File.Move(temporary, path);
        }
    }
}
