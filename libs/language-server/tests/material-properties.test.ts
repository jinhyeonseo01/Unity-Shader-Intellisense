import assert from "node:assert/strict";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { TextDocument } from "vscode-languageserver-textdocument";
import type { MarkupContent, TextEdit } from "vscode-languageserver/node";
import { prepareRename, renameAcrossFiles } from "../src/features/editing";
import { documentDiagnostics } from "../src/features/file-view";
import { hover } from "../src/features/hover";
import { declaration, definition } from "../src/features/navigation";
import { projectReferences } from "../src/features/project-search";
import { quickFixes } from "../src/features/quick-fixes";
import { IndexWorker } from "../src/indexing/index-worker-client";
import { ProjectAnalyses } from "../src/project/project-analyses";
import { testProject } from "./fixture-tree";

const filename = fileURLToPath(new URL("../src/indexing/index-worker.ts", import.meta.url));
const signal = new AbortController().signal;
const current = () => true;
const INPUT = "Assets/Input.hlsl";
const inputText = "float4 _Tint;\nfloat _Rim;\nfloat _RimOther;\n";
const shaderText = (name: string, properties: string[], body = "return _Tint * _Rim;") => [
  `Shader "Test/${name}" {`, "Properties {", ...properties, "}", "SubShader { Pass {", "Cull [_Cull]", "HLSLPROGRAM",
  "#pragma vertex vert", "#pragma fragment frag", '#include "Input.hlsl"', "float4 vert() : SV_POSITION { return 0; }", `float4 frag() : SV_Target { ${body} }`,
  "ENDHLSL", "} } }",
].join("\n");
const MAIN = "Assets/Main.shader";
const OTHER = "Assets/Other.shader";
const PROPERTIES = ['_Tint ("Tint", Color) = (1,1,1,1)', '_Rim ("Rim", Range(0, 1)) = 0', '[Enum(Off, 0, Back, 2)] _Cull ("Cull", Float) = 2'];
const mainText = shaderText("Main", PROPERTIES);
const files = { [INPUT]: inputText, [MAIN]: mainText, [OTHER]: shaderText("Other", PROPERTIES.slice(0, 1)) };

async function editor(t: TestContext, extra: Record<string, string> = {}) {
  const texts = { ...files, ...extra };
  const project = testProject(t, Object.fromEntries(Object.entries(texts).map(([id, text]) => [`Project/${id}`, text])));
  const analyses = new ProjectAnalyses([project], process.platform, undefined, { runner: new IndexWorker(filename) });
  t.after(() => analyses.dispose());
  const uri = (id: string) => pathToFileURL(path.join(project.root, id)).href;
  const text = texts[MAIN];
  const document = TextDocument.create(uri(MAIN), "shaderlab", 1, text);
  analyses.setDocument(uri(MAIN), text, 1);
  assert.ok(await analyses.projectIndex(project.root));
  const context = (await analyses.documentContext(uri(MAIN)))!;
  const at = (part: string, from = 0) => document.positionAt(text.indexOf(part, from) + 1);
  const place = ({ uri: found, range }: { uri: string; range: { start: { line: number } } }) =>
    `${path.basename(fileURLToPath(found))}:${range.start.line + 1}`;
  return {
    analyses, context, at, place, uri,
    rename: (part: string, name: string) => renameAcrossFiles(analyses, context, uri(MAIN), at(part), name,
      { all: () => [document], get: (id) => (id === uri(MAIN) ? document : undefined) }, true, signal, current),
  };
}
const lineOf = (text: string, part: string) => text.slice(0, text.indexOf(part)).split("\n").length;

test("a material property and its variable lead to each other", async (t) => {
  const { context, at, place } = await editor(t);
  assert.deepEqual((await definition(context, at("_Tint"))).map(place), ["Input.hlsl:1"]);
  assert.deepEqual((await definition(context, at("_Tint *"))).map(place), ["Input.hlsl:1"]);
  assert.deepEqual((await declaration(context, at("_Tint *"))).map(place), ["Input.hlsl:1", "Main.shader:3"]);
  assert.deepEqual((await definition(context, at("_Cull]"))).map(place), [`Main.shader:${lineOf(mainText, "_Cull (")}`]);
  const markdown = async (part: string) => ((await hover(context, at(part)))!.contents as MarkupContent).value;
  assert.match(await markdown("_Rim ("), /^```shaderlab\n_Rim \("Rim", Range\(0, 1\)\) = 0\n```\n\n```hlsl\nfloat _Rim\n```/);
  assert.match(await markdown("_Rim;"), /^```hlsl\nfloat _Rim\n```\n\n```shaderlab\n_Rim \("Rim", Range\(0, 1\)\) = 0\n```/);
});

test("references of a property are its uses in every shader that reads the variable", async (t) => {
  const { analyses, at, place, uri } = await editor(t);
  for (const part of ["_Tint", "_Tint *"]) {
    const { locations, scope } = await projectReferences(analyses, uri(MAIN), at(part), true, signal, current);
    assert.deepEqual(locations.map(place).sort(), ["Input.hlsl:1", "Main.shader:14", "Main.shader:3", "Other.shader:12", "Other.shader:3"].sort(), part);
    assert.equal(scope?.state, "ready");
  }
  const { locations } = await projectReferences(analyses, uri(MAIN), at("_Cull ("), false, signal, current);
  assert.deepEqual(locations.map(place), [`Main.shader:${lineOf(mainText, "_Cull]")}`]);
});

test("a rename changes the property and the variable in every shader", async (t) => {
  const { rename, place } = await editor(t);
  for (const part of ["_Tint", "_Tint *"]) {
    const edit = await rename(part, "_BaseTint");
    const changed = edit!.documentChanges!.flatMap((change) => ("edits" in change ? change.edits.map(({ range }) => place({ uri: change.textDocument.uri, range })) : []));
    assert.deepEqual(changed.sort(), ["Input.hlsl:1", "Main.shader:14", "Main.shader:3", "Other.shader:12", "Other.shader:3"].sort(), part);
  }
});

const TEXTURE = '_MainTex ("Texture", 2D) = "white" {}';
const textureShader = (...passes: { code: string[]; color: string }[]) => ['Shader "Test/Main" {', "Properties {", TEXTURE, "}", "SubShader {",
  ...passes.flatMap(({ code, color }) => ["Pass {", "HLSLPROGRAM", "#pragma vertex vert", "#pragma fragment frag", ...code,
    "float4 vert() : SV_POSITION { return 0; }", `float4 frag(float2 uv : TEXCOORD0) : SV_Target { return ${color}; }`, "ENDHLSL", "}"]),
  "} }"].join("\n");
const MACROS = ["#define TEXTURE2D(name) Texture2D name", "#define SAMPLER(name) SamplerState name", "#define SAMPLE_TEXTURE2D(map, state, uv) map.Sample(state, uv)",
  "#define TRANSFORM_TEX(uv, name) (uv.xy * name##_ST.xy + name##_ST.zw)"];
const urpPass = {
  code: [...MACROS, "TEXTURE2D(_MainTex);", "SAMPLER(sampler_MainTex);", "float4 _MainTex_ST;"],
  color: "SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, TRANSFORM_TEX(uv, _MainTex))",
};
const cgPass = { code: ["sampler2D _MainTex;", "float4 _MainTex_ST, _MainTex_TexelSize;"], color: "tex2D(_MainTex, uv * _MainTex_ST.xy + _MainTex_TexelSize.xy)" };

test("a texture is renamed with what Unity finds by its name, in every pass", async (t) => {
  for (const passes of [[urpPass], [cgPass], [urpPass, cgPass]]) {
    const text = textureShader(...passes);
    for (const part of ["_MainTex (", passes[0] === urpPass ? "_MainTex);" : "_MainTex;"]) {
      const { rename } = await editor(t, { [MAIN]: text });
      const change = (await rename(part, "_BaseMap"))!.documentChanges![0];
      assert.ok("edits" in change);
      const renamed = TextDocument.applyEdits(TextDocument.create("", "", 1, text), change.edits as TextEdit[]);
      assert.equal(renamed, text.replaceAll("_MainTex", "_BaseMap"));
    }
  }
});

test("a texture is not renamed while one of its variables would stay behind", async (t) => {
  const text = textureShader(urpPass);
  const cases: { extra: Record<string, string>; held: RegExp }[] = [
    { extra: { "Assets/Use.cs": 'class Use { void F(UnityEngine.Material m) { m.SetVector("_MainTex_ST", default); } }' }, held: /Assets\/Use\.cs uses/ },
    { extra: { "Assets/Scroll.anim": "%YAML 1.1\n--- !u!74 &7400000\nAnimationClip:\n  m_FloatCurves:\n  - attribute: material._MainTex_ST.z\n" }, held: /Assets\/Scroll\.anim uses/ },
    { extra: { [MAIN]: text.replace(TEXTURE, `${TEXTURE}\n_MainTex_ST ("Tiling", Vector) = (1,1,0,0)`) }, held: /could be confirmed/ },
    { extra: { [MAIN]: text.replace("TRANSFORM_TEX(uv, _MainTex)", "uv * TILING").replace("TEXTURE2D(_MainTex)", "#define TILING _MainTex_ST.xy\nTEXTURE2D(_MainTex)") }, held: /could be confirmed/ },
    { extra: { [MAIN]: text.replace("TEXTURE2D(_MainTex)", "float4 _BaseMap_ST;\nTEXTURE2D(_MainTex)") }, held: /is already a name/ },
  ];
  await Promise.all(cases.map(async ({ extra, held }) => {
    const { rename } = await editor(t, { [MAIN]: text, ...extra });
    await assert.rejects(rename("_MainTex (", "_BaseMap"), held);
  }));
});

test("a property renames the variable each pass declares for itself", async (t) => {
  const passes = ["_Rim", "_Rim * 2"].map((color) => ({ code: ["float _Rim;"], color }));
  const text = textureShader(...passes).replace(TEXTURE, '_Rim ("Rim", Float) = 0');
  const { rename } = await editor(t, { [MAIN]: text });
  const change = (await rename("_Rim (", "_Edge"))!.documentChanges![0];
  assert.ok("edits" in change);
  assert.equal(TextDocument.applyEdits(TextDocument.create("", "", 1, text), change.edits as TextEdit[]), text.replaceAll("_Rim", "_Edge"));
});

test("a rename that something outside shader code would not follow says what holds it", async (t) => {
  const guid = "0123456789abcdef0123456789abcdef";
  const meta = { [`${MAIN}.meta`]: `fileFormatVersion: 2\nguid: ${guid}\n` };
  const material = [
    "%YAML 1.1", "--- !u!21 &2100000", "Material:", "  m_Name: M", `  m_Shader: {fileID: 4800000, guid: ${guid}, type: 3}`,
    "  m_SavedProperties:", "    m_Floats:", "    - _Rim: 1", "    m_Colors: []", "",
  ].join("\n");
  const cases: { extra: Record<string, string>; name?: string; held: RegExp }[] = [
    { extra: { "Assets/Use.cs": 'class Use { void F(UnityEngine.Material m) { m.SetFloat("_Rim", 1); } }' }, held: /Assets\/Use\.cs uses '_Rim'/ },
    { extra: { ...meta, "Assets/M.mat": material }, held: /Assets\/M\.mat uses '_Rim'/ },
    { extra: { "Assets/Pulse.anim": "%YAML 1.1\n--- !u!74 &7400000\nAnimationClip:\n  m_FloatCurves:\n  - attribute: material._Rim\n" }, held: /Assets\/Pulse\.anim uses '_Rim'/ },
    { extra: { "Assets/Uses.shader": 'Shader "Test/Uses" { Properties { _Rim ("Rim", Float) = 0 } SubShader { UsePass "Test/Main/FORWARD" } }' }, held: /Assets\/Uses\.shader uses '_Rim'/ },
    { extra: { [MAIN]: shaderText("Main", [...PROPERTIES, '[Toggle] _RimOther ("Other", Float) = 0'], "return _Tint * _Rim * _RimOther;") }, name: "_RimOther", held: /_RIMOTHER_ON/ },
    { extra: { [MAIN]: shaderText("Main", [...PROPERTIES, '_Edge ("Edge", Float) = 0']) }, held: /already has a property '_Edge'/ },
  ];
  await Promise.all(cases.map(async ({ extra, name = "_Rim", held }) => {
    const { rename } = await editor(t, extra);
    await assert.rejects(rename(`${name} (`, "_Edge"), held);
  }));
  // What only looks like the name holds nothing.
  const free = await editor(t, {
    "Assets/Use.cs": 'class Use { void F(UnityEngine.Material m) { m.SetFloat("_RimOther", 1); } }',
    "Assets/Pulse.anim": "%YAML 1.1\n--- !u!74 &7400000\nAnimationClip:\n  m_FloatCurves:\n  - attribute: material._RimOther\n",
    "Assets/M.mat": material,
  });
  assert.ok(await free.rename("_Rim (", "_Edge"));
});

test("a property no HLSL declares cannot be renamed", async (t) => {
  const { analyses, context, at } = await editor(t);
  assert.equal(await prepareRename(analyses, context, at("_Cull ("), true, current), null);
  assert.ok(await prepareRename(analyses, context, at("_Rim ("), true, current));
});

test("the engine's fixes come as quick fixes of the shown diagnostics", async (t) => {
  const { context, uri } = await editor(t, { [MAIN]: shaderText("Main", [...PROPERTIES, '[Toggle(_GLOW)] _Glow ("Glow", Float) = 0']) });
  const shown = documentDiagnostics(context, await context.service.fileView(MAIN, context.profile), "warning");
  assert.deepEqual(shown.map(({ code }) => code), ["SL_TOGGLE_KEYWORD"]);
  const [fix, ...others] = await quickFixes(context, uri(MAIN), 1, shown, current);
  assert.deepEqual(others, []);
  assert.match(fix.title, /_GLOW/);
  const [change] = fix.edit!.documentChanges!;
  assert.ok("edits" in change);
  assert.deepEqual([change.textDocument, change.edits.map((edit) => "newText" in edit && edit.newText)],
    [{ uri: uri(MAIN), version: 1 }, ["#pragma shader_feature_local _GLOW\n"]]);
  assert.deepEqual(await quickFixes(context, uri(MAIN), 1, shown.map((found) => ({ ...found, source: "other" })), current), []);
});
