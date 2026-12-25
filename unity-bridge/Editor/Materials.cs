using System.Linq;
using UnityEditor;
using UnityEngine;

namespace Clerin.ShaderIntelliSense
{
    internal static class Materials
    {
        /// <summary>Selects a material of the project and shows where it is.</summary>
        public static Result Select(Request request)
        {
            var material = Find(request.guid, request.fileId);
            if (!material) return new Result { error = "missing" };
            Selection.activeObject = material;
            EditorGUIUtility.PingObject(material);
            return new Result();
        }

        /// <summary>A file can hold several.</summary>
        public static Material Find(string guid, string fileId) => AssetDatabase.LoadAllAssetsAtPath(AssetDatabase.GUIDToAssetPath(guid)).OfType<Material>()
            .FirstOrDefault(material => AssetDatabase.TryGetGUIDAndLocalFileIdentifier(material, out _, out long id) && id.ToString() == fileId);
    }
}
