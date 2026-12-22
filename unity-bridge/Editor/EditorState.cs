using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using Object = UnityEngine.Object;
using PackageInfo = UnityEditor.PackageManager.PackageInfo;

namespace Clerin.ShaderIntelliSense
{
    /// <summary>
    /// editor.json: the editor itself and what it renders with. The server
    /// takes the session for ended when the process is gone. It reads the
    /// settings from the project's files, so only those with changes that are
    /// not saved are told, as the files would have them.
    /// </summary>
    internal sealed class EditorState : StateFile
    {
        [Serializable]
        class Editor : Content
        {
            public string bridge;
            public string unity;
            public int process;
            /// <summary>The number of the GraphicsDeviceType.</summary>
            public int graphicsApi;
            /// <summary>The file has it only after the project is saved.</summary>
            public int quality;
            public Asset[] assets;
        }

        [Serializable]
        class Asset
        {
            public string path, guid;
            public Entry[] objects;
        }

        [Serializable]
        class Entry
        {
            public string fileId;
            /// <summary>The GUID of its script, which its JSON does not have.</summary>
            public string script;
            public string data;
        }

        static int changes;
        /// <summary>By file, the objects whose values decide the keywords of the render pipeline.</summary>
        readonly Dictionary<string, Object[]> followed = new();

        public EditorState() : base("editor") { }

        class Imports : AssetPostprocessor
        {
            static void OnPostprocessAllAssets(string[] imported, string[] deleted, string[] moved, string[] movedFrom) => changes++;
        }

        protected override int Stamp()
        {
            var stamp = HashCode.Combine(changes, QualitySettings.GetQualityLevel(), GraphicsSettings.currentRenderPipeline, SystemInfo.graphicsDeviceType);
            foreach (var objects in followed.Values)
                foreach (var item in objects) stamp = stamp * 31 + ChangesOf(item);
            return stamp;
        }

        protected override Content Read()
        {
            Follow();
            return new Editor
            {
                bridge = PackageInfo.FindForAssembly(typeof(EditorState).Assembly)?.version,
                unity = Application.unityVersion,
                process = Process.GetCurrentProcess().Id,
                graphicsApi = (int)SystemInfo.graphicsDeviceType,
                quality = QualitySettings.GetQualityLevel(),
                assets = followed.Where(asset => asset.Value.Any(item => item && EditorUtility.IsDirty(item))).Select(asset => new Asset
                {
                    path = asset.Key,
                    guid = AssetDatabase.AssetPathToGUID(asset.Key),
                    objects = asset.Value.Select(EntryOf).Where(entry => entry != null).ToArray(),
                }).ToArray(),
            };
        }

        // By the names of the fields, so that it needs no reference to URP and
        // works in a project without it.
        void Follow()
        {
            followed.Clear();
            FollowFile("ProjectSettings/QualitySettings.asset");
            foreach (var settings in FollowFile("ProjectSettings/GraphicsSettings.asset"))
                foreach (var asset in ReferencedIn(settings, "m_RenderPipelineGlobalSettingsMap", "second")) FollowFile(AssetDatabase.GetAssetPath(asset));
            var pipeline = GraphicsSettings.currentRenderPipeline;
            if (!pipeline) return;
            FollowFile(AssetDatabase.GetAssetPath(pipeline));
            foreach (var renderer in ReferencedIn(pipeline, "m_RendererDataList")) FollowFile(AssetDatabase.GetAssetPath(renderer));
        }

        Object[] FollowFile(string path)
        {
            if (string.IsNullOrEmpty(path)) return Array.Empty<Object>();
            if (!followed.TryGetValue(path, out var objects)) followed[path] = objects = AssetDatabase.LoadAllAssetsAtPath(path).Where(item => item).ToArray();
            return objects;
        }

        static IEnumerable<Object> ReferencedIn(Object owner, string list, string field = null)
        {
            using var serialized = new SerializedObject(owner);
            var items = serialized.FindProperty(list);
            for (var i = 0; items != null && items.isArray && i < items.arraySize; i++)
            {
                var item = items.GetArrayElementAtIndex(i);
                if (field != null) item = item.FindPropertyRelative(field);
                if (item?.propertyType == SerializedPropertyType.ObjectReference && item.objectReferenceValue) yield return item.objectReferenceValue;
            }
        }

        static Entry EntryOf(Object item)
        {
            if (!item || !AssetDatabase.TryGetGUIDAndLocalFileIdentifier(item, out _, out long fileId)) return null;
            var script = item is ScriptableObject scriptable ? MonoScript.FromScriptableObject(scriptable) : null;
            return new Entry
            {
                fileId = fileId.ToString(),
                script = script ? AssetDatabase.AssetPathToGUID(AssetDatabase.GetAssetPath(script)) : "",
                data = EditorJsonUtility.ToJson(item),
            };
        }
    }
}
