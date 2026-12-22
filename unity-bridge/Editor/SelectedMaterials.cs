using System;
using System.Collections.Generic;
using System.Linq;
using UnityEditor;
using UnityEngine;
using Object = UnityEngine.Object;

namespace Clerin.ShaderIntelliSense
{
    /// <summary>selection.json: the selected materials, and those of the selected objects, with the keywords they have now, saved or not.</summary>
    internal sealed class SelectedMaterials : StateFile
    {
        const int Limit = 32;
        /// <summary>Selecting a whole scene must not slow the editor down.</summary>
        const int ObjectLimit = 1000;

        [Serializable]
        class Selected : Content
        {
            public Entry[] materials;
        }

        [Serializable]
        class Entry
        {
            public string guid, fileId, name, path;
            /// <summary>The asset of its shader.</summary>
            public string shader;
            public string[] keywords;
            /// <summary>Whether the file has other keywords.</summary>
            public bool unsaved;
        }

        static int changes;
        /// <summary>What decides the materials and their keywords: the materials, and the renderers that name them.</summary>
        readonly List<Object> followed = new();
        readonly Dictionary<Material, string> saved = new();

        public SelectedMaterials() : base("selection")
        {
            Selection.selectionChanged += () => changes++;
        }

        class Imports : AssetPostprocessor
        {
            static void OnPostprocessAllAssets(string[] imported, string[] deleted, string[] moved, string[] movedFrom) => changes++;
        }

        protected override int Stamp()
        {
            var stamp = changes;
            foreach (var item in followed) stamp = stamp * 31 + (item ? EditorUtility.GetDirtyCount(item) * 2 + (EditorUtility.IsDirty(item) ? 1 : 0) : 0);
            return stamp;
        }

        protected override Content Read()
        {
            followed.Clear();
            var materials = Selection.objects.Take(ObjectLimit).SelectMany(MaterialsOf).Where(EditorUtility.IsPersistent).Distinct().Take(Limit).ToArray();
            followed.AddRange(materials);
            return new Selected { materials = materials.Select(EntryOf).Where(entry => entry != null).ToArray() };
        }

        IEnumerable<Material> MaterialsOf(Object selected)
        {
            if (selected is Material material) return new[] { material };
            if (selected is not GameObject item || !item.TryGetComponent<Renderer>(out var renderer)) return Array.Empty<Material>();
            followed.Add(renderer);
            return renderer.sharedMaterials.Where(used => used);
        }

        Entry EntryOf(Material material)
        {
            var shader = AssetDatabase.GetAssetPath(material.shader);
            if (string.IsNullOrEmpty(shader) || !AssetDatabase.TryGetGUIDAndLocalFileIdentifier(material, out var guid, out long fileId)) return null;
            var keywords = material.enabledKeywords.Select(keyword => keyword.name).OrderBy(name => name, StringComparer.Ordinal).ToArray();
            // Undoing a change leaves the material marked as changed.
            var all = string.Join(" ", keywords);
            if (!EditorUtility.IsDirty(material)) saved[material] = all;
            return new Entry
            {
                guid = guid, fileId = fileId.ToString(), name = material.name, path = AssetDatabase.GetAssetPath(material), shader = shader, keywords = keywords,
                unsaved = !saved.TryGetValue(material, out var before) || before != all,
            };
        }
    }
}
