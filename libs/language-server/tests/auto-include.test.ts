import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { SourceFile } from "@clerin/shader-engine/text/source-file";
import { LanguageService } from "@clerin/shader-engine/language-service/language-service";
import { autoInclude, includeSetOf, trialSourceChanged } from "../src/indexing/auto-include";
import { includeCatalog } from "../src/indexing/include-plans";
import { buildProjectIndex } from "../src/indexing/project-index";
import { diskProjectHost, ProjectFiles } from "../src/project/project-files";
import { projectKeywords } from "../src/project/project-keywords";
import { testProject } from "./fixture-tree";

const fileId = "Assets/UsesLighting.shader";
const urp = "com.unity.render-pipelines.universal";
const lighting = `Packages/${urp}/ShaderLibrary/Lighting.hlsl`;
const core = `Packages/${urp}/ShaderLibrary/Core.hlsl`;
const realtime = `Packages/${urp}/ShaderLibrary/RealtimeLights.hlsl`;
const current = () => true;
const repo = path.resolve(fileURLToPath(import.meta.url), "../../../..");
const urpPackages = [urp, "com.unity.render-pipelines.core", "com.unity.render-pipelines.universal-config"].map((name) => ({
  name, version: `file:${name}`, source: "local" as const, path: path.join(repo, "Packages", name), readOnly: true,
}));
const shader = (body: string) => [
  'Shader "Test/UsesLighting" { SubShader { Pass {',
  "    HLSLPROGRAM",
  ...body.split("\n").map((line) => `    ${line}`),
  "    ENDHLSL",
  "} } }",
].join("\n");

async function prepare(project: ReturnType<typeof testProject>, inventory: string[], buffer: string) {
  const host = diskProjectHost(new ProjectFiles(project, process.platform));
  const profile = { host: null, keywords: projectKeywords(project, fileId) };
  const index = await buildProjectIndex({
    projectRoot: project.root, fileIds: inventory, openDocuments: new Map(), host,
    editorVersion: project.editorVersion ?? undefined, keywordsFor: (file) => projectKeywords(project, file.fileId), current,
  });
  assert.ok(index);
  const request = async (word: string, completion: boolean, text = buffer, list: { untried?: boolean; picked?: string } = {}) => {
    const file = new SourceFile(fileId, text);
    const offset = file.text.indexOf(word);
    assert.ok(offset >= 0);
    return autoInclude(index, project, process.platform, {
      kind: "autoInclude", fileId, positions: [file.positionOf(offset + (completion ? word.length : 0))],
      profile, openDocuments: new Map([[fileId, text]]), completion, ...list, currentIndex: false,
    }, current);
  };
  return { profile, host, request, index };
}

test("a cancelled include catalog never publishes partial rows and a finished one is reused", async (t) => {
  const header = "Assets/Shared.hlsl";
  const project = testProject(t, {
    ["Project/" + header]: "float SharedValue;",
    ["Project/" + fileId]: shader('#include "Shared.hlsl"'),
  });
  const index = await buildProjectIndex({
    projectRoot: project.root, fileIds: [header, fileId], openDocuments: new Map(),
    host: diskProjectHost(new ProjectFiles(project, process.platform)), keywordsFor: () => [], current,
  });
  assert.ok(index);
  const repeated = { ...index, units: Array(32).fill(index.units[0]) };
  let checked = 0;
  assert.equal(await includeCatalog(repeated, () => ++checked < 17), null);
  const catalog = await includeCatalog(repeated, current);
  assert.deepEqual(catalog?.get("SharedValue")?.map((row) => row.fileId), [header]);
  assert.equal(await includeCatalog(repeated, current), catalog);
});

test("URP GetMainLight really binds after the public lighting include edit", async (t) => {
  const project = testProject(t, {}, urpPackages, "d3d12");
  const text = shader("float4 frag() : SV_Target { return GetMainLight().distanceAttenuation; }");
  const { request, profile, host } = await prepare(project, [
    `Packages/${urp}/Shaders/Lit.shader`,
    `Packages/${urp}/Shaders/Terrain/TerrainDetailLit.shader`,
  ], text);
  const [suggestion] = await request("GetMainLight", false);
  assert.ok(suggestion, "the trial found a safe URP entry");
  assert.equal(suggestion.headers.at(-1), lighting);
  const original = new SourceFile(fileId, text);
  const insert = original.offsetOf(suggestion.insert);
  const edited = text.slice(0, insert) + suggestion.text + text.slice(insert);
  const service = new LanguageService({ ...host, editorVersion: project.editorVersion ?? undefined });
  service.setDocument(fileId, edited, 1);
  const source = new SourceFile(fileId, edited);
  const found = await service.definition(fileId, source.positionOf(source.text.indexOf("GetMainLight")), profile);
  assert.equal(found[0]?.fileId, realtime);
  assert.deepEqual(await request("GetMainLight", false, edited), []);
  // The include also gives a type to what was declared with an unknown one.
  const typedLight = shader("float4 frag() : SV_Target { Light l = GetMainLight(); return l.distanceAttenuation; }");
  for (const word of ["Light l", "GetMainLight"]) assert.equal((await request(word, false, typedLight))[0]?.headers.at(-1), lighting, word);
  // Letter by letter, as an editor asks: each letter tries a few headers and keeps what the earlier ones found.
  const headerOf = async (word: string, name: string, body: (typed: string) => string) => {
    let found: Awaited<ReturnType<typeof request>> = [];
    for (let end = 2; end <= word.length; end++) found = await request(word.slice(0, end), true, shader(body(word.slice(0, end))));
    return found.find((item) => item.name === name)?.headers.at(-1);
  };
  // Any case, from a later word on, macros with arguments, and names of the Core package, which come with URP's Core.hlsl.
  const expression = (typed: string) => `float4 frag() : SV_Target { return ${typed}; }`;
  const member = (typed: string) => `struct Attributes { float4 position : POSITION;\n${typed}\n};\nfloat4 frag() : SV_Target { return 0; }`;
  assert.equal(await headerOf("GetMainLi", "GetMainLight", expression), lighting);
  assert.equal(await headerOf("mainlight", "GetMainLight", expression), lighting);
  assert.equal(await headerOf("hclip", "TransformObjectToHClip", expression), core);
  assert.equal(await headerOf("sampletex", "SAMPLE_TEXTURE2D", expression), core);
  assert.equal(await headerOf("unity", "UNITY_VERTEX_INPUT_INSTANCE_ID", member), core);
});

test("the header offered is the one that shaders share, not one that also brings the name", async (t) => {
  const project = testProject(t, {}, urpPackages, "d3d12");
  const { request } = await prepare(project, ["Lit", "SimpleLit", "Utils/ScreenSpaceAmbientOcclusion", "Utils/ComputeScreenSpaceReflection"]
    .map((name) => `Packages/${urp}/Shaders/${name}.shader`), "");
  const map = "TEXTURE2D_ARGS(_Map, sampler_LinearClamp)";
  for (const [name, args, header] of [
    ["SampleSceneNormals", "0", "DeclareNormalsTexture"], ["SampleSceneDepth", "0", "DeclareDepthTexture"],
    ["UniversalFragmentPBR", "(InputData)0, (SurfaceData)0", "Lighting"], ["LightingLambert", "0, 0, 0", "Lighting"],
  ]) {
    const [found] = await request(name, false, shader(`#include "${core}"\nTexture2D _Map;\nfloat4 frag() : SV_Target { ${name}(${args}); return 0; }`));
    assert.equal(found?.headers.at(-1), `Packages/${urp}/ShaderLibrary/${header}.hlsl`, name);
  }
  // LitInput.hlsl brings this one, and Lit's material with it. Without Core.hlsl's macros the code cannot be checked, so no other header with a `Light` is tried.
  const none = async (word: string, body: string) => assert.deepEqual(await request(word, false, shader(body)), [], word);
  await none("SampleNormal", `#include "${core}"\nTexture2D _Map;\nfloat4 frag() : SV_Target { SampleNormal(0, ${map}); return 0; }`);
  await none("Light l", "TEXTURE2D(_Map);\nfloat4 frag() : SV_Target { Light l = GetMainLight(); return SAMPLE_TEXTURE2D(_Map, sampler_Map, 0); }");
});

test("the headers told for a name are those that a pass without other code reads", async (t) => {
  const needs = "Assets/Needs.hlsl";
  const project = testProject(t, { [`Project/${needs}`]: "V Doubled(V v) { return v; }" }, urpPackages, "d3d12");
  const { index } = await prepare(project, [needs, ...["Lit", "SimpleLit", "Utils/CopyDepth", "Utils/CoreBlit", "Utils/ScreenSpaceAmbientOcclusion"].map((name) => `Packages/${urp}/Shaders/${name}.shader`)], "");
  const told = async (name: string) => {
    const set = await includeSetOf(index, project, process.platform, name, current);
    return set && [set.verified, ...set.headers.map((id) => path.posix.basename(id, ".hlsl")), ...set.needs];
  };
  for (const [name, ...headers] of [
    ["TransformObjectToHClip", "Core"], ["GetMainLight", "Core", "Lighting"], ["UniversalFragmentPBR", "Core", "Lighting"],
    // GBufferOutput.hlsl brings it to more passes, for what else it has.
    ["PackNormalWSToTexture", "Core", "PackNormalsTexture"], ["SampleSceneDepth", "DeclareDepthTexture"], ["Vert", "Core", "Blit"],
  ]) assert.deepEqual(await told(name), [true, ...headers], name);
  assert.deepEqual(await told("Doubled"), [false, "Needs", "V"]);
  assert.equal(await told("NoSuchName"), null);
});

test("what an included header needs is included before it", async (t) => {
  const project = testProject(t, {}, urpPackages, "d3d12");
  const text = shader(`#pragma vertex vert\n#pragma fragment frag\n#include "${lighting}"\nfloat4 vert(float4 p : POSITION) : SV_POSITION { return p; }\nfloat4 frag() : SV_Target { return GetMainLight().distanceAttenuation; }`);
  const { request, profile, host } = await prepare(project, [`Packages/${urp}/Shaders/Lit.shader`], text);
  const [found, ...others] = await request(`"${lighting}"`, false);
  assert.deepEqual([found?.headers, found?.text, others], [[core], `    #include "${core}"\n`, []]);
  const service = new LanguageService({ ...host, declarations: () => null, packageContext: async () => null, ready: async () => undefined });
  const needs = async (version: number, source: string) => {
    service.setDocument(fileId, source, version);
    return (await service.fileView(fileId, profile))!.diagnostics!.filter(({ code }) => code === "HLSL_HEADER_NEEDS").length;
  };
  const at = new SourceFile(fileId, text).offsetOf(found.insert);
  assert.deepEqual([await needs(1, text), await needs(2, text.slice(0, at) + found.text + text.slice(at))], [1, 0]);
});

test("a variable that a shader declares itself gets a header of the project, never one of a package's shader", async (t) => {
  const shared = "Assets/SharedInput.hlsl";
  const project = testProject(t, { [`Project/${shared}`]: "float4 _Shared;" }, urpPackages, "d3d12");
  const { request } = await prepare(project, [shared, `Packages/${urp}/Shaders/Terrain/TerrainLit.shader`], "");
  const headersOf = async (read: string, properties = "", completion = false) => (await request(read, completion,
    shader(`#include "${core}"\nfloat4 frag() : SV_Target { return ${read}(sampler_LinearClamp, 0); }`).replace("SubShader", `Properties { ${properties} } SubShader`)))
    .map(({ name, headers }) => `${name} ${headers.at(-1)}`);
  const map = '_MainTex ("a", 2D) = "white" {}';
  // The terrain's own header declares both, and both would bind.
  for (const properties of ["", map]) assert.deepEqual(await headersOf("_MainTex.Sample", properties), []);
  assert.deepEqual(await headersOf("_Control.Sample"), []);
  assert.ok(!(await headersOf("_MainT", "", true)).some((found) => found.startsWith("_MainTex ")));
  assert.deepEqual(await headersOf("_Shared + float4", '_Shared ("a", Color) = (1, 1, 1, 1)'), [`_Shared ${shared}`]);
});

test("each letter of a word goes on with other headers and keeps what the earlier ones found", async (t) => {
  const names = ["One", "Two", "Three", "Four", "Five"];
  const headers = names.map((name) => `Assets/${name}.hlsl`);
  const project = testProject(t, Object.fromEntries(names.map((name, i) => [`Project/${headers[i]}`, `float Shared${name}() { return 1; }`])));
  const { request } = await prepare(project, headers, "");
  const found = async (typed: string) => (await request(typed, true, shader(`float4 frag() : SV_Target { return ${typed}; }`))).length;
  // How many headers one letter tries depends on the time they take, but it is never none.
  const counts: number[] = [];
  for (const typed of ["sh", "sha", "shar", "share", "shared"]) counts.push(await found(typed));
  assert.ok(counts.every((count, i) => count > i), counts.join());
});

test("a name typed to its end is offered however many longer names there are", async (t) => {
  const many = "Assets/Many.hlsl";
  const one = "Assets/One.hlsl";
  const project = testProject(t, {
    [`Project/${many}`]: Array.from({ length: 30 }, (_, i) => `float Lamp${i}() { return 1; }`).join("\n"),
    [`Project/${one}`]: "struct Lamp { float3 color; };",
    "Project/Assets/Uses.shader": shader('#include "Many.hlsl"\nfloat4 frag() : SV_Target { return Lamp1(); }'),
  });
  const { request } = await prepare(project, [many, one, "Assets/Uses.shader"], "");
  const found = async (typed: string) => (await request(typed, true, shader(`float4 frag() : SV_Target { ${typed} }`))).map(({ name }) => name);
  assert.ok(!(await found("Lam")).includes("Lamp"));
  assert.equal((await found("Lamp"))[0], "Lamp");
});

test("an included but inactive name and a header that changes existing bindings get no edit", async (t) => {
  const gated = "Assets/Gated.hlsl";
  const collision = "Assets/Collision.hlsl";
  const overload = "Assets/Overload.hlsl";
  const project = testProject(t, {
    [`Project/${gated}`]: "#if defined(ENABLE_LIGHT)\nfloat GatedLight() { return 1; }\n#endif\n",
    [`Project/${collision}`]: "#define Existing 9\nfloat ClashLight() { return 1; }\n",
    [`Project/${overload}`]: "float Existing(float x) { return x; }\nfloat NewLight() { return 1; }\n",
    "Project/Assets/KeywordHost.shader": shader('#pragma multi_compile ENABLE_LIGHT DISABLE_LIGHT\n#include "Gated.hlsl"\nfloat value;'),
  });
  const text = shader('#include "Gated.hlsl"\nfloat Existing = 0;\nfloat frag() : SV_Target { return GatedLight() + Existing; }');
  const { request } = await prepare(project, [gated, collision, overload, "Assets/KeywordHost.shader"], text);
  assert.deepEqual(await request("GatedLight", false), []);
  assert.deepEqual(await request("GatedLi", true, text.replace("GatedLight", "GatedLi")), []);
  assert.deepEqual(await request("ClashLight", false, text.replace("GatedLight", "ClashLight")), []);
  assert.deepEqual(await request("NewLight", false,
    shader("float Existing(int x) { return x; }\nfloat frag() : SV_Target { return NewLight() + Existing(1.0); }")), []);
});

test("include trials keep their sources and read a changed file again", async (t) => {
  const header = "Assets/Shared.hlsl";
  const other = "Assets/Uses.shader";
  const project = testProject(t, {
    ["Project/" + header]: "float SharedValue;",
    ["Project/" + other]: shader('#include "Assets/Shared.hlsl"\nfloat4 frag() : SV_Target { return SharedValue; }'),
  });
  const text = (body: string) => shader(`float4 frag() : SV_Target { return ${body}; }`);
  const { request } = await prepare(project, [header, other], text("SharedVal"));
  const found = async (word: string, body = word) => (await request(word, true, text(body))).map(({ name, headers }) => [name, ...headers]);
  assert.deepEqual(await found("SharedVal"), [["SharedValue", header]]);
  // Two at once try their own texts.
  assert.deepEqual(await Promise.all([found("SharedVal"), found("SharedV")]), [[["SharedValue", header]], [["SharedValue", header]]]);
  fs.writeFileSync(path.join(project.root, ...header.split("/")), "float OtherValue;");
  trialSourceChanged(project.root, header);
  assert.deepEqual(await found("SharedVal"), []);
});

test("a completion list has the names of the project's own headers at once, and an include for the one that is picked", async (t) => {
  const own = "Assets/MyInput.hlsl";
  const clash = "Assets/Clash.hlsl";
  const project = testProject(t, {
    [`Project/${own}`]: "struct InitializeOutput { float3 color; };\nvoid InitializeSurface(float2 uv, out InitializeOutput o) { o = (InitializeOutput)0; }",
    [`Project/${clash}`]: "#define Existing 9\nfloat InitializeClash() { return 1; }",
  }, urpPackages, "d3d12");
  const { request } = await prepare(project, [own, clash, `Packages/${urp}/Shaders/Lit.shader`], "");
  const text = (typed: string) => shader(`#include "${core}"\nfloat Existing;\nfloat4 frag() : SV_Target { ${typed} return Existing; }`);
  const list = await request("Initialize", true, text("Initialize"), { untried: true });
  const names = list.map(({ name }) => name);
  assert.deepEqual(names.slice(0, 3).sort(), ["InitializeClash", "InitializeOutput", "InitializeSurface"], "the project's own go first");
  assert.ok(names.includes("InitializeBRDFData"), "then those of public headers");
  assert.deepEqual(list.filter(({ name }) => names.slice(0, 3).includes(name)).map(({ tried }) => tried), [false, false, false]);
  // The editor asks for the picked one with the word typed so far, or with the name already in its place.
  for (const typed of ["Initialize", "InitializeSurface"]) {
    const found = await request("Initialize", true, text(typed), { picked: "InitializeSurface" });
    assert.deepEqual(found.map(({ name, headers, tried }) => [name, ...headers, tried]), [["InitializeSurface", own, true]], typed);
  }
  assert.deepEqual(await request("Initialize", true, text("Initialize"), { picked: "InitializeClash" }), []);
  assert.ok(!(await request("Initialize", true, text("Initialize"), { untried: true })).some(({ name }) => name === "InitializeClash"), "a refused one is gone");
  // Only types where a type is written, and nothing where a name is made up.
  const kinds = async (typed: string) => new Set((await request("Initialize", true, text(typed), { untried: true })).filter(({ tried }) => !tried).map(({ kind }) => kind));
  assert.deepEqual([...await kinds("const Initialize")], ["struct"]);
  assert.deepEqual([...await kinds("float Initialize")], []);
});
