// What Unity's compilers say to compute and ray tracing shaders that
// tools/oracle/programs-oracle.mjs writes to Assets/Programs. The graphics API
// is the one this editor runs with (-force-d3d11, -force-d3d12): Unity compiles
// a kernel for that one, and only when something asks for the kernel.

using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

public static class ProgramsOracle
{
    [Serializable] public class Kernel { public string name; public int threads; }
    [Serializable] public class Program { public string file; public Kernel[] kernels; public string[] errors; }
    [Serializable] public class Answers { public string unityVersion; public string api; public List<Program> programs = new(); }

    public static void Run()
    {
        var answers = new Answers { unityVersion = Application.unityVersion, api = SystemInfo.graphicsDeviceType.ToString() };
        foreach (var path in Directory.GetFiles("Assets/Programs").Where(path => !path.EndsWith(".meta") && !path.EndsWith(".hlsl")).OrderBy(path => path))
        {
            var asset = AssetDatabase.LoadMainAssetAtPath(path.Replace('\\', '/'));
            var program = new Program { file = Path.GetFileName(path), kernels = new Kernel[0] };
            if (asset is ComputeShader compute)
            {
                program.kernels = File.ReadLines(path).Where(line => line.StartsWith("#pragma kernel ")).Select(line => line.Split(' ')[2]).Distinct()
                    .Where(compute.HasKernel).Select(name => new Kernel { name = name, threads = Threads(compute, name) }).ToArray();
                program.errors = Errors(ShaderUtil.GetComputeShaderMessages(compute));
            }
            else program.errors = asset is RayTracingShader rays ? Errors(ShaderUtil.GetRayTracingShaderMessages(rays)) : new[] { "not imported" };
            answers.programs.Add(program);
        }
        Directory.CreateDirectory("OracleOutput");
        File.WriteAllText("OracleOutput/programs.json", JsonUtility.ToJson(answers));
    }

    // Compiles the kernel. 0: it does not compile.
    static int Threads(ComputeShader compute, string name)
    {
        try
        {
            compute.GetKernelThreadGroupSizes(compute.FindKernel(name), out var x, out _, out _);
            return (int)x;
        }
        catch (Exception)
        {
            return 0;
        }
    }

    static string[] Errors(ShaderMessage[] messages) =>
        messages.Where(message => message.severity == UnityEditor.Rendering.ShaderCompilerMessageSeverity.Error).Select(message => message.message).ToArray();
}
