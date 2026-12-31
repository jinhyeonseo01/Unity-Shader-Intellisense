import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import type { MarkupContent } from "vscode-languageserver/node";
import { completionUri, projectCompletion, resolveCompletion, signatureHelp } from "../src/features/completion";
import { hover } from "../src/features/hover";
import { inlayHints } from "../src/features/inlay-hints";
import { ProjectAnalyses } from "../src/project/project-analyses";
import { setLanguage } from "../src/messages";
import { testProject } from "./fixture-tree";

const PACKAGE = "Packages/com.unity.render-pipelines.universal";
const LIGHTING = ["#if defined(_ADDITIONAL_LIGHTS)", "float AdditionalLightAmount(float x) { return x; }", "#endif",
  "float AdditionalLightShadow(float x) { return x; }", "// Written here.", "float AdditionalLightRealtimeShadow(float x) { return x; }",
  "float4 _MainLightColor;", "float4 Tint() { float4 _BaseColor = _MainLightColor; return _BaseColor; }"].join("\n");
const SHADER = ['Shader "Test/Main"', "{", "    SubShader", "    {", "        Pass", "        {", "            HLSLPROGRAM",
  "            #pragma multi_compile _ _ADDITIONAL_LIGHTS",
  `            #include "${PACKAGE}/Lighting.hlsl"`,
  "            float ASU2(float x) { return x; }",
  "            #define LONG(x) x = 1; x = 2; x = 3; x = 4; x = 5; x = 6; x = 7; x = 8; x = 9; x = 10; x = 11;",
  "            float4 frag() : SV_Target {",
  "                float v = atan2(1, 2) + AdditionalLightShadow(1) + AdditionalLightRealtimeShadow(1) + ASU2(1);",
  "                LONG(v)",
  "                return AdditionalLightA;",
  "            }", "            ENDHLSL", "        }", "    }", "}"].join("\n");

async function opened(t: Parameters<typeof testProject>[0]) {
  const project = testProject(t, { "Project/Assets/Main.shader": SHADER, [`Project/${PACKAGE}/Lighting.hlsl`]: LIGHTING });
  project.packages = [{ name: path.basename(PACKAGE), version: "17.7.0", source: "embedded", path: path.join(project.root, PACKAGE), readOnly: false }];
  const analyses = new ProjectAnalyses([project], process.platform);
  const uri = pathToFileURL(path.join(project.root, "Assets", "Main.shader")).href;
  analyses.setDocument(uri, SHADER, 1);
  const context = (await analyses.documentContext(uri))!;
  const position = (text: string, add = 0) => {
    const before = SHADER.slice(0, SHADER.indexOf(text)).split("\n");
    return { line: before.length - 1, character: before.at(-1)!.length + add };
  };
  return { analyses, uri, context, position };
}

test("hover describes intrinsics and Unity's functions, and shows a comment below as a quote", async (t) => {
  const { uri, context, position } = await opened(t);
  const shown = async (text: string, options = {}) => ((await hover(context, position(text), options))!.contents as MarkupContent).value;
  const intrinsic = await shown("atan2(");
  assert.match(intrinsic, /float atan2\(float y, float x\)/);
  assert.match(intrinsic, /The angle of the point/);
  assert.match(intrinsic, /\[Microsoft HLSL\]\(<https:\/\/learn\.microsoft\.com\//);
  setLanguage("ko");
  t.after(() => setLanguage(undefined));
  assert.match(await shown("atan2("), /사분면/);
  setLanguage(undefined);
  assert.match(await shown("AdditionalLightShadow("), /Returns the shadow/);
  const commented = await shown("AdditionalLightRealtimeShadow(");
  assert.match(commented, /\n\nSamples an additional light[^\n]*\n\n> Written here\\\.\n\nfunction · /);
  // The user's own function has the name of a described one by chance.
  assert.doesNotMatch(await shown("ASU2(1"), /AMD/);

  const long = await shown("LONG(v)", { preprocessedLink: "Show all" });
  assert.match(long, /v = 10;\n…\n```/);
  const link = /\[Show all\]\(command:unityShader\.openPreprocessed\?([^)]*)\)/.exec(long)!;
  assert.deepEqual(JSON.parse(decodeURIComponent(link[1])), [uri, position("LONG(v)").line]);
  assert.doesNotMatch(await shown("LONG(v)"), /command:/);
});

test("hover describes Unity's global variables, not a local one of the same name", async (t) => {
  const { analyses, context: { project } } = await opened(t);
  const uri = pathToFileURL(path.join(project.root, PACKAGE, "Lighting.hlsl")).href;
  analyses.setDocument(uri, LIGHTING, 1);
  const context = (await analyses.documentContext(uri))!;
  const line = LIGHTING.split("\n").length - 1;
  const shown = async (text: string) => ((await hover(context, { line, character: LIGHTING.split("\n")[line].lastIndexOf(text) }))!.contents as MarkupContent).value;
  assert.match(await shown("_MainLightColor"), /main light multiplied by its intensity/);
  assert.match(await shown("_BaseColor"), /^```hlsl\n[^\n]*_BaseColor[^\n]*\n```\n\nvariable · [^\n]*$/);
});

test("a hover leads to all the definitions of a name of the file, not of a local variable or a function of HLSL", async (t) => {
  const { context, position } = await opened(t);
  const shown = async (text: string) => ((await hover(context, position(text), { symbolLink: "Details" }))!.contents as MarkupContent).value;
  const link = /Lighting\.hlsl[^\n]* · \[Details\]\(command:unityShader\.showSymbol\?([^)]*)\)/.exec(await shown("AdditionalLightShadow("))!;
  assert.deepEqual(JSON.parse(decodeURIComponent(link[1])), [{ projectRoot: context.project.root, name: "AdditionalLightShadow", kind: "function" }]);
  assert.doesNotMatch(await shown("atan2("), /command:/);
  assert.doesNotMatch(await shown("v = "), /command:/);
});

test("completion offers a name that is off with its condition, and its keywords once it is looked at", async (t) => {
  const { analyses, uri, context, position } = await opened(t);
  const at = position("AdditionalLightA;", "AdditionalLightA".length);
  const { items } = await projectCompletion(analyses, context, at, "                return AdditionalLightA", () => true, new AbortController().signal);
  const item = items.find(({ label }) => label === "AdditionalLightAmount")!;
  assert.equal(item.labelDetails?.description, "#if defined(_ADDITIONAL_LIGHTS)");
  assert.equal(completionUri(item), uri);
  assert.equal(completionUri(items.find(({ label }) => label === "AdditionalLightShadow")!), null);
  const { documentation } = await resolveCompletion(analyses, context, item, () => true, new AbortController().signal);
  assert.match((documentation as MarkupContent).value, /`\+_ADDITIONAL_LIGHTS`[^]*Lighting\.hlsl:2/);
});

test("a name of the completion list says what its hover says, once it is looked at", async (t) => {
  const { analyses, uri, context, position } = await opened(t);
  const at = position("AdditionalLightA;", 0);
  const { items, itemDefaults } = await projectCompletion(analyses, context, at, "                return ", () => true, new AbortController().signal, undefined,
    { labelDetailsSupport: true, itemDefaults: ["data"] });
  assert.deepEqual(itemDefaults?.data, { uri, position: at });
  const looked = async (name: string) => {
    const item = items.find(({ label }) => label === name)!;
    const resolved = await resolveCompletion(analyses, context, { ...item, data: itemDefaults!.data }, () => true, new AbortController().signal);
    return { listed: item.detail, title: resolved.detail, text: (resolved.documentation as MarkupContent | undefined)?.value };
  };
  for (const name of ["AdditionalLightShadow", "AdditionalLightRealtimeShadow", "ASU2"]) {
    const { listed, title, text } = await looked(name);
    assert.equal(listed, title);
    assert.equal(["```hlsl", title, "```", "", text].join("\n"), ((await hover(context, position(`${name}(1`)))!.contents as MarkupContent).value);
  }
  // Before a call, an intrinsic has no argument types.
  const intrinsic = await looked("atan2");
  assert.match(intrinsic.title!, /^\w+ atan2\(/);
  assert.match(intrinsic.text!, /The angle of the point/);
  assert.match((await looked("LONG")).title!, /^#define LONG\(x\) x = 1;/);
  assert.match((await looked("v")).text!, /^variable · .*Main\.shader:13/);
  assert.equal((await looked("true")).text, undefined);
});

test("the parameters of a call come with what the hover says the function is", async (t) => {
  const { context, position } = await opened(t);
  const both = async (call: string) => {
    const help = await signatureHelp(context, position(call, call.length));
    const text = ((await hover(context, position(call)))!.contents as MarkupContent).value;
    return { about: (help!.signatures[0].documentation as MarkupContent | undefined)?.value, hovered: text.slice(text.indexOf("\n```\n\n") + 6) };
  };
  for (const [call, next] of [["AdditionalLightShadow(", "function · "], ["AdditionalLightRealtimeShadow(", "function · "], ["atan2(", "[Microsoft HLSL]"]]) {
    const { about, hovered } = await both(call);
    assert.ok(about);
    assert.ok(hovered.startsWith(`${about}\n\n${next}`), hovered);
  }
  setLanguage("ko");
  t.after(() => setLanguage(undefined));
  assert.match((await both("atan2(")).about!, /사분면/);
  setLanguage(undefined);
  // The user's own function has the name of a described one by chance.
  assert.equal((await both("ASU2(1")).about, undefined);
  assert.match((await both("LONG(")).about!, /Main\.shader:11/);
});

test("inlay hints follow their settings", async (t) => {
  const { context } = await opened(t);
  const range = { start: { line: 0, character: 0 }, end: { line: 99, character: 0 } };
  assert.deepEqual(await inlayHints(context, range, { endif: false, macroTypes: false }), []);
  assert.deepEqual(await inlayHints(context, range, undefined), []);
});
