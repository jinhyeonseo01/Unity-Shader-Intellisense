import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { WorkspaceAnalyzer } from "../src/unit/workspace-analyzer";
import { DEFAULT_UNITY_PLATFORM, preprocessUnityPass, splitProfileKeywords } from "../src/unit/unity-pass-unit";
import { createIncludeResolver, PACKAGE_SOURCE_DIRS as DIRS } from "../src/preprocess/include-resolver";
import { UnitServices } from "../src/services/services";
import { SourceFile } from "../src/text/source-file";
import { preprocess, preprocessSteps } from "../src/preprocess/preprocessor";
import { finishCooperatively } from "../src/unit/analysis-steps";
let fetches = 0;

test("cooperative include boundaries preserve macro lookahead and allow stopping before nested includes", async () => {
  const root = new SourceFile("Assets/Main.hlsl", '#define DECL(x) x\nDECL\n#include "Arguments.hlsl"\nfloat tail;');
  const args = new SourceFile("Assets/Arguments.hlsl", '(\n#include "Body.hlsl"\n)');
  const body = new SourceFile("Assets/Body.hlsl", "float value;");
  const files = new Map([args, body].map((file) => [file.fileId, file]));
  const reads: string[] = [];
  const input = {
    segments: [{ file: root }],
    resolveInclude: (literal: string) => "Assets/" + literal,
    loadFile: (id: string) => { reads.push(id); return files.get(id) ?? null; },
  };
  const expected = preprocess(input);
  assert.deepEqual(expected.tokens.map((t) => t.text), ["float", "value", ";", "float", "tail", ";"]);
  let boundaries = 0;
  const actual = await finishCooperatively(preprocessSteps(input), async () => { boundaries++; }, () => false);
  assert.deepEqual(actual, expected);
  assert.equal(boundaries, 2);
  reads.length = 0;
  let cancelled = false;
  assert.equal(await finishCooperatively(preprocessSteps(input), async () => { cancelled = true; }, () => cancelled), null);
  assert.deepEqual(reads, [args.fileId]);
});
const fetchSource = async (fileId: string) => {
  fetches += 1;
  const root = Object.keys(DIRS).find((r) => fileId.startsWith(`${r}/`));
  if (!root) return null;
  const abs = path.join(process.cwd(), DIRS[root], fileId.slice(root.length + 1));
  return fs.existsSync(abs) ? fs.readFileSync(abs, "utf8") : null;
};

const packageFileExists = (fileId: string) => {
  const root = Object.keys(DIRS).find((r) => fileId.startsWith(`${r}/`));
  return !!root && fs.existsSync(path.join(process.cwd(), DIRS[root], fileId.slice(root.length + 1)));
};

const SHADER = [
  'Shader "Custom/MyLit"',
  "{",
  "    SubShader",
  "    {",
  "        Pass",
  "        {",
  '            Name "Forward"',
  "            HLSLPROGRAM",
  "            #pragma vertex vert",
  "            #pragma fragment frag",
  '            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"',
  '            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"',
  "            struct Attributes { float4 positionOS : POSITION; };",
  "            float4 vert(Attributes input) : SV_POSITION { return TransformObjectToHClip(input.positionOS.xyz); }",
  "            half4 frag() : SV_Target { Light light = GetMainLight(); return half4(light.color, 1); }",
  "            ENDHLSL",
  "        }",
  "    }",
  "}",
].join("\n");

test("workspace .shader: include closure fetched on demand, cross-file navigation", async () => {
  const analyzer = new WorkspaceAnalyzer({ fetchSource });
  analyzer.setDocument("<WS>/MyLit.shader", SHADER);
  const analyzed = await analyzer.analyze("<WS>/MyLit.shader", 14);
  assert.ok(analyzed, "analysis failed");
  assert.equal(analyzed!.passName, "Forward");
  assert.ok(analyzed!.rounds >= 2, `rounds ${analyzed!.rounds}`);
  const s = analyzed!.services;
  const lines = SHADER.split("\n");
  const offset = (line: number, word: string) => lines.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0) + lines[line - 1].indexOf(word) + 1;
  const where = (loc: { fileId: string; start: number }) => loc.fileId;
  assert.deepEqual(s.definition("<WS>/MyLit.shader", offset(14, "TransformObjectToHClip")).map(where), ["Packages/com.unity.render-pipelines.core/ShaderLibrary/SpaceTransforms.hlsl"]);
  assert.deepEqual(s.definition("<WS>/MyLit.shader", offset(15, "GetMainLight")).map(where), ["Packages/com.unity.render-pipelines.universal/ShaderLibrary/RealtimeLights.hlsl"]);
  assert.deepEqual(s.definition("<WS>/MyLit.shader", offset(14, "positionOS")).map(where), ["<WS>/MyLit.shader"]);
  assert.equal(s.hover("<WS>/MyLit.shader", offset(15, "color"))?.title.startsWith("half3 color"), true);
});

test("the project editor sets UNITY_VERSION for passes and standalone files", async () => {
  for (const [editorVersion, expected] of [["6000.7.0f1", "60070000"], ["6000.7.1f1", "60070001"]]) {
    const analyzer = new WorkspaceAnalyzer({ fetchSource, editorVersion });
    const source = "#if UNITY_VERSION == " + expected + "\nfloat match;\n#endif";
    analyzer.setDocument("Assets/A.hlsl", source);
    analyzer.setDocument("Assets/A.shader", 'Shader "A" { SubShader { Pass { HLSLPROGRAM\n' + source + "\nENDHLSL } } }");
    for (const id of ["Assets/A.hlsl", "Assets/A.shader"]) {
      const unit = await analyzer.analyze(id);
      assert.ok(unit?.services.unit.result.tokens.some((token) => token.text === "match"), editorVersion + " " + id);
    }
  }
});

test("a patch update preserves the previous project's platform defines", async () => {
  for (const [editorVersion, wave64] of [["6000.7.0f1", true], ["6000.7.1f1", false], ["6000.7.2f1", false]] as const) {
    const analyzer = new WorkspaceAnalyzer({ fetchSource, editorVersion, platform: "ps5" });
    analyzer.setDocument("Assets/A.hlsl", "#if UNITY_PLATFORM_SUPPORTS_WAVE_64\nfloat wave;\n#endif");
    const unit = await analyzer.analyze("Assets/A.hlsl");
    assert.equal(unit?.services.unit.result.tokens.some((token) => token.text === "wave"), wave64, editorVersion);
  }
});

test("resumed passes match full analysis across source, header and profile changes", async () => {
  const fileId = "Assets/A.shader";
  const builtin = "<BUILTIN>/Support.hlsl";
  const common = "Assets/Shared.hlsl";
  const local = "Assets/Support.hlsl";
  const disk = new Map([[builtin, "#pragma once\n#define BUILTIN 1\nBuffer<vector<float,4>> values;\nfloat Forward(float x) { return After(x); }"]]);
  const options = { fetchSource: async (id: string) => disk.get(id) ?? null, exists: (id: string) => disk.has(id) };
  const live = new WorkspaceAnalyzer(options);
  const source = [
    'Shader "Test/A" { SubShader { Pass { HLSLPROGRAM',
    "#pragma shader_feature_local _ DETAIL",
    "#define SCALE 2",
    '#include "Shared.hlsl"',
    'float After(float x) { return x * SCALE; }',
    "#if defined(DETAIL)",
    "half Extra = 5;",
    "#endif",
    "float4 frag() : SV_Target { return Forward(1); }",
    "ENDHLSL } } }",
  ].join("\n");
  const shared = [
    "#ifndef SHARED",
    "#define SHARED",
    '#include "Support.hlsl"',
    "#define IGNORE(x) 0",
    "float hidden = IGNORE(missing);",
    "#if !defined(BUILTIN)",
    "half ExtraHeader = 2;",
    "#endif",
    "#endif",
  ].join("\n");
  disk.set(common, shared);
  let original: Awaited<ReturnType<typeof live.analyze>>;
  for (const [i, shader] of [source, source.replace("Forward(1)", "Forward(2)"), source.replace("Forward(1)", "Forward(3, 4)"),
    source.replace("float After(float x)", "half After(half x)"), source.replace("return Forward(1);", "return Forward(1;"),
    source.replace("SCALE 2", "SCALE 3"), source, source, source, source,
    source.replace("float After(float x)", "#pragma target 5.0\nfloat After(float x)")].entries()) {
    if (i === 6) disk.set(local, "half Forward(half x) { return x; }");
    if (i === 7) { disk.delete(local); live.removeDocument(local); }
    if (i === 8) { disk.set(common, shared.replace("missing", "unused")); live.removeDocument(common); }
    const keywords = i === 9 ? ["DETAIL", "@platform:vulkan-windows"] : [];
    const pos = shader.lastIndexOf("Forward(") + 1;
    live.setDocument(fileId, shader);
    const dependencies = new Set<string>();
    const analyzed = await live.analyze(fileId, 9, { keywords, dependencies });
    const a = analyzed!.services;
    const expectedDependencies = new Set([fileId]);
    const resolveInclude = createIncludeResolver({ exists: (id) => {
      expectedDependencies.add(id);
      return options.exists(id);
    } });
    const profile = splitProfileKeywords(keywords, null);
    const preprocessed = preprocessUnityPass({
      file: new SourceFile(fileId, shader),
      subShaderIndex: 0, passIndex: 0, stage: "fragment",
      platform: profile.platform ?? DEFAULT_UNITY_PLATFORM, keywords: profile.keywords, settings: profile.settings,
      resolveInclude,
      loadFile: (id) => disk.has(id) ? new SourceFile(id, disk.get(id)!) : null,
    })!;
    const b = UnitServices.analyze(preprocessed.result, null, { fileId, pass: { subShader: 0, pass: 0 }, stage: "fragment", kernels: [] });
    const { files, ...output } = a.unit.result;
    const { files: expectedFiles, ...expected } = b.unit.result;
    assert.deepEqual([...files].map(([id, file]) => [id, file.text]), [...expectedFiles].map(([id, file]) => [id, file.text]), "files " + i);
    assert.deepEqual(output, expected, "preprocessing " + i);
    assert.deepEqual(a.unit.ast, b.unit.ast, "AST " + i);
    assert.deepEqual(a.unit.bound, b.unit.bound, "bindings " + i);
    assert.deepEqual(a.unit.macros, b.unit.macros, "macros " + i);
    assert.deepEqual(a.unit.bodyNames, b.unit.bodyNames, "macro body names " + i);
    assert.deepEqual(dependencies, expectedDependencies, "include candidates " + i);
    assert.deepEqual(a.definition(fileId, pos), b.definition(fileId, pos));
    assert.deepEqual(a.hover(fileId, pos), b.hover(fileId, pos));
    if (i === 0) original = analyzed;
    if (i === 1) {
      const first = original!.services.unit;
      const representative = (tokens: typeof output.tokens) => tokens.find((token) => token.fileId === builtin && token.text === "Forward");
      assert.equal(representative(output.tokens), representative(first.result.tokens), "header token reused");
      assert.equal(a.unit.ast.decls[0], first.ast.decls[0], "header declaration reused");
      const id = first.bound.globals.get("Forward")![0].id;
      assert.equal(a.unit.bound.symbols.get(id), first.bound.symbols.get(id), "header binding reused");
    }
    if (i === 10) assert.equal(output.finalMacros.get("SHADER_TARGET")?.body[0].text, "50");
  }
  assert.ok(original!.services.unit.result.tokens.some((t) => t.fileId === fileId && t.text === "1"));
});

test("preprocessing resumes without breaking a macro call across an include boundary", async () => {
  const fileId = "Assets/Cross.hlsl";
  const header = "Assets/Macro.hlsl";
  const analyzer = new WorkspaceAnalyzer({ fetchSource: async (id) => id === header ? "#define WRAP(x) x\nWRAP" : null });
  for (const [operand, expected] of [[1, "1"], [2, "2"]]) {
    analyzer.setDocument(fileId, `#include "Macro.hlsl"\n(float a = ${operand};)\nfloat b = 0;\n`);
    const unit = (await analyzer.analyze(fileId))!.services.unit;
    assert.deepEqual(unit.result.tokens.map((t) => t.text), ["float", "a", "=", expected, ";", "float", "b", "=", "0", ";"]);
  }
});

test("workspace edits re-analyze from the live text", async () => {
  const analyzer = new WorkspaceAnalyzer({ fetchSource });
  analyzer.setDocument("<WS>/Helper.hlsl", "#define SCALE 2\nfloat Twice(float x) { return x * SCALE; }\nfloat y = Twice(1);\n");
  let a = await analyzer.analyze("<WS>/Helper.hlsl");
  assert.equal(a!.services.hover("<WS>/Helper.hlsl", "#define SCALE 2\nfloat Twice(float x) { return x * SCALE; }\nfloat y = ".length + 1)?.title, "float Twice(float x)");
  analyzer.setDocument("<WS>/Helper.hlsl", "half Twice(half x) { return x; }\nhalf y = Twice(1);\n");
  a = await analyzer.analyze("<WS>/Helper.hlsl");
  assert.equal(a!.services.hover("<WS>/Helper.hlsl", "half Twice(half x) { return x; }\nhalf y = ".length + 1)?.title, "half Twice(half x)");
});

test("hover title: the types of a function's parameters, past modifiers and without array sizes", async () => {
  const analyzer = new WorkspaceAnalyzer({ fetchSource });
  const text = "struct Surface { float3 albedo; };\nfloat Blend(inout Surface s, const float weights[4], float scale = 1.0) { return scale; }\n";
  analyzer.setDocument("<WS>/Blend.hlsl", text);
  const a = await analyzer.analyze("<WS>/Blend.hlsl");
  const h = a!.services.hover("<WS>/Blend.hlsl", text.indexOf("Blend(") + 1);
  assert.equal(h?.title, "float Blend(inout Surface s, const float weights[4], float scale = 1.0)");
  assert.deepEqual(h?.titleTypes.map(([start, length]) => h.title.slice(start, start + length)), ["float", "Surface", "float", "float"]);
  const struct = a!.services.hover("<WS>/Blend.hlsl", text.indexOf("Surface s") + 1);
  assert.deepEqual([struct?.title, struct?.titleTypes], ["struct Surface", [[7, 7]]]);
});

test("workspace includes: workspace file, then package/built-in roots when an existence check is given", async () => {
  const workspace = new Map([
    ["Assets/MyLib.hlsl", "half4 MyTint(half4 c) { return c; }\n"],
  ]);
  const analyzer = new WorkspaceAnalyzer({
    fetchSource,
    exists: (fileId) => (fileId.startsWith("Assets/") ? workspace.has(fileId) : packageFileExists(fileId)),
  });
  for (const [id, text] of workspace) analyzer.setDocument(id, text);
  const text = '#include "MyLib.hlsl"\n#include "UnityCG.cginc"\nhalf4 c = MyTint(half4(1, 1, 1, 1));\n';
  analyzer.setDocument("Assets/Main.hlsl", text);
  let a = await analyzer.analyze("Assets/Main.hlsl");
  const includes = a!.services.unit.result.includes.map((inc) => inc.targetFileId);
  assert.deepEqual(includes.slice(0, 2), ["Assets/MyLib.hlsl", "<BUILTIN>/UnityCG.cginc"]); // UnityCG.cginc is expanded: its own includes follow
  assert.deepEqual(a!.services.definition("Assets/Main.hlsl", text.indexOf("MyTint") + 1).map((l) => l.fileId), ["Assets/MyLib.hlsl"]);
  // F12 on an include literal (quotes included) opens the target, built-in targets too.
  const def = (needle: string) => a!.services.definition("Assets/Main.hlsl", text.indexOf(needle)).map((l) => l.fileId);
  assert.deepEqual(def('"MyLib'), ["Assets/MyLib.hlsl"]);
  assert.deepEqual(def("cginc"), ["<BUILTIN>/UnityCG.cginc"]);
  assert.deepEqual(def("#include"), []);

  // Removing the workspace file makes the include unresolved on the next analysis.
  workspace.delete("Assets/MyLib.hlsl");
  analyzer.removeDocument("Assets/MyLib.hlsl");
  a = await analyzer.analyze("Assets/Main.hlsl");
  assert.equal(a!.services.unit.result.includes[0].targetFileId, null);
});

test("`Assets/...` includes name workspace files from the project folder, as in Unity", async () => {
  const workspace = new Map([["Assets/Lib/MyLib.hlsl", "half4 MyTint(half4 c) { return c; }\n"]]);
  const analyzer = new WorkspaceAnalyzer({
    fetchSource,
    exists: (fileId) => (fileId.startsWith("Assets/") ? workspace.has(fileId) : packageFileExists(fileId)),
  });
  for (const [id, text] of workspace) analyzer.setDocument(id, text);
  const text = '#include "Assets/Lib/MyLib.hlsl"\n#include "Assets/Lib/Gone.hlsl"\nhalf4 c = MyTint(half4(1, 1, 1, 1));\n';
  analyzer.setDocument("Assets/Shaders/Main.hlsl", text);
  const a = await analyzer.analyze("Assets/Shaders/Main.hlsl");
  assert.deepEqual(a!.services.unit.result.includes.map((inc) => inc.targetFileId), ["Assets/Lib/MyLib.hlsl", null]);
  assert.deepEqual(a!.services.definition("Assets/Shaders/Main.hlsl", text.indexOf("MyTint") + 1).map((l) => l.fileId), ["Assets/Lib/MyLib.hlsl"]);
});

test("keyword profile per analysis: declared keywords only, and an explicit pass", async () => {
  const shader = [
    'Shader "Test/Keywords"',
    "{",
    "    SubShader",
    "    {",
    "        Pass",
    "        {",
    "            HLSLPROGRAM",
    "            #pragma multi_compile _ _FOO",
    "            #ifdef _FOO",
    "            float foo;",
    "            #endif",
    "            #ifdef _UNDECLARED",
    "            float bar;",
    "            #endif",
    "            ENDHLSL",
    "        }",
    "        Pass",
    "        {",
    "            HLSLPROGRAM",
    "            float second;",
    "            ENDHLSL",
    "        }",
    "    }",
    "}",
  ].join("\n");
  const analyzer = new WorkspaceAnalyzer({ fetchSource });
  analyzer.setDocument("Assets/K.shader", shader);
  const inactive = async (keywords: string[]) =>
    ((await analyzer.analyze("Assets/K.shader", 1, { keywords }))!.services.unit.result.inactiveRanges.get("Assets/K.shader") ?? [])
      .map((r) => `${r.startLine}-${r.endLine}`);
  assert.deepEqual(await inactive([]), ["10-10", "13-13"]);
  // _FOO is declared by the pass, _UNDECLARED is not: only _FOO is defined.
  assert.deepEqual(await inactive(["_FOO", "_UNDECLARED"]), ["13-13"]);
  const second = await analyzer.analyze("Assets/K.shader", 1, { pass: { subShader: 0, pass: 1 } });
  assert.ok(second!.services.unit.bound.symbols.size > 0);
  assert.ok([...second!.services.unit.bound.symbols.values()].some((sym) => sym.name === "second"));
});

test("standalone .hlsl under INSTANCING_ON: the instancing cbuffers parse, the file's own code stays declared", async () => {
  const analyzer = new WorkspaceAnalyzer({ fetchSource, exists: packageFileExists });
  const text = [
    '#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"',
    "struct HelperSurface { float3 positionWS; };",
    "float3 Use(HelperSurface surface) { return surface.positionWS; }",
    "float4x4 M() { return unity_Builtins0Array[0].unity_ObjectToWorldArray; }",
    "",
  ].join("\n");
  analyzer.setDocument("Assets/Helper.hlsl", text);
  const a = await analyzer.analyze("Assets/Helper.hlsl", 1, { keywords: ["INSTANCING_ON"] });
  const s = a!.services;
  assert.equal(s.unit.ast.errors.length, 0);
  const lines = text.split("\n");
  const offset = (line: number, word: string) => lines.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0) + lines[line - 1].lastIndexOf(word) + 1;
  const where = (loc: { fileId: string; start: number }) => loc.fileId;
  assert.deepEqual(s.definition("Assets/Helper.hlsl", offset(3, "positionWS")).map(where), ["Assets/Helper.hlsl"]);
  assert.deepEqual(s.definition("Assets/Helper.hlsl", offset(4, "unity_ObjectToWorldArray")).map(where), ["Packages/com.unity.render-pipelines.core/ShaderLibrary/UnityInstancing.hlsl"]);
});

test("macros that are off: keyword symbols, unit definitions, package declaration sites; unknown names stay unresolved", async () => {
  const { macroDeclarationTable, scanMacroDeclarations } = await import("../src/profile/macro-declarations");
  const { fileViewFromUnits } = await import("../src/services/file-view");
  const { SourceFile } = await import("../src/text/source-file");
  const lib = new SourceFile("Packages/com.unity.render-pipelines.core/Lib.hlsl", "#if defined(A) && defined(B)\n#define BOTH_ON 1\n#endif\n#ifdef BOTH_ON\n#endif\n");
  const table = macroDeclarationTable(scanMacroDeclarations([lib]));
  assert.deepEqual([...table.keys()], ["BOTH_ON"]); // only names some condition tests
  const shader = [
    'Shader "T" { SubShader { Pass {',
    "HLSLPROGRAM",
    "#pragma shader_feature_local _FOO",
    "#pragma multi_compile_instancing",
    "#if defined(_FOO) || defined(BOTH_ON) || defined(UNKNOWN_NAME)",
    "#endif",
    "#ifdef INSTANCING_ON",
    "#endif",
    "#if LEVEL > 1 || !_FOO || false",
    "#endif",
    "ENDHLSL",
    "} } }",
  ].join("\n");
  const analyzer = new WorkspaceAnalyzer({ fetchSource, declarations: () => table });
  analyzer.setDocument("Assets/T.shader", shader);
  const lines = shader.split("\n");
  const offset = (line: number, word: string) => lines.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0) + lines[line - 1].indexOf(word) + 1;
  const DECLARATION = 1;
  const DISABLED = 1 << 5;
  const tokensOf = (s: any) => fileViewFromUnits([s], "Assets/T.shader").tokens.map((t) => `${t.line}:${lines[t.line - 1].substr(t.col - 1, t.length)}:${t.type}:${t.modifiers}`);

  const off = (await analyzer.analyze("Assets/T.shader", 3, { keywords: [] }))!.services;
  assert.deepEqual(tokensOf(off), [
    `3:_FOO:macro:${DECLARATION}`, // the keyword's declaration on its pragma line
    `5:_FOO:macro:${DISABLED}`, `5:BOTH_ON:macro:${DISABLED}`,
    `5:UNKNOWN_NAME:macro:${DISABLED}`, // no declaration is known, but it is a macro name that is off
    `7:INSTANCING_ON:macro:${DISABLED}`, // shortcut pragma keyword: declared at the directive word, no token there
    `9:LEVEL:macro:${DISABLED}`, `9:_FOO:macro:${DISABLED}`, // a name without `defined` counts as 0
  ]);
  const hover = off.hover("Assets/T.shader", offset(5, "_FOO"));
  assert.deepEqual([hover?.title, hover?.off], ["#pragma shader_feature_local _FOO", true]);
  assert.deepEqual(off.definition("Assets/T.shader", offset(5, "_FOO")).map((l) => l.start), [offset(3, "_FOO") - 1]);
  assert.deepEqual(off.definition("Assets/T.shader", offset(5, "BOTH_ON")).map((l) => [l.fileId, l.start]), [["Packages/com.unity.render-pipelines.core/Lib.hlsl", lib.offsetOf({ line: 2, col: 9 })]]);
  assert.equal(off.hover("Assets/T.shader", offset(5, "BOTH_ON"))?.title, "#define BOTH_ON");
  assert.equal(off.hover("Assets/T.shader", offset(5, "UNKNOWN_NAME")), null);
  assert.equal(off.hover("Assets/T.shader", offset(7, "INSTANCING_ON"))?.title, "#pragma multi_compile_instancing INSTANCING_ON");

  const on = (await analyzer.analyze("Assets/T.shader", 3, { keywords: ["_FOO"] }))!.services;
  assert.ok(tokensOf(on).includes("5:_FOO:macro:0")); // enabled: the same keyword symbol, not disabled
  assert.equal(on.hover("Assets/T.shader", offset(5, "_FOO"))?.off, undefined);
  assert.deepEqual(on.definition("Assets/T.shader", offset(5, "_FOO")).map((l) => l.start), [offset(3, "_FOO") - 1]);
});

test("names of an #elif after the taken branch get tokens and hover", async () => {
  const { fileViewFromUnits } = await import("../src/services/file-view");
  const shader = [
    'Shader "T" { SubShader { Pass {',
    "HLSLPROGRAM",
    "#pragma shader_feature_local _FOO",
    "#define HIGH 1",
    "#if HIGH",
    "#elif defined(_FOO)", // 6: not evaluated (HIGH was taken)
    "#endif",
    "ENDHLSL",
    "} } }",
  ].join("\n");
  const analyzer = new WorkspaceAnalyzer({ fetchSource });
  analyzer.setDocument("Assets/E.shader", shader);
  const lines = shader.split("\n");
  const DISABLED = 1 << 5;
  const s = (await analyzer.analyze("Assets/E.shader", 3, { keywords: [] }))!.services;
  const tokens = fileViewFromUnits([s], "Assets/E.shader").tokens.map((t) => `${t.line}:${lines[t.line - 1].substr(t.col - 1, t.length)}:${t.type}:${t.modifiers}`);
  assert.ok(tokens.includes(`6:_FOO:macro:${DISABLED}`), tokens.join(" "));
  const offset = lines.slice(0, 5).reduce((n, l) => n + l.length + 1, 0) + lines[5].indexOf("_FOO");
  assert.deepEqual([s.hover("Assets/E.shader", offset)?.title, s.hover("Assets/E.shader", offset)?.off], ["#pragma shader_feature_local _FOO", true]);
});

test("a .shader's file view shows shared code as the chosen pass compiles it, by default a Forward pass", async () => {
  const { fileViewFromUnits } = await import("../src/services/file-view");
  const { lineOwner } = await import("../src/unit/package-units");
  const { SourceFile } = await import("../src/text/source-file");
  const shader = [
    'Shader "T" { SubShader {', // 1
    "HLSLINCLUDE", // 2
    "#if defined(NEVER_ON)", // 3
    "float a;", // 4: no pass compiles it
    "#elif defined(FORWARD_ONLY)", // 5
    "float b;", // 6: only the Forward pass compiles it
    "#else", // 7
    "float c;", // 8: the other pass compiles it, the Forward pass does not
    "#endif", // 9
    "ENDHLSL", // 10
    "Pass {", // 11
    'Name "ShadowCaster" Tags { "LightMode" = "ShadowCaster" }', // 12
    "HLSLPROGRAM", // 13
    "#ifdef FORWARD_ONLY", // 14
    "float d;", // 15: this pass's own code, skipped by it
    "#endif", // 16
    "ENDHLSL", // 17
    "}", // 18
    "Pass {", // 19
    'Name "ForwardLit" Tags { "LightMode" = "UniversalForward" }', // 20
    "HLSLPROGRAM", // 21
    "#pragma multi_compile _ FORWARD_ONLY", // 22
    "float e;", // 23
    "ENDHLSL", // 24
    "} } }", // 25
  ].join("\n");
  const analyzer = new WorkspaceAnalyzer({ fetchSource });
  analyzer.setDocument("Assets/P.shader", shader);
  const shadow = (await analyzer.analyze("Assets/P.shader", 15, { keywords: ["FORWARD_ONLY"] }))!.services;
  const forward = (await analyzer.analyze("Assets/P.shader", 23, { keywords: ["FORWARD_ONLY"] }))!.services;
  // One branch of the chain stays active, the Forward pass's, though the ShadowCaster pass comes first.
  const auto = fileViewFromUnits([shadow, forward], "Assets/P.shader");
  assert.deepEqual(auto.inactive, [
    { startLine: 4, endLine: 4 },
    { startLine: 8, endLine: 8 },
    { startLine: 15, endLine: 15 },
  ]);
  // Symbols take the same pass's result: `c`, which only ShadowCaster declares, is not colored.
  assert.deepEqual([...new Set(auto.tokens.map((t) => t.line))].filter((l) => [4, 6, 8].includes(l)), [6]);
  // Choosing ShadowCaster flips the chain; each pass's own program stays its own.
  const shadowView = fileViewFromUnits([shadow, forward], "Assets/P.shader", { subShader: 0, pass: 0 });
  assert.deepEqual(shadowView.inactive, [
    { startLine: 4, endLine: 6 },
    { startLine: 15, endLine: 15 },
  ]);
  assert.deepEqual([...new Set(shadowView.tokens.map((t) => t.line))].filter((l) => [4, 6, 8].includes(l)), [8]);
  // Hover and definition ask the pass that owns the line.
  const file = new SourceFile("Assets/P.shader", shader);
  assert.equal(lineOwner(file, 8, null), "0.1");
  assert.equal(lineOwner(file, 8, { subShader: 0, pass: 0 }), "0.0");
  assert.equal(lineOwner(file, 23, { subShader: 0, pass: 0 }), "0.1");
  assert.equal(lineOwner(file, 12, { subShader: 0, pass: 0 }), "0.0");
});

test("dropped macro arguments: the file view's inactive spans follow the profile", async () => {
  const { fileViewFromUnits } = await import("../src/services/file-view");
  const shader = [
    'Shader "T" { SubShader { Pass {',
    "HLSLPROGRAM",
    "#pragma multi_compile _ USE_EXTRA",
    "#ifdef USE_EXTRA",
    "#define OUT(a, b) a + b",
    "#else",
    "#define OUT(a, b) a",
    "#endif",
    "float F(float x, float y) { return OUT(x, y * 2); }",
    "ENDHLSL",
    "} } }",
  ].join("\n");
  const analyzer = new WorkspaceAnalyzer({ fetchSource });
  analyzer.setDocument("Assets/D.shader", shader);
  const spansOf = async (keywords: string[]) => {
    const s = (await analyzer.analyze("Assets/D.shader", 9, { keywords }))!.services;
    return fileViewFromUnits([s], "Assets/D.shader").inactiveSpans;
  };
  // `y * 2`; the definition in effect is the `#else` one (line 7), the other is line 5
  assert.deepEqual(await spansOf([]), [{
    startLine: 9, startCol: 43, endLine: 9, endCol: 48, macro: "OUT",
    definition: { fileId: "Assets/D.shader", line: 7 }, emptyBody: false, otherLines: [5],
  }]);
  assert.deepEqual(await spansOf(["USE_EXTRA"]), []);
});
