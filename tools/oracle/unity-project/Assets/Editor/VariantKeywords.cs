// The keywords of the variant Unity builds for a requested keyword list.
//
// A keyword set declared without "_" (`#pragma multi_compile_fragment
// _FOG_ANALYTIC _FOG_VOLUMETRIC`) has no variant without one of its keywords:
// Unity uses the first one when none is enabled. PreprocessVariant takes the
// list as given and would preprocess a variant Unity never builds, so the
// oracles add that first keyword here, read from the pass's own source. The
// analyzer applies the same rule (effectiveKeywords in
// src/analysis-core/unit/unity-pass-unit.ts). The keywords belong to the
// variant, not to a stage: a set declared for one stage (`_fragment`) is added
// for every stage, as Unity defines a requested keyword in every stage.

using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;
using UnityEditor;

public static class VariantKeywords
{
    // multi_compile / shader_feature with optional _local and stage suffixes;
    // shortcut pragmas (multi_compile_fog, multi_compile_instancing ...) do not match.
    static readonly Regex KeywordPragma = new Regex(
        @"^[ \t]*#[ \t]*pragma[ \t]+(multi_compile|shader_feature)(_local)?(_vertex|_fragment|_hull|_domain|_geometry|_raytracing)?[ \t]+([^\r\n]*)",
        RegexOptions.Multiline);

    public static string[] For(ShaderData.Pass pass, string[] requested)
    {
        var keywords = new List<string>(requested);
        foreach (Match match in KeywordPragma.Matches(pass.SourceCode ?? ""))
        {
            var text = match.Groups[4].Value;
            var comment = text.IndexOf("//");
            if (comment >= 0) text = text.Substring(0, comment);
            var options = text.Split(new[] { ' ', '\t' }, System.StringSplitOptions.RemoveEmptyEntries);
            // `shader_feature A` is `shader_feature _ A`; "_" or "__" first means a variant without any.
            if (options.Length == 0 || options[0].Trim('_').Length == 0) continue;
            if (match.Groups[1].Value == "shader_feature" && options.Length == 1) continue;
            if (options.Any(keywords.Contains)) continue;
            keywords.Add(options[0]);
        }
        return keywords.ToArray();
    }
}
