// Compiles the file templates with the installed Unity and its URP.
//
// tools/oracle/compile-templates.mjs writes every template into Assets/TemplateCheck
// and runs this in batch mode. Every pass of every .shader there is compiled for D3D,
// vertex and fragment, once with the variant Unity builds with no keyword enabled and
// once with each keyword the pass declares enabled on its own, so code behind a
// keyword is compiled too. An error fails, and so does a warning that names something
// deprecated (a URP header that only warns and forwards to its *.deprecated.hlsl), so a
// template keeps to the current API. Compute and ray tracing shaders have no variants to
// choose here: what Unity says when each kernel is asked for fails, or the import of a
// ray tracing shader. The result goes to
// OracleOutput/template-compile.json.

using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using UnityEditor;
using UnityEditor.Rendering;
using UnityEngine;
using UnityEngine.Rendering;

public static class TemplateCompile
{
    const string Folder = "Assets/TemplateCheck";

    [Serializable]
    class Failure
    {
        public string shader;
        public string pass;
        public string stage;
        public string[] keywords;
        public string messages;
    }

    [Serializable]
    class Report
    {
        public string unityVersion;
        public int shaders;
        public int compiled;
        public List<string> importErrors = new List<string>();
        public List<Failure> failures = new List<Failure>();
    }

    static readonly (ShaderType type, string id)[] Stages = { (ShaderType.Vertex, "vertex"), (ShaderType.Fragment, "fragment"), (ShaderType.RayTracing, "raytracing") };

    static readonly string[] Programs = { ".compute", ".raytrace", ".urtshader" };

    static bool Fails(ShaderMessage message) =>
        message.severity == ShaderCompilerMessageSeverity.Error
        || message.message.IndexOf("deprecated", StringComparison.OrdinalIgnoreCase) >= 0;

    // Unity compiles a kernel when it is first asked about, and tells of its errors only then.
    static void CompileKernels(ComputeShader compute, IEnumerable<string> lines)
    {
        foreach (var name in lines.Where(line => line.StartsWith("#pragma kernel ")).Select(line => line.Split(' ')[2]).Distinct().Where(compute.HasKernel))
        {
            try { compute.GetKernelThreadGroupSizes(compute.FindKernel(name), out _, out _, out _); }
            catch (Exception) { /* It does not compile: the messages say why. */ }
        }
    }

    public static void Run()
    {
        AssetDatabase.Refresh(ImportAssetOptions.ForceUpdate);
        var report = new Report { unityVersion = Application.unityVersion };
        foreach (var guid in AssetDatabase.FindAssets("t:Shader", new[] { Folder }))
        {
            var path = AssetDatabase.GUIDToAssetPath(guid);
            var shader = AssetDatabase.LoadAssetAtPath<Shader>(path);
            if (shader == null) continue;
            report.shaders += 1;
            foreach (var message in ShaderUtil.GetShaderMessages(shader).Where(Fails))
                report.importErrors.Add($"{path}: {message.message} ({message.file}:{message.line})");

            var data = ShaderUtil.GetShaderData(shader);
            for (int si = 0; si < data.SubshaderCount; si++)
            {
                var sub = data.GetSubshader(si);
                for (int pi = 0; pi < sub.PassCount; pi++)
                {
                    var pass = sub.GetPass(pi);
                    var id = new PassIdentifier((uint)si, (uint)pi);
                    var declared = ShaderUtil.GetPassKeywords(shader, in id).Select(k => k.name).Distinct().OrderBy(k => k, StringComparer.Ordinal);
                    var requests = new List<string[]> { new string[0] };
                    requests.AddRange(declared.Select(k => new[] { k }));
                    foreach (var requested in requests)
                    foreach (var stage in Stages.Where(stage => pass.HasShaderStage(stage.type)))
                    {
                        var keywords = VariantKeywords.For(pass, requested);
                        var result = pass.CompileVariant(stage.type, keywords, ShaderCompilerPlatform.D3D, BuildTarget.StandaloneWindows64, false);
                        report.compiled += 1;
                        var errors = (result.Messages ?? new ShaderMessage[0]).Where(Fails).ToArray();
                        if (result.Success && errors.Length == 0) continue;
                        report.failures.Add(new Failure
                        {
                            shader = path,
                            pass = string.IsNullOrEmpty(pass.Name) ? $"pass{pi}" : pass.Name,
                            stage = stage.id,
                            keywords = keywords,
                            messages = string.Join("\n", errors.Select(m => $"{m.message} ({m.file}:{m.line})")),
                        });
                    }
                }
            }
        }

        foreach (var path in Directory.GetFiles(Folder, "*", SearchOption.AllDirectories).Where(file => Programs.Contains(Path.GetExtension(file))).Select(file => file.Replace('\\', '/')))
        {
            var programs = AssetDatabase.LoadAllAssetsAtPath(path).Where(asset => asset is ComputeShader || asset is RayTracingShader).ToArray();
            if (programs.Length == 0) report.importErrors.Add($"{path}: no program");
            else report.shaders += 1;
            foreach (var program in programs)
            {
                report.compiled += 1;
                if (program is ComputeShader asked) CompileKernels(asked, File.ReadLines(path));
                var messages = program is ComputeShader compute ? ShaderUtil.GetComputeShaderMessages(compute) : ShaderUtil.GetRayTracingShaderMessages((RayTracingShader)program);
                foreach (var message in messages.Where(Fails)) report.importErrors.Add($"{path}: {message.message} ({message.file}:{message.line})");
            }
        }

        var outDir = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "OracleOutput"));
        Directory.CreateDirectory(outDir);
        File.WriteAllText(Path.Combine(outDir, "template-compile.json"), JsonUtility.ToJson(report, true), new UTF8Encoding(false));
        Debug.Log($"[TemplateCompile] {report.shaders} shaders, {report.compiled} compiles, {report.failures.Count} failed, {report.importErrors.Count} import errors");
    }
}
