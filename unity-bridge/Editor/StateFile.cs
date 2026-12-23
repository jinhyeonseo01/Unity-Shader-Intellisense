using System;
using System.IO;
using Unity.Scripting.LifecycleManagement;
using UnityEditor;
using UnityEngine;
using Object = UnityEngine.Object;

namespace Clerin.ShaderIntelliSense
{
    /// <summary>
    /// A file the extension reads (project/unity-bridge.ts of the language
    /// server). It is written when what it tells has changed and no longer
    /// changes, and never into the project's own files.
    /// </summary>
    [NoAutoStaticsCleanup]
    internal abstract class StateFile
    {
        /// <summary>The server reads a file only when it knows its format. Raised with every change of a file's fields.</summary>
        const int Format = 1;
        const string Folder = "Library/ShaderIntelliSense";

        [Serializable]
        public class Content
        {
            public int format;
            /// <summary>Tells the files of this run of the editor from those an earlier one left.</summary>
            public string session;
        }

        readonly string path;
        int seen;
        bool pending = true;
        string written;

        protected StateFile(string name)
        {
            path = $"{Folder}/{name}.json";
        }

        /// <summary>Differs after each import, which can change, add or remove any asset.</summary>
        protected static int ImportCount { get; private set; }

        class Imports : AssetPostprocessor
        {
            static void OnPostprocessAllAssets(string[] imported, string[] deleted, string[] moved, string[] movedFrom) => ImportCount++;
        }

        /// <summary>Differs when the content can differ. Asked at every update, so it must cost nothing.</summary>
        protected abstract int Stamp();
        protected abstract Content Read();

        /// <summary>Differs after each change of the object, by the user or a script, and when it is saved.</summary>
        protected static int ChangesOf(Object item) => item ? EditorUtility.GetDirtyCount(item) * 2 + (EditorUtility.IsDirty(item) ? 1 : 0) : 0;

        /// <summary>Returns whether the file was written. `now`: also while the values may still change.</summary>
        public bool Update(string session, bool now)
        {
            var stamp = Stamp();
            if (stamp != seen)
            {
                seen = stamp;
                pending = true;
                if (!now) return false;
            }
            if (!pending) return false;
            // Read before: a content that cannot be read is not tried again until something changes.
            pending = false;
            Content content;
            try
            {
                content = Read();
            }
            catch
            {
                // The server takes what a file says for true: without it, it reads the project's own files.
                Remove();
                throw;
            }
            content.format = Format;
            content.session = session;
            var text = JsonUtility.ToJson(content);
            // After scripts were compiled the file is there already.
            if (text == (written ??= File.Exists(path) ? File.ReadAllText(path) : "")) return false;
            try
            {
                Write(text);
            }
            catch (IOException)
            {
                // Something else has the file open for a moment.
                pending = true;
                return false;
            }
            written = text;
            return true;
        }

        public void Delete()
        {
            Remove();
            pending = true;
        }

        void Remove()
        {
            // Deleting a file of a folder that is not there fails.
            if (File.Exists(path)) File.Delete(path);
            written = null;
        }

        // The reader never sees half a file.
        void Write(string text)
        {
            Directory.CreateDirectory(Folder);
            var temporary = path + ".tmp";
            File.WriteAllText(temporary, text);
            if (File.Exists(path)) File.Replace(temporary, path, null);
            else File.Move(temporary, path);
        }
    }
}
