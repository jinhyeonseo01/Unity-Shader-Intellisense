using System;
using System.Linq;
using UnityEditor;
using UnityEditor.Rendering;
using UnityEngine.Rendering;

namespace Clerin.ShaderIntelliSense
{
    /// <summary>A stage of a pass as Unity's compiler made it.</summary>
    [Serializable]
    internal sealed class CompiledVariant : Result
    {
        [Serializable]
        public class ConstantBuffer
        {
            public string name;
            public int size;
            public Constant[] constants;
        }

        [Serializable]
        public class Constant
        {
            /// <summary>In HLSL, and how many of them: 0 when it is no array.</summary>
            public string type, name;
            public int offset, count;
        }

        [Serializable]
        public class Binding
        {
            public string kind, name;
            /// <summary>-1 for none, and where the platform has other places than these numbers.</summary>
            public int slot, sampler;
            public bool writable;
        }

        public bool success;
        /// <summary>In bytes. 0 where Unity compiles all stages with the vertex stage.</summary>
        public int size;
        public ConstantBuffer[] constantBuffers;
        public Binding[] bindings;
        /// <summary>Of this stage. The shader's own list has a mistake once, whatever stages have it.</summary>
        public CompileMessages.Message[] messages;

        public static Result Compile(Request request)
        {
            var refusal = Variant.Find(request, out var variant);
            if (refusal != null) return new Result { error = refusal };
            var made = variant.Pass.CompileVariant(variant.Stage, variant.Keywords, variant.Platform, variant.Target);
            CompileMessages.Compiled();
            return new CompiledVariant
            {
                success = made.Success,
                size = made.ShaderData?.Length ?? 0,
                constantBuffers = (made.ConstantBuffers ?? Array.Empty<ShaderData.ConstantBufferInfo>()).Select(buffer => new ConstantBuffer
                {
                    name = buffer.Name, size = buffer.Size,
                    constants = buffer.Fields.OrderBy(field => field.Index).Select(field => new Constant { type = TypeOf(field), name = field.Name, offset = field.Index, count = field.ArraySize }).ToArray(),
                }).ToArray(),
                bindings = (made.ResourceBindings ?? Array.Empty<ShaderData.ResourceBindingInfo>())
                    .Select(resource => new Binding { kind = resource.Kind.ToString(), name = resource.Name, slot = Slot(resource.Index), sampler = Slot(resource.SamplerIndex), writable = resource.Writable }).ToArray(),
                messages = CompileMessages.Grouped(made.Messages ?? Array.Empty<ShaderMessage>(), request.asset),
            };
        }

        // Vulkan and WebGPU pack the set, the stage and the binding into the number.
        static int Slot(int index) => index > ushort.MaxValue ? -1 : index;

        static string TypeOf(ShaderData.ConstantInfo constant)
        {
            if (constant.ConstantType == ShaderConstantType.Struct) return "struct";
            var name = constant.DataType.ToString().ToLowerInvariant();
            return constant.ConstantType == ShaderConstantType.Matrix ? $"{name}{constant.Rows}x{constant.Columns}" : constant.Columns > 1 ? $"{name}{constant.Columns}" : name;
        }
    }
}
