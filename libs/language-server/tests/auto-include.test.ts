import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { SourceFile } from "@clerin/shader-engine/text/source-file";
import { LanguageService } from "@clerin/shader-engine/language-service/language-service";
import { autoInclude, includeCatalog, trialSourceChanged } from "../src/indexing/auto-include";
import { buildProjectIndex } from "../src/indexing/project-index";
import { diskProjectHost, ProjectFiles } from "../src/project/project-files";
import { projectKeywords } from "../src/project/project-keywords";
import { testProject } from "./fixture-tree";

const fileId = "Assets/UsesLighting.shader";
const urp = "com.unity.render-pipelines.universal";
const lighting = `Packages/${urp}/ShaderLibrary/Lighting.hlsl`;
const realtime = `Packages/${urp}/ShaderLibrary/RealtimeLights.hlsl`;
const current = () => true;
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
  const request = async (word: string, completion: boolean, text = buffer) => {
    const file = new SourceFile(fileId, text);
    const offset = file.text.indexOf(word);
    assert.ok(offset >= 0);
    return autoInclude(index, project, process.platform, {
      kind: "autoInclude", fileId, positions: [file.positionOf(offset + (completion ? word.length : 0))],
      profile, openDocuments: new Map([[fileId, text]]), completion, currentIndex: false,
    }, current);
  };
  return { profile, host, request };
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
  const repo = path.resolve(fileURLToPath(import.meta.url), "../../../..");
  const packages = [urp, "com.unity.render-pipelines.core", "com.unity.render-pipelines.universal-config"].map((name) => ({
    name, version: `file:${name}`, source: "local", path: path.join(repo, "Packages", name), readOnly: true,
  }));
  const project = testProject(t, {}, packages, "d3d12");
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
  const completions = await request("GetMainLi", true, text.replace("GetMainLight", "GetMainLi"));
  assert.equal(completions.find((item) => item.name === "GetMainLight")?.headers.at(-1), lighting);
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
