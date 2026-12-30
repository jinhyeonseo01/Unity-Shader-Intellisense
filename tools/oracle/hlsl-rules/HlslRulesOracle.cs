// What Unity's shader compilers say to each case of cases.json: FXC for
// Direct3D 11, DXC for Direct3D 12 (the case's shader has `#pragma use_dxc`).
// tools/oracle/hlsl-rules-oracle.mjs writes the cases and runs this.

using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Rendering;
using UnityEngine;
using UnityEngine.Rendering;

public static class HlslRulesOracle
{
    [Serializable] public class Case { public int shader; public int pass; public bool dxc; public bool vertex; public string[] errors; public string[] warnings; }
    [Serializable] public class Cases { public string unityVersion; public Case[] cases; }

    public static void Run()
    {
        var cases = JsonUtility.FromJson<Cases>(File.ReadAllText("cases.json"));
        cases.unityVersion = Application.unityVersion;
        foreach (var item in cases.cases)
        {
            var shader = AssetDatabase.LoadAssetAtPath<Shader>($"Assets/Cases/C{item.shader}.shader");
            var pass = ShaderUtil.GetShaderData(shader).GetSubshader(0).GetPass(item.pass);
            var platform = item.dxc ? ShaderCompilerPlatform.D3D12 : ShaderCompilerPlatform.D3D;
            var stages = item.vertex ? new[] { ShaderType.Vertex, ShaderType.Fragment } : new[] { ShaderType.Fragment };
            var answers = stages.Select(stage => pass.CompileVariant(stage, new string[0], platform, BuildTarget.StandaloneWindows64)).ToArray();
            var messages = answers.SelectMany(answer => answer.Messages).ToArray();
            string[] Of(ShaderCompilerMessageSeverity severity) => messages.Where(message => message.severity == severity).Select(message => message.message).Distinct().ToArray();
            item.errors = Of(ShaderCompilerMessageSeverity.Error);
            item.warnings = Of(ShaderCompilerMessageSeverity.Warning);
            if (item.errors.Length == 0 && answers.Any(answer => !answer.Success)) item.errors = new[] { "failed without a message" };
        }
        Directory.CreateDirectory("OracleOutput");
        File.WriteAllText("OracleOutput/rules.json", JsonUtility.ToJson(cases));
    }
}
