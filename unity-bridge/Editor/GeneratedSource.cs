using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

namespace Clerin.ShaderIntelliSense
{
    /// <summary>The code Unity made of a shader that has none in its own file, such as a Shader Graph.</summary>
    [Serializable]
    internal sealed class GeneratedSource : Result
    {
        [Serializable]
        public class Property
        {
            /// <summary>In ShaderLab, as the default is.</summary>
            public string name, label, type, value;
            public string[] attributes;
        }

        [Serializable]
        public class Tag
        {
            public string name, value;
        }

        [Serializable]
        public class SubShader
        {
            public Tag[] tags;
            public Pass[] passes;
        }

        [Serializable]
        public class Pass
        {
            public string name, source;
            public Tag[] tags;
        }

        /// <summary>Unity gives the value of a tag it is asked for, not the list.</summary>
        static readonly string[] SubShaderTags = { "RenderPipeline", "RenderType", "Queue", "UniversalMaterialType", "ShaderGraphShader", "ShaderGraphTargetId" };
        static readonly string[] PassTags = { "LightMode" };

        public string name;
        public Property[] properties;
        public SubShader[] subShaders;

        public static Result Read(Request request)
        {
            var shader = AssetDatabase.LoadAssetAtPath<Shader>(request.asset);
            if (!shader) return new Result { error = "missing" };
            var data = ShaderUtil.GetShaderData(shader);
            return new GeneratedSource
            {
                name = shader.name,
                properties = Enumerable.Range(0, shader.GetPropertyCount()).Select(index => PropertyOf(shader, index)).ToArray(),
                subShaders = Enumerable.Range(0, data.SubshaderCount).Select(index => SubShaderOf(data.GetSubshader(index))).ToArray(),
            };
        }

        static SubShader SubShaderOf(ShaderData.Subshader subShader) => new()
        {
            tags = Tags(SubShaderTags, subShader.FindTagValue),
            passes = Enumerable.Range(0, subShader.PassCount).Select(subShader.GetPass)
                .Select(pass => new Pass { name = pass.Name.StartsWith("<Unnamed Pass") ? "" : pass.Name, tags = Tags(PassTags, pass.FindTagValue), source = pass.SourceCode ?? "" }).ToArray(),
        };

        static Tag[] Tags(IEnumerable<string> names, Func<ShaderTagId, ShaderTagId> valueOf) =>
            names.Select(name => new Tag { name = name, value = valueOf(new ShaderTagId(name)).name }).Where(tag => !string.IsNullOrEmpty(tag.value)).ToArray();

        static Property PropertyOf(Shader shader, int index)
        {
            var (type, value) = Default(shader, index);
            return new Property
            {
                name = shader.GetPropertyName(index), label = shader.GetPropertyDescription(index), type = type, value = value,
                attributes = Flags(shader.GetPropertyFlags(index)).Concat(shader.GetPropertyAttributes(index)).Distinct().ToArray(),
            };
        }

        /// <summary>Unity keeps the attributes it knows itself apart from the others.</summary>
        static IEnumerable<string> Flags(ShaderPropertyFlags flags) =>
            new[] { ShaderPropertyFlags.HideInInspector, ShaderPropertyFlags.PerRendererData, ShaderPropertyFlags.NoScaleOffset, ShaderPropertyFlags.Normal,
                ShaderPropertyFlags.HDR, ShaderPropertyFlags.Gamma, ShaderPropertyFlags.MainTexture, ShaderPropertyFlags.MainColor }
                .Where(flag => (flags & flag) != 0).Select(flag => flag.ToString());

        static (string type, string value) Default(Shader shader, int index)
        {
            switch (shader.GetPropertyType(index))
            {
                case ShaderPropertyType.Color:
                    return ("Color", Vector(shader.GetPropertyDefaultVectorValue(index)));
                case ShaderPropertyType.Vector:
                    return ("Vector", Vector(shader.GetPropertyDefaultVectorValue(index)));
                case ShaderPropertyType.Range:
                    var limits = shader.GetPropertyRangeLimits(index);
                    return ($"Range({Number(limits.x)}, {Number(limits.y)})", Number(shader.GetPropertyDefaultFloatValue(index)));
                case ShaderPropertyType.Int:
                    return ("Integer", shader.GetPropertyDefaultIntValue(index).ToString(CultureInfo.InvariantCulture));
                case ShaderPropertyType.Texture:
                    return (Dimension(shader.GetPropertyTextureDimension(index)), $"\"{shader.GetPropertyTextureDefaultName(index)}\" {{}}");
                default:
                    return ("Float", Number(shader.GetPropertyDefaultFloatValue(index)));
            }
        }

        static string Dimension(TextureDimension dimension) => dimension switch
        {
            TextureDimension.Tex3D => "3D",
            TextureDimension.Cube => "Cube",
            TextureDimension.Tex2DArray => "2DArray",
            TextureDimension.CubeArray => "CubeArray",
            _ => "2D",
        };

        static string Vector(Vector4 value) => $"({Number(value.x)}, {Number(value.y)}, {Number(value.z)}, {Number(value.w)})";
        static string Number(float value) => value.ToString("R", CultureInfo.InvariantCulture);
    }
}
