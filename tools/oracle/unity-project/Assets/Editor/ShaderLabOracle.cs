// Exports what Unity reads from the ShaderLab of shaders, to check the IDE's
// ShaderLab parser against.
//
// tools/oracle/shaderlab-oracle.mjs copies the probe shaders into
// Assets/ShaderLabCheck and runs this in batch mode. For every .shader of the
// URP, Core and URP config packages and every probe it records the shader
// name, its import errors, whether the editor's graphics device supports it,
// its properties (name, display name, type, flags, attributes, defaults) and
// its SubShaders (tags, LOD) and passes (name, LightMode). Unity lists the
// SubShaders of the Fallback chain after the shader's own, and shows its error
// shader's for a shader none of whose SubShaders it supports. The result goes
// to OracleOutput/shaderlab.json.

using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Rendering;
using UnityEngine;
using UnityEngine.Rendering;

public static class ShaderLabOracle
{
    static readonly string[] Folders =
    {
        "Packages/com.unity.render-pipelines.universal",
        "Packages/com.unity.render-pipelines.core",
        "Packages/com.unity.render-pipelines.universal-config",
        "Assets/ShaderLabCheck",
    };

    // The SubShader tags the packages use; Unity has no API that lists a SubShader's tags.
    static readonly string[] SubShaderTags =
    {
        "RenderPipeline", "RenderType", "Queue", "UniversalMaterialType", "IgnoreProjector",
        "DisableBatching", "PreviewType", "ShaderModel", "TerrainCompatible", "CanUseSpriteAtlas",
    };

    [Serializable]
    class Property
    {
        public string name;
        public string displayName;
        public string type;
        public string[] flags;
        public string[] attributes;
        public float defaultFloat;
        public int defaultInt;
        public float[] defaultVector;
        public float[] range;
        public string textureDimension;
        public string textureDefault;
    }

    [Serializable]
    class Tag
    {
        public string key;
        public string value;
    }

    [Serializable]
    class Pass
    {
        public string name;
        public string lightMode;
    }

    [Serializable]
    class SubShader
    {
        public int lod;
        public List<Tag> tags = new List<Tag>();
        public List<Pass> passes = new List<Pass>();
    }

    [Serializable]
    class Entry
    {
        public string path;
        public string name;
        public bool supported;
        public List<string> errors = new List<string>();
        public List<Property> properties = new List<Property>();
        public List<SubShader> subShaders = new List<SubShader>();
    }

    [Serializable]
    class Report
    {
        public string unityVersion;
        public List<Entry> shaders = new List<Entry>();
    }

    public static void Run()
    {
        AssetDatabase.Refresh(ImportAssetOptions.ForceUpdate);
        var report = new Report { unityVersion = Application.unityVersion };
        var folders = Folders.Where(AssetDatabase.IsValidFolder).ToArray();
        var paths = AssetDatabase.FindAssets("t:Shader", folders)
            .Select(AssetDatabase.GUIDToAssetPath)
            .Where(path => path.EndsWith(".shader", StringComparison.Ordinal))
            .Distinct()
            .OrderBy(path => path, StringComparer.Ordinal);
        foreach (var path in paths)
        {
            var shader = AssetDatabase.LoadAssetAtPath<Shader>(path);
            if (shader == null) continue;
            report.shaders.Add(Export(path, shader));
        }
        Directory.CreateDirectory("OracleOutput");
        File.WriteAllText(Path.Combine("OracleOutput", "shaderlab.json"), JsonUtility.ToJson(report, true));
        Debug.Log($"[ShaderLabOracle] {report.shaders.Count} shaders");
    }

    static Entry Export(string path, Shader shader)
    {
        var entry = new Entry { path = path, name = shader.name, supported = shader.isSupported };
        foreach (var message in ShaderUtil.GetShaderMessages(shader))
        {
            if (message.severity == ShaderCompilerMessageSeverity.Error) entry.errors.Add($"{message.line}: {message.message}");
        }
        for (var i = 0; i < shader.GetPropertyCount(); i++) entry.properties.Add(ExportProperty(shader, i));
        var data = ShaderUtil.GetShaderData(shader);
        for (var s = 0; s < data.SubshaderCount; s++)
        {
            var sub = data.GetSubshader(s);
            var subEntry = new SubShader { lod = sub.LevelOfDetail };
            foreach (var key in SubShaderTags)
            {
                var value = sub.FindTagValue(new ShaderTagId(key)).name;
                if (!string.IsNullOrEmpty(value)) subEntry.tags.Add(new Tag { key = key, value = value });
            }
            for (var p = 0; p < sub.PassCount; p++)
            {
                var pass = sub.GetPass(p);
                subEntry.passes.Add(new Pass { name = pass.Name, lightMode = pass.FindTagValue(new ShaderTagId("LightMode")).name });
            }
            entry.subShaders.Add(subEntry);
        }
        return entry;
    }

    static Property ExportProperty(Shader shader, int i)
    {
        var type = shader.GetPropertyType(i);
        var flags = shader.GetPropertyFlags(i);
        var property = new Property
        {
            name = shader.GetPropertyName(i),
            displayName = shader.GetPropertyDescription(i),
            type = type.ToString(),
            flags = Enum.GetValues(typeof(ShaderPropertyFlags)).Cast<ShaderPropertyFlags>()
                .Where(flag => flag != ShaderPropertyFlags.None && (flags & flag) == flag)
                .Select(flag => flag.ToString())
                .ToArray(),
            attributes = shader.GetPropertyAttributes(i),
        };
        switch (type)
        {
            case ShaderPropertyType.Float:
                property.defaultFloat = shader.GetPropertyDefaultFloatValue(i);
                break;
            case ShaderPropertyType.Range:
                property.defaultFloat = shader.GetPropertyDefaultFloatValue(i);
                var limits = shader.GetPropertyRangeLimits(i);
                property.range = new[] { limits.x, limits.y };
                break;
            case ShaderPropertyType.Int:
                property.defaultInt = shader.GetPropertyDefaultIntValue(i);
                break;
            case ShaderPropertyType.Color:
            case ShaderPropertyType.Vector:
                var v = shader.GetPropertyDefaultVectorValue(i);
                property.defaultVector = new[] { v.x, v.y, v.z, v.w };
                break;
            case ShaderPropertyType.Texture:
                property.textureDimension = shader.GetPropertyTextureDimension(i).ToString();
                property.textureDefault = shader.GetPropertyTextureDefaultName(i);
                break;
        }
        return property;
    }
}
