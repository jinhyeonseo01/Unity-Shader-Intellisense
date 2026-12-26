using System;
using System.IO;
using Unity.Scripting.LifecycleManagement;
using UnityEditor;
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
        readonly string path;
        int seen;
        bool pending = true;
        string written;

        protected StateFile(string name)
        {
            path = $"{BridgeFolder.Path}/{name}.json";
        }

        /// <summary>Differs after each import, which can change, add or remove any asset.</summary>
        public static int ImportCount { get; private set; }

        /// <summary>Differs after each time one of the files was read anew.</summary>
        public static int Reads { get; private set; }

        /// <summary>What was read last; null before that, and when it cannot be read.</summary>
        protected Content Latest { get; private set; }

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
            Latest = null;
            Reads++;
            try
            {
                Latest = Read();
            }
            catch
            {
                // The server takes what a file says for true: without it, it reads the project's own files.
                Remove();
                throw;
            }
            var text = BridgeFolder.Text(Latest, session);
            // After scripts were compiled the file is there already.
            if (text == (written ??= File.Exists(path) ? File.ReadAllText(path) : "")) return false;
            try
            {
                BridgeFolder.Write(path, text);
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
    }
}
