import { test } from "node:test";
import assert from "node:assert/strict";
import { SourceFile } from "../src/text/source-file";
import { fileTokens, lex } from "../src/lexer/lexer";
import { evaluateExpression } from "../src/preprocess/expr-eval";
import { formatMessage } from "../src/text/message";
import { preprocess, type PreprocessResult } from "../src/preprocess/preprocessor";
import { createIncludeResolver, fileIdRoot, isPackageFileId } from "../src/preprocess/include-resolver";
import { bindMacros } from "../src/bind/binder";

function run(files: Record<string, string>, root: string, predefined: Record<string, string> = {}): PreprocessResult {
  const sources = new Map(Object.entries(files).map(([id, text]) => [id, new SourceFile(id, text)]));
  return preprocess({
    segments: [{ file: sources.get(root)! }],
    predefined,
    resolveInclude: (literal) => (sources.has(literal) ? literal : null),
    loadFile: (id) => sources.get(id) ?? null,
  });
}

const outText = (r: PreprocessResult) => r.tokens.map((t) => t.text).join(" ");
const evidence = (r: PreprocessResult, fileId: string) => [...(r.evidenceLines.get(fileId) ?? [])].sort((a, b) => a - b);

test("lexer: numbers, punctuators, comments, splices", () => {
  const tokens = lex(new SourceFile("a", "float4 x = 1.5e-3h + 0x1Fu; // c\n/* b */ a<<=b\\\nc"));
  assert.deepEqual(tokens.map((t) => t.text), ["float4", "x", "=", "1.5e-3h", "+", "0x1Fu", ";", "a", "<<=", "bc"]);
  assert.equal(tokens[7].atLineStart, true);
});

test("a byte order mark at the start of the file is skipped", () => {
  const file = new SourceFile("a", "﻿#define X 1\nint y = X;");
  const tokens = lex(file);
  assert.deepEqual(tokens.slice(0, 2).map((t) => [t.text, t.start, t.atLineStart]), [["#", 1, true], ["define", 2, false]]);
  assert.equal(outText(run({ "a.hlsl": file.text }, "a.hlsl")), "int y = 1 ;"); // the directive still starts its line
});

test("file tokens are lexed once per file object and range", () => {
  const text = "Shader \"x\" {\nHLSLPROGRAM\n#define A 1\nint a = A;\nENDHLSL\n}";
  const file = new SourceFile("a.shader", text);
  const start = text.indexOf("#define");
  const end = text.indexOf("ENDHLSL");
  assert.equal(fileTokens(file), fileTokens(file, 0, text.length));
  assert.equal(fileTokens(file, start, end), fileTokens(file, start, end));
  assert.deepEqual(fileTokens(file, start, end), lex(file, { start, end }));
  assert.notEqual(fileTokens(file, start, end), fileTokens(file));
  // An edit is a new SourceFile, so equal text never reuses another file's tokens.
  assert.notEqual(fileTokens(new SourceFile("a.shader", text)), fileTokens(file));
});

test("preprocessing the same files again gives the same result", () => {
  const sources = new Map([
    ["main.hlsl", new SourceFile("main.hlsl", "#include \"lib.hlsl\"\n#define TWICE(x) ((x) + (x))\nfloat f = TWICE(ONE);")],
    ["lib.hlsl", new SourceFile("lib.hlsl", "#pragma once\n#define ONE 1.0\nfloat g = ONE;")],
  ]);
  const once = () => preprocess({
    segments: [{ file: sources.get("main.hlsl")! }],
    resolveInclude: (literal) => (sources.has(literal) ? literal : null),
    loadFile: (id) => sources.get(id) ?? null,
  });
  const first = once();
  const second = once();
  assert.equal(outText(first), "float g = 1.0 ; float f = ( ( 1.0 ) + ( 1.0 ) ) ;");
  assert.deepEqual(second.tokens, first.tokens);
});

test("expr: precedence, ternary, comparisons", () => {
  const ev = (src: string) => {
    const r = evaluateExpression(lex(new SourceFile("e", src)));
    return r.ok ? r.value : `err:${formatMessage(r.error)}`;
  };
  assert.equal(ev("1 + 2 * 3 == 7"), 1);
  assert.equal(ev("(45 >= 35) && !0"), 1);
  assert.equal(ev("0 ? 1 : 2"), 2);
  assert.equal(ev("UNDEFINED_NAME"), 0);
  assert.equal(ev("1 / 0"), "err:division by zero");
});

test("#if uses macro values, not just definedness (REAL_IS_HALF)", () => {
  const r = run({
    "c.hlsl": [
      "#if defined(SHADER_API_MOBILE)", // 1
      "#define HAS_HALF 1",
      "#else",
      "#define HAS_HALF 0", // 4
      "#endif",
      "#define PREFER_HALF 1",
      "#if HAS_HALF && PREFER_HALF", // 7
      "#define REAL_IS_HALF 1",
      "#else",
      "#define REAL_IS_HALF 0",
      "#endif",
      "#if REAL_IS_HALF", // 12
      "half x;",
      "#else",
      "float x;", // 15
      "#endif",
    ].join("\n"),
  }, "c.hlsl");
  assert.equal(outText(r), "float x ;");
  assert.deepEqual(evidence(r, "c.hlsl"), [15]);
  const mobile = run({ "c.hlsl": "#if defined(SHADER_API_MOBILE)\n#define H 1\n#else\n#define H 0\n#endif\n#if H\nhalf x;\n#endif\n" }, "c.hlsl", { SHADER_API_MOBILE: "1" });
  assert.equal(outText(mobile), "half x ;");
});

test("function-like macros: args, stringify, paste, variadic", () => {
  const r = run({
    "m.hlsl": [
      "#define TEXTURE2D(name) Texture2D name",
      "#define CAT(a, b) a ## b",
      "#define STR(x) #x",
      "#define VA(fmt, ...) f(fmt, __VA_ARGS__)",
      "TEXTURE2D(_BaseMap);",
      "CAT(sampler, _BaseMap);",
      "STR(a + b)",
      "VA(1, 2, 3)",
    ].join("\n"),
  }, "m.hlsl");
  assert.equal(outText(r), 'Texture2D _BaseMap ; sampler_BaseMap ; "a + b" f ( 1 , 2 , 3 )');
  // expansion tokens are attributed to the invocation line
  assert.deepEqual(evidence(r, "m.hlsl"), [5, 6, 7, 8]);
});

test("operands of # and ## are expanded first, as FXC does", () => {
  // Expected text is FXC's `-P` output for the same source.
  const r = run({
    "m.hlsl": [
      "#define TWO 2",
      "#define STR(x) #x",
      "#define CAT(a, b) a ## b",
      "#define CAT3(a, b, c) a ## b ## c",
      "#define GBUFFER_IDX_AFTER(i) (i + 1)",
      "#define NEXT_3 4",
      "#define IDX(i) NEXT_##i",
      "#define TARGET(idx) SV_Target##idx",
      "STR(TWO)",
      "CAT(TWO, TWO)",
      "CAT3(p, TWO, q)",
      "float depth : TARGET(IDX(3));",
    ].join("\n"),
  }, "m.hlsl");
  assert.equal(outText(r), '"2" 22 p2q float depth : SV_Target4 ;');
});

test("recursive macros terminate (hide sets)", () => {
  const r = run({ "r.hlsl": "#define foo foo + 1\n#define A B\n#define B A\nfoo A\n" }, "r.hlsl");
  assert.equal(outText(r), "foo + 1 A");
});

test("defined() produced by macro expansion", () => {
  const r = run({ "d.hlsl": "#define WANT defined(X) || defined(Y)\n#define Y\n#if WANT\nok\n#endif\n" }, "d.hlsl");
  assert.equal(outText(r), "ok");
});

test("multi-line macro invocation is evidenced on the invocation line only", () => {
  const r = run({ "l.hlsl": "#define F(a, b) a + b\nF(1,\n  2);\n" }, "l.hlsl");
  assert.equal(outText(r), "1 + 2 ;");
  assert.deepEqual(evidence(r, "l.hlsl"), [2, 3]); // ';' is written on line 3
});

test("includes, include guards, inactive ranges", () => {
  const r = run({
    "root.hlsl": '#include "inc.hlsl"\n#include "inc.hlsl"\n#ifdef INC\nafter\n#endif\n#if 0\nskip1\nskip2\n#elif 1\nkept\n#endif\n',
    "inc.hlsl": "#ifndef INC\n#define INC\nint inc;\n#endif\n",
  }, "root.hlsl");
  assert.equal(outText(r), "int inc ; after kept");
  assert.deepEqual(r.includes.map((i) => [i.targetFileId, i.skippedByGuard]), [["inc.hlsl", false], ["inc.hlsl", true]]);
  assert.deepEqual(r.inactiveRanges.get("root.hlsl"), [{ startLine: 7, endLine: 8 }]);
  assert.equal(r.inactiveRanges.get("inc.hlsl"), undefined);
});

test("macro definitions and uses are recorded with locations", () => {
  const r = run({ "u.hlsl": "#define K 1\n#ifdef K\nK\n#endif\n" }, "u.hlsl");
  assert.equal(r.macroDefinitions.length, 1);
  assert.deepEqual(r.macroUses.map((u) => [u.name, u.inDirective, !!u.definition]), [["K", true, true], ["K", false, true]]);
});

// Names in a replacement list are linked whether or not the body is expanded
// (D3D11.hlsl:122 `SAMPLE_TEXTURE2D` -> `PLATFORM_SAMPLE_TEXTURE2D`: URP's
// Core.hlsl redefines `SAMPLE_TEXTURE2D`, so that body is never expanded in a
// URP pass). An expansion still decides the link of a body it reaches.
test("macro names in #define bodies are linked, expanded or not", () => {
  const text = [
    "#define PLATFORM_SAMPLE(t, s, uv) t.Sample(s, uv)", // 1
    "#define SAMPLE(t, s, uv) PLATFORM_SAMPLE(t, s, uv)", // 2: never expanded (redefined below)
    "#undef SAMPLE",
    "#define SAMPLE(t, s, uv) PLATFORM_SAMPLE(t, s, uv * 2)", // 4
    "#define USE_LATER(x) LATER(x) ## _suffix #x", // 5: LATER is defined on line 6
    "#define LATER(x) (x)", // 6
    "#define A 1", // 7
    "#define B A", // 8: expanded below after A is redefined
    "#undef A",
    "#define A 2", // 10
    "float4 f() { return SAMPLE(tex, smp, 0) + B; }",
  ].join("\n");
  const r = run({ "u.hlsl": text }, "u.hlsl");
  const file = new SourceFile("u.hlsl", text);
  const macros = bindMacros(r);
  const at = (o: { location: { start: number } }) => file.positionOf(o.location.start);
  const rows = macros.occurrences
    .filter((o) => o.role === "use")
    .map((o) => `${at(o).line}:${at(o).col} ${o.symbolId && file.positionOf(macros.symbols.get(o.symbolId)!.location.start).line}`)
    .sort();
  assert.deepEqual(rows, [
    "11:21 4", // the SAMPLE call: the definition on line 4
    "11:43 8", // the B use
    "2:26 1", // a body never expanded: linked when its #define was read
    "4:26 1",
    "5:22 6", // a macro defined later in the unit (`_suffix` after `##` is not linked)
    "8:11 10", // expanded after A was redefined: the expansion's link (line 10), not line 7
  ].sort());
});

test("built-in CGIncludes resolve through <BUILTIN> and are expanded", () => {
  const sources: Record<string, string> = {
    "Packages/com.unity.render-pipelines.universal/Shaders/Fallback.shader.hlsl": '#include "UnityCG.cginc"\nfloat4 f() { return UnityObjectToClipPos(0); }\n',
    "<BUILTIN>/UnityCG.cginc": "#define UNITY_CG_INCLUDED\nfloat4 UnityObjectToClipPos(float3 p) { return 0; }\n",
  };
  const load = (id: string) => (id in sources ? new SourceFile(id, sources[id]) : null);
  const r = preprocess({
    segments: [{ file: load("Packages/com.unity.render-pipelines.universal/Shaders/Fallback.shader.hlsl")! }],
    resolveInclude: createIncludeResolver({ exists: (id) => id in sources }),
    loadFile: load,
  });
  assert.deepEqual(r.includes.map((i) => i.targetFileId), ["<BUILTIN>/UnityCG.cginc"]);
  assert.equal(r.files.has("<BUILTIN>/UnityCG.cginc"), true);
  assert.equal(r.finalMacros.has("UNITY_CG_INCLUDED"), true);
  assert.equal(r.diagnostics.length, 0);
});

test("a CGPROGRAM pass gets Unity's implicit CGIncludes; an HLSLPROGRAM pass does not", async () => {
  const { preprocessUnityPass } = await import("../src/unit/unity-pass-unit");
  const shader = (block: string) => `Shader "X" { SubShader { Pass {\n${block}PROGRAM\nfixed4 c;\nEND${block}\n} } }\n`;
  const sources: Record<string, string> = {
    "Packages/com.unity.render-pipelines.universal/Cg.shader": shader("CG"),
    "Packages/com.unity.render-pipelines.universal/Hlsl.shader": shader("HLSL"),
    "<BUILTIN>/HLSLSupport.cginc": "#define fixed4 half4\n",
    "<BUILTIN>/UnityShaderVariables.cginc": "float4 _Time;\n",
    "<BUILTIN>/UnityShaderUtilities.cginc": '#include "UnityShaderVariables.cginc"\n',
  };
  const load = (id: string) => (id in sources ? new SourceFile(id, sources[id]) : null);
  const run = (fileId: string) => preprocessUnityPass({
    file: load(fileId)!, subShaderIndex: 0, passIndex: 0, platform: "d3d", stage: "fragment", keywords: [],
    resolveInclude: createIncludeResolver({ exists: (id) => id in sources }), loadFile: load,
  })!.result;
  const cg = run("Packages/com.unity.render-pipelines.universal/Cg.shader");
  assert.deepEqual(cg.includes.map((i) => i.targetFileId), ["<BUILTIN>/HLSLSupport.cginc", "<BUILTIN>/UnityShaderVariables.cginc", "<BUILTIN>/UnityShaderUtilities.cginc", "<BUILTIN>/UnityShaderVariables.cginc"]);
  assert.match(outText(cg), /float4 _Time ; half4 c ;$/);
  const hlsl = run("Packages/com.unity.render-pipelines.universal/Hlsl.shader");
  assert.deepEqual(hlsl.includes, []);
  assert.match(outText(hlsl), /fixed4 c ;$/);
});

test("a .cginc analyzed alone gets the CGPROGRAM prologue; other files do not", async () => {
  const { standaloneSegments } = await import("../src/unit/unity-pass-unit");
  const sources: Record<string, string> = {
    "<BUILTIN>/UnityCG.cginc": "fixed4 c;\n",
    "Packages/com.unity.render-pipelines.universal/A.hlsl": "fixed4 c;\n",
    "<BUILTIN>/HLSLSupport.cginc": "#define fixed4 half4\n",
    "<BUILTIN>/UnityShaderVariables.cginc": "float4 _Time;\n",
    "<BUILTIN>/UnityShaderUtilities.cginc": "",
  };
  const load = (id: string) => (id in sources ? new SourceFile(id, sources[id]) : null);
  const run = (fileId: string) => preprocess({
    segments: standaloneSegments(load(fileId)!),
    resolveInclude: createIncludeResolver({ exists: (id) => id in sources }),
    loadFile: load,
  });
  const cginc = run("<BUILTIN>/UnityCG.cginc");
  assert.deepEqual(cginc.includes.map((i) => i.targetFileId), ["<BUILTIN>/HLSLSupport.cginc", "<BUILTIN>/UnityShaderVariables.cginc", "<BUILTIN>/UnityShaderUtilities.cginc"]);
  assert.match(outText(cginc), /float4 _Time ; half4 c ;$/);
  const hlsl = run("Packages/com.unity.render-pipelines.universal/A.hlsl");
  assert.deepEqual(hlsl.includes, []);
  assert.match(outText(hlsl), /^fixed4 c ;$/);
});

test("built-in .hlsl headers are expanded: ShaderApiReflectionSupport.hlsl", () => {
  const sources: Record<string, string> = {
    "Packages/com.unity.render-pipelines.core/ShaderLibrary/ParticlesInstancing.hlsl": '#include "ShaderApiReflectionSupport.hlsl"\nUNITY_EXPORT_REFLECTION\nvoid F() {}\n',
    "<BUILTIN>/ShaderApiReflectionSupport.hlsl": "#ifndef SHADER_API_REFLECTION_SUPPORT_INCLUDED\n#define SHADER_API_REFLECTION_SUPPORT_INCLUDED\n#define UNITY_EXPORT_REFLECTION\n#endif\n",
  };
  const load = (id: string) => (id in sources ? new SourceFile(id, sources[id]) : null);
  const r = preprocess({
    segments: [{ file: load("Packages/com.unity.render-pipelines.core/ShaderLibrary/ParticlesInstancing.hlsl")! }],
    resolveInclude: createIncludeResolver({ exists: (id) => id in sources }),
    loadFile: load,
  });
  assert.deepEqual(r.includes.map((i) => i.targetFileId), ["<BUILTIN>/ShaderApiReflectionSupport.hlsl"]);
  assert.equal(outText(r), "void F ( ) { }");
});

test("names of conditions that are not evaluated", () => {
  const text = [
    "#define A 1",
    "#define B 1",
    "#if A", // 3: evaluated
    "#elif B && defined(C)", // 4: right after the taken branch: recorded as written
    "#elif D", // 5: inside the inactive range: not recorded
    "#endif",
    "#if 0",
    "#elifdef A", // 8: evaluated #elifdef: recorded
    "#endif",
    "#if 0",
    "#if E", // 11: inactive parent: not recorded
    "#endif",
    "#endif",
  ].join("\n");
  const r = run({ "a.hlsl": text }, "a.hlsl");
  const file = r.files.get("a.hlsl")!;
  const uses = r.macroUses.filter((u) => u.inDirective).map((u) => `${u.name}@${file.lineOf(u.location.start)}:${!!u.definition}`);
  assert.deepEqual(uses, ["A@3:true", "B@4:true", "C@4:false", "A@8:true"]);
});

test("dropped macro arguments: source arguments the body does not use", () => {
  const text = [
    "#define EMPTY(a)",
    "#define FIRST(a, b) a",
    "#define NONE() 1",
    "#define LOG(fmt, ...) fmt",
    "#define WRAP(x) FIRST(x, dropped_in_body)",
    "#define STR(x) #x",
    "EMPTY(gone)",
    "FIRST(kept, f(1, 2))",
    "NONE()",
    "LOG(msg, v1, v2)",
    "WRAP(w)",
    "STR(quoted)",
    "#if FIRST(1, unused_in_if)",
    "#endif",
    "FIRST(FIRST(k, inner), outer)",
  ].join("\n");
  const r = run({ "a.hlsl": text }, "a.hlsl");
  const file = r.files.get("a.hlsl")!;
  const dropped = r.droppedArgs.map((d) => `${d.macro}:${text.slice(d.start, d.end)}@${file.lineOf(d.start)}`);
  assert.deepEqual(dropped.sort(), [
    "EMPTY:gone@7",
    "FIRST:f(1, 2)@8",
    "FIRST:inner@15", // the inner call is an argument the outer call uses
    "FIRST:outer@15",
    "LOG:v1, v2@10",
  ].sort()); // not: WRAP's body (an expansion), STR (stringized), #if expressions
  assert.equal(outText(r), "kept 1 msg w \"quoted\" k");
});

test("dropped macro arguments: arguments a macro called by the body drops", () => {
  const text = [
    "#define INNER(y)",
    "#define OUTER(x) INNER(x)", // like UNITY_SETUP_INSTANCE_ID -> DEFAULT_UNITY_SETUP_INSTANCE_ID
    "#define FIRST(a, b) a",
    "#define PICK(x, y) FIRST(y, x)",
    "#define EMPTY(a)",
    "#define APPLY(m, x) m(x)",
    "#define STR(x) #x",
    "#define STR2(x) STR(x)",
    "#define CAT(a, b) a ## b",
    "#define CAT2(a, b) CAT(a, b)",
    "#define ONE 1",
    "OUTER(nested_gone)", // 12
    "PICK(p_gone, p_kept)",
    "APPLY(EMPTY, via_apply)",
    "STR2(q)",
    "CAT2(pre, post)",
    "OUTER(FIRST(f1, f2))", // 17: one span, not three
    "OUTER(ONE)",
    "FIRST(ONE, x)",
  ].join("\n");
  const r = run({ "a.hlsl": text }, "a.hlsl");
  const file = r.files.get("a.hlsl")!;
  const dropped = r.droppedArgs.map((d) => `${d.macro}:${text.slice(d.start, d.end)}@${file.lineOf(d.start)}`);
  assert.deepEqual(dropped, [
    "OUTER:nested_gone@12",
    "PICK:p_gone@13",
    "APPLY:via_apply@14", // `EMPTY` is used: it names the macro the body calls
    "OUTER:FIRST(f1, f2)@17",
    "OUTER:ONE@18",
    "FIRST:x@19",
  ]); // not: STR2 (stringized), CAT2 (pasted)
  assert.equal(outText(r), "p_kept \"q\" prepost 1");
  assert.equal(r.droppedArgs[0].definition.location.start, text.indexOf("OUTER(x)"));
});

test("a keyword declared with dynamic_branch has the runtime branching flag in every stage", async () => {
  const { preprocessUnityPass } = await import("../src/unit/unity-pass-unit");
  const id = "Assets/Flags.shader";
  // Measured with Unity 6000.7.1f1 (PreprocessVariant): dynamic_branch wins over the other pragmas of the
  // keyword, in either order, and its stage suffix does not limit where the flag is defined.
  const flags = (stage: "vertex" | "fragment", ...pragmas: string[]) => outText(preprocessUnityPass({
    file: new SourceFile(id, `Shader "X" { SubShader { Pass {
HLSLPROGRAM
${pragmas.map((pragma) => `#pragma ${pragma}`).join("\n")}
#if KEY_KEYWORD_DECLARED & KEYWORD_TYPE_FLAG_RUNTIME_BRANCHING
branching
#endif
#if KEY_KEYWORD_DECLARED & KEYWORD_TYPE_FLAG_SPECIALIZED_VARIANTS
variants
#endif
ENDHLSL
} } }
`), subShaderIndex: 0, passIndex: 0, platform: "d3d11", stage, keywords: [], resolveInclude: () => null, loadFile: () => null,
  })!.result).split(" ").filter((word) => word === "branching" || word === "variants").join(" ");
  assert.equal(flags("fragment", "multi_compile _ KEY"), "variants");
  assert.equal(flags("fragment", "shader_feature KEY"), "variants");
  for (const stage of ["vertex", "fragment"] as const) for (const pragmas of [
    ["dynamic_branch _ KEY"], ["dynamic_branch_local_fragment _ KEY"],
    ["multi_compile _ KEY", "dynamic_branch _ KEY"], ["dynamic_branch _ KEY", "shader_feature _ KEY"],
  ]) assert.equal(flags(stage, ...pragmas), "branching", `${stage}: ${pragmas.join(", ")}`);
});

test("stage-specific keyword pragmas declare `<KEYWORD>_KEYWORD_DECLARED` only in their stage", async () => {
  const { preprocessUnityPass } = await import("../src/unit/unity-pass-unit");
  const sources: Record<string, string> = {
    "Packages/com.unity.render-pipelines.universal/Stage.shader": `Shader "X" { SubShader { Pass {
HLSLPROGRAM
#pragma shader_feature_local_fragment _FRAG_ONLY
#pragma multi_compile_vertex _ _VERT_ONLY
#pragma multi_compile _ _BOTH
#pragma shader_feature_local_fragment _BOTH
#if _FRAG_ONLY_KEYWORD_DECLARED
frag_declared
#endif
#if _VERT_ONLY_KEYWORD_DECLARED
vert_declared
#endif
#if _BOTH_KEYWORD_DECLARED
both_declared
#endif
#ifdef _FRAG_ONLY
frag_on
#endif
ENDHLSL
} } }
`,
  };
  const load = (id: string) => (id in sources ? new SourceFile(id, sources[id]) : null);
  // Only the marker words (the unit also starts with Unity's generated `static const` prologue).
  const words = (platform: string, stage: "vertex" | "fragment") => outText(preprocessUnityPass({
    file: load("Packages/com.unity.render-pipelines.universal/Stage.shader")!, subShaderIndex: 0, passIndex: 0, platform, stage, keywords: ["_FRAG_ONLY"],
    resolveInclude: createIncludeResolver({ exists: (id) => id in sources }), loadFile: load,
  })!.result).split(" ").filter((w) => /^(frag|vert|both)_/.test(w)).join(" ");
  assert.equal(words("d3d11", "fragment"), "frag_declared both_declared frag_on");
  assert.equal(words("d3d11", "vertex"), "vert_declared both_declared frag_on");
  // Vulkan too: Unity's Vulkan vertex output holds both stages' programs, each by this rule.
  assert.equal(words("vulkan-android", "vertex"), "vert_declared both_declared frag_on");
});

test("with no platform given, Unity's defines are Direct3D 12's, as the Windows editor draws a new project", async () => {
  const { unityPredefines } = await import("../src/unit/unity-pass-unit");
  const defaults = unityPredefines({});
  assert.ok("SHADER_API_DX12" in defaults);
  assert.ok(!("SHADER_API_DX11" in defaults));
  assert.ok("SHADER_API_DX11" in unityPredefines({ platform: "d3d11" }));
});

test("a pass's LightMode defines UNITY_PASS_<name> for the modes Unity names", async () => {
  const { preprocessUnityPass } = await import("../src/unit/unity-pass-unit");
  const passMacro = (tags: string) => outText(preprocessUnityPass({
    file: new SourceFile("Pass.shader", `Shader "X" { SubShader { Pass { ${tags}\nHLSLPROGRAM\nmeta UNITY_PASS_META shadow UNITY_PASS_SHADOWCASTER forward UNITY_PASS_UNIVERSALFORWARD\nENDHLSL\n} } }`),
    subShaderIndex: 0, passIndex: 0, platform: "d3d11", stage: "vertex", keywords: [], resolveInclude: () => null, loadFile: () => null,
  })!.result);
  assert.match(passMacro('Tags { "LightMode" = "Meta" }'), /meta 1 shadow UNITY_PASS_SHADOWCASTER/);
  assert.match(passMacro('Tags { "LightMode" = "shadowcaster" }'), /meta UNITY_PASS_META shadow 1/);
  assert.match(passMacro('Tags { "LightMode" = "UniversalForward" }'), /meta UNITY_PASS_META shadow UNITY_PASS_SHADOWCASTER forward UNITY_PASS_UNIVERSALFORWARD/);
  assert.match(passMacro(""), /meta UNITY_PASS_META/);
});

test("pragmas in branches another platform takes count on every platform (DotsTargetProbe)", async () => {
  const { preprocessUnityPass } = await import("../src/unit/unity-pass-unit");
  const sources: Record<string, string> = {
    "Packages/com.unity.render-pipelines.universal/Union.shader": `Shader "X" { SubShader { Pass {
HLSLPROGRAM
#pragma multi_compile _ DOTS_INSTANCING_ON
#if UNITY_PLATFORM_ANDROID || UNITY_PLATFORM_UWP
#pragma target 3.5 DOTS_INSTANCING_ON
#else
#pragma target 4.5 DOTS_INSTANCING_ON
#endif
#if defined(UNITY_PLATFORM_ANDROID)
#pragma multi_compile _ KW_ANDROID
#endif
#if defined(SHADER_API_MOBILE)
#pragma multi_compile _ KW_MOBILE
#endif
#if defined(UNITY_PLATFORM_ANDROID)
#pragma use_dxc
#endif
ENDHLSL
} } }
`,
  };
  const load = (id: string) => (id in sources ? new SourceFile(id, sources[id]) : null);
  const facts = (platform: string, keywords: string[]) => preprocessUnityPass({
    file: load("Packages/com.unity.render-pipelines.universal/Union.shader")!, subShaderIndex: 0, passIndex: 0, platform, stage: "fragment", keywords,
    resolveInclude: createIncludeResolver({ exists: (id) => id in sources }), loadFile: load,
  })!.facts;
  // The 4.5 branch is taken on other platforms, so DOTS gives 4.5 on Android too (measured).
  assert.equal(facts("vulkan-android", ["DOTS_INSTANCING_ON"]).shaderTarget, 45);
  assert.equal(facts("d3d11", ["DOTS_INSTANCING_ON"]).shaderTarget, 45);
  assert.equal(facts("d3d11", []).shaderTarget, 25);
  // A keyword declared under an Android-only branch is declared on d3d11; SHADER_API_MOBILE is hidden from the scan.
  const d3d = facts("d3d11", []);
  assert.ok(d3d.declaredKeywords.has("KW_ANDROID"));
  assert.ok(!d3d.declaredKeywords.has("KW_MOBILE"));
  // Only targets and keyword declarations come from other platforms' branches.
  assert.deepEqual(d3d.pragmaDefines, {});
});

test("a group with no requested keyword gets its first option, as Unity picks a variant", async () => {
  const { preprocessUnityPass } = await import("../src/unit/unity-pass-unit");
  const sources: Record<string, string> = {
    "Packages/com.unity.render-pipelines.universal/Default.shader": `Shader "X" { SubShader { Pass {
HLSLPROGRAM
#pragma multi_compile _POINT _SPOT
#pragma multi_compile _ _OFF_FIRST
#pragma multi_compile ALWAYS_ON
#pragma shader_feature_local FEATURE
#pragma shader_feature_local GEOM_A GEOM_B
#pragma dynamic_branch DYN_A DYN_B
#ifdef _POINT
point
#endif
#ifdef _SPOT
spot
#endif
#ifdef _OFF_FIRST
off_first
#endif
#ifdef ALWAYS_ON
always
#endif
#ifdef FEATURE
feature
#endif
#ifdef GEOM_A
geom_a
#endif
#ifdef GEOM_B
geom_b
#endif
#ifdef DYN_A
dyn_a
#endif
ENDHLSL
} } }
`,
  };
  const load = (id: string) => (id in sources ? new SourceFile(id, sources[id]) : null);
  const words = (keywords: string[]) => outText(preprocessUnityPass({
    file: load("Packages/com.unity.render-pipelines.universal/Default.shader")!, subShaderIndex: 0, passIndex: 0, platform: "d3d11", stage: "fragment", keywords,
    resolveInclude: createIncludeResolver({ exists: (id) => id in sources }), loadFile: load,
  })!.result).split(" ").filter((w) => /^[a-z_]+$/.test(w) && !/^(static|const|int)$/.test(w)).join(" ");
  // `_` first: off. `shader_feature X` is `_ X`: off. dynamic_branch never #defines.
  assert.equal(words([]), "point always geom_a");
  // A requested keyword replaces the first option of its group only.
  assert.equal(words(["_SPOT", "GEOM_B", "FEATURE"]), "spot always feature geom_b");
});

test("Shader Graph preview defines apply in any pass when enabled, declared or not (7c)", async () => {
  const { preprocessUnityPass } = await import("../src/unit/unity-pass-unit");
  const sources: Record<string, string> = {
    "Packages/com.unity.render-pipelines.universal/Graph.shader": `Shader "X" { SubShader { Pass {
HLSLPROGRAM
#ifdef SHADERGRAPH_PREVIEW
preview
#endif
#ifdef SHADERGRAPH_PREVIEW_MAIN
main
#endif
#ifdef UNDECLARED_KEYWORD
undeclared
#endif
ENDHLSL
} } }
`,
  };
  const load = (id: string) => (id in sources ? new SourceFile(id, sources[id]) : null);
  const words = (keywords: string[]) => outText(preprocessUnityPass({
    file: load("Packages/com.unity.render-pipelines.universal/Graph.shader")!, subShaderIndex: 0, passIndex: 0, platform: "d3d11", stage: "fragment", keywords,
    resolveInclude: createIncludeResolver({ exists: (id) => id in sources }), loadFile: load,
  })!.result).split(" ").filter((w) => /^[a-z_]+$/.test(w) && !/^(static|const|int)$/.test(w)).join(" ");
  assert.equal(words([]), "");
  // An undeclared keyword stays off; the Shader Graph defines are defined by name.
  assert.equal(words(["SHADERGRAPH_PREVIEW", "UNDECLARED_KEYWORD"]), "preview");
  assert.equal(words(["SHADERGRAPH_PREVIEW", "SHADERGRAPH_PREVIEW_MAIN"]), "preview main");
});

test("the arguments of a macro are counted as written, or expanded where another macro gave its name", () => {
  const macros = "#define SLICE , 2\n#define P(a, b, c) (a * b - c)\n#define Q(a, b) P(a, b, 1)\n#define ALIAS Q\n#define NONE() 3\n#define ONE(a) [a]\n#define SOME(a, ...) a __VA_ARGS__\n";
  const said = (line: string) => {
    const result = run({ "a.hlsl": macros + line }, "a.hlsl");
    return [outText(result), result.diagnostics.map((d) => `${d.severity}: ${formatMessage(d.message)}`)];
  };
  assert.deepEqual(said("ALIAS(uv SLICE)"), ["( uv * 2 - 1 )", []]);
  assert.deepEqual(said("Q(uv SLICE)")[1], ["error: Macro 'Q' takes 2 arguments; 1 given."]);
  assert.deepEqual(said("ONE(1, 2)")[1], ["error: Macro 'ONE' takes 1 arguments; 2 given."]);
  assert.deepEqual(said("NONE() ONE() SOME(1) SOME(1, 2, 3)"), ["3 [ ] 1 1 2 , 3", []]);
});

test("package and built-in file ids are package files; project files and analysis hosts are not", () => {
  for (const id of ["Packages/com.unity.render-pipelines.universal/a.hlsl", "Packages/com.unity.shadergraph/a.hlsl", "<BUILTIN>/a.cginc"]) assert.ok(isPackageFileId(id), id);
  for (const other of ["Assets/a.shader", "<unity>/CGProgramPrologue.hlsl", "Assets/Packages/a.hlsl"]) assert.ok(!isPackageFileId(other), other);
});

test("file id roots: a package, the project, the built-in CGIncludes", () => {
  assert.equal(fileIdRoot("Packages/com.unity.render-pipelines.core/ShaderLibrary/Common.hlsl"), "Packages/com.unity.render-pipelines.core");
  assert.equal(fileIdRoot("Packages/com.unity.render-pipelines.core"), "Packages/com.unity.render-pipelines.core");
  assert.equal(fileIdRoot("Assets/Shaders/A.shader"), "Assets");
  assert.equal(fileIdRoot("<BUILTIN>/UnityCG.cginc"), "<BUILTIN>");
});

test("include literals are logical paths; a relative include stays inside its package", () => {
  const files = new Set([
    "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl",
    "Packages/com.unity.render-pipelines.universal/Shaders/A.hlsl",
    "Packages/com.unity.render-pipelines.core/ShaderLibrary/Common.hlsl",
    "Assets/Shaders/B.hlsl",
    "<BUILTIN>/UnityCG.cginc",
  ]);
  const resolve = createIncludeResolver({ exists: (id) => files.has(id) });
  const fromUrp = "Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader";
  assert.equal(resolve("Packages/com.unity.render-pipelines.core/ShaderLibrary/Common.hlsl", fromUrp), "Packages/com.unity.render-pipelines.core/ShaderLibrary/Common.hlsl");
  assert.equal(resolve("../ShaderLibrary/Core.hlsl", fromUrp), "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl");
  assert.equal(resolve("A.hlsl", fromUrp), "Packages/com.unity.render-pipelines.universal/Shaders/A.hlsl");
  // Leaving the package folder is not a path into another package.
  assert.equal(resolve("../../com.unity.render-pipelines.core/ShaderLibrary/Common.hlsl", fromUrp), null);
  assert.equal(resolve("Assets/Shaders/B.hlsl", fromUrp), "Assets/Shaders/B.hlsl");
  assert.equal(resolve("B.hlsl", "Assets/Shaders/C.shader"), "Assets/Shaders/B.hlsl");
  assert.equal(resolve("UnityCG.cginc", "Assets/Shaders/C.shader"), "<BUILTIN>/UnityCG.cginc");
});
