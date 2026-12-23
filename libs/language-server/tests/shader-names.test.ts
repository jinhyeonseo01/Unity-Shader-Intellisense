import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { runIndexJob } from "../src/indexing/index-job";
import { searchIndex } from "../src/indexing/index-search";
import { scanShaderFind } from "../src/indexing/csharp-shader-find";
import type { NameSite } from "../src/indexing/shader-links";
import { testProject, writeFile } from "./fixture-tree";

const shader = "Assets/Base.shader";
const consumer = "Assets/Consumer.shader";
const script = "Assets/ShaderLoader.cs";
const base = 'Shader "Links/Nested/Base" { SubShader { Pass { Name "Forward" } } }';
const use = [
  'Shader "Links/Consumer" {',
  '  SubShader { UsePass "Links/Nested/Base/FORWARD" UsePass "Links/Nested/Base/ABSENT" }',
  '  Fallback "Links/Nested/Base"',
  '  Fallback "Links/Missing"',
  '  Dependency "BaseMapShader" = "Links/Nested/Base"',
  '}',
].join("\n");
const cs = [
  'using UnityEngine;',
  'class Loader {',
  '  object Get() => global::UnityEngine.Shader.Find("Links/Nested/Base");',
  '  object Qualified() => global::UnityEngine.Shader.Find(name: @"Links/Nested/Base");',
  '  object Other() => service.Shader.Find("Links/Nested/Base");',
  '  string Decoy() => """Shader.Find("Links/Nested/Base")""";',
  '  // Shader.Find("Links/Nested/Base")',
  '}',
].join("\n");
const always = () => true;
const select = ({ fileId, line, col }: NameSite) => ({ fileId, line, col });

test("project shader names bind segmented references and revalidate closed text before renaming", async (t) => {
  const project = testProject(t, { ["Project/" + shader]: base, ["Project/" + consumer]: use, ["Project/" + script]: cs });
  const job = { project, platform: process.platform, openDocuments: new Map<string, string>() };
  const index = await runIndexJob(job, null, always);
  assert.ok(index);
  const ask = async (query: Parameters<typeof searchIndex>[3]) => {
    const result = await searchIndex(index, project, process.platform, query, always);
    assert.equal(result.kind, "shaderName");
    return result;
  };
  const [shaderDecl, passDecl] = index.names.sites.get(shader)!;
  const [sourceName, passName] = index.names.sites.get(consumer)!.filter((site) => site.kind.startsWith("use"));
  const common = { kind: "shaderName" as const };
  assert.deepEqual((await ask({ ...common, ...select(sourceName), action: "definition" })).locations, [shaderDecl]);
  assert.deepEqual((await ask({ ...common, ...select(passName), action: "definition" })).locations, [passDecl]);
  assert.equal((await ask({ ...common, ...select(shaderDecl), action: "references" })).locations?.filter((site) => site.kind === "find").length, 2);
  assert.deepEqual((await ask({ ...common, fileId: consumer, action: "diagnostics", unity: [] })).diagnostics?.map((row) => row.code),
    ["SL_USEPASS_NOT_FOUND", "SL_FALLBACK_NOT_FOUND"]);
  const passEdit = await ask({ ...common, ...select(passDecl), action: "rename", newName: "Lighting", open: new Map() });
  assert.deepEqual(passEdit.edits?.map(({ edits }) => edits.map((edit) => edit.newText)), [["Lighting"], ["LIGHTING"]]);
  const nameEdit = await ask({ ...common, ...select(shaderDecl), action: "rename", newName: "Links/Renamed", open: new Map() });
  assert.deepEqual(nameEdit.edits?.map(({ fileId, edits }) => [fileId, edits.length]), [[shader, 1], [consumer, 4], [script, 2]]);
  assert.equal((await ask({ ...common, ...select(shaderDecl), action: "rename", newName: "Links/Missing", open: new Map() })).edits, undefined);
  writeFile(path.join(project.root, script), cs + "\n// New disk contents");
  assert.equal((await ask({ ...common, ...select(shaderDecl), action: "rename", newName: "Links/Renamed", open: new Map() })).edits, undefined);
  const updated = await runIndexJob(job, index, always);
  assert.ok(updated);
  const destination = path.join(project.root, script);
  fs.chmodSync(destination, 0o444);
  try {
    const readOnly = await searchIndex(updated, project, process.platform,
      { ...common, ...select(shaderDecl), action: "rename", newName: "Links/Renamed", open: new Map() }, always);
    assert.equal(readOnly.kind, "shaderName");
    assert.equal(readOnly.edits, undefined);
  } finally {
    fs.chmodSync(destination, 0o666);
  }
});

test("UsePass exposes each SubShader's last match and refuses ambiguous edits", async (t) => {
  const repeated = 'Shader "Links/Nested/Base" { SubShader { Pass { Name "FORWARD" } Pass { Name "Forward" } } SubShader { Pass { Name "Forward" } } }';
  const project = testProject(t, { ["Project/" + shader]: repeated, ["Project/" + consumer]: use });
  const job = { project, platform: process.platform, openDocuments: new Map<string, string>() };
  const index = await runIndexJob(job, null, always);
  assert.ok(index);
  const pass = index.names.sites.get(consumer)!.find((site) => site.kind === "usePass")!;
  const request = { kind: "shaderName" as const, ...select(pass) };
  const found = await searchIndex(index, project, process.platform, { ...request, action: "definition" }, always);
  assert.equal(found.kind, "shaderName");
  assert.deepEqual(found.locations, index.names.sites.get(shader)!.slice(-2));
  const renamed = await searchIndex(index, project, process.platform,
    { ...request, action: "rename", newName: "NEW", open: new Map() }, always);
  assert.equal(renamed.kind, "shaderName");
  assert.equal(renamed.edits, undefined);
});

test("an indirect Pass through Fallback cannot be declared missing or silently omitted by renaming", async (t) => {
  const project = testProject(t, {
    ["Project/" + shader]: base,
    ["Project/" + consumer]: 'Shader "Links/Consumer" { SubShader { UsePass "Links/Middle/FORWARD" UsePass "Links/Middle/WRONG" } }',
    "Project/Assets/Middle.shader": 'Shader "Links/Middle" { Fallback "Links/Nested/Base" }',
  });
  const index = await runIndexJob({ project, platform: process.platform, openDocuments: new Map() }, null, always);
  assert.ok(index);
  const diagnostics = await searchIndex(index, project, process.platform,
    { kind: "shaderName", action: "diagnostics", fileId: consumer, unity: [] }, always);
  assert.equal(diagnostics.kind, "shaderName");
  assert.deepEqual(diagnostics.diagnostics?.map(({ value }) => value), ["Links/Middle/WRONG"]);
  const pass = index.names.sites.get(shader)!.find(({ kind }) => kind === "pass")!;
  const rename = await searchIndex(index, project, process.platform,
    { kind: "shaderName", action: "rename", ...select(pass), newName: "Changed", open: new Map() }, always);
  assert.equal(rename.kind, "shaderName");
  assert.equal(rename.edits, undefined);
});

test("Shader.Find recognizes supported literal spellings and skips strings, comments, and shadowed receivers", () => {
  const found = scanShaderFind(cs + [
    'class More {',
    '  object Unicode() => UnityEngine.Shader.Find("Links/\\u0042ase");',
    '  object Raw() => UnityEngine.Shader.Find("""Links/Raw""");',
    '  object Dynamic(string part) => Shader.Find("Links/" + part);',
    '  string Literal() => $"Before {Format("Shader.Find(ignored)") } after";',
    '  object Later() => UnityEngine.Shader.Find("Links/Later");',
    '}',
  ].join("\n"));
  assert.deepEqual(found.calls.map((call) => [call.name, call.receiver]),
    [["Links/Nested/Base", "global"], ["Links/Nested/Base", "global"], ["Links/Base", "qualified"],
      ["Links/Raw", "qualified"], ["Links/Later", "qualified"]]);
  assert.deepEqual(scanShaderFind('using UnityEngine; class C { object F(Other Shader) => Shader.Find("Other"); }').calls, []);
  assert.deepEqual(scanShaderFind('using Shader = Other; class C { object F() => Shader.Find("Other"); }').calls, []);
  assert.deepEqual(scanShaderFind('class C { object F(Other UnityEngine) => UnityEngine.Shader.Find("Other"); }').calls, []);
});

test("Shader.Find completion probes the live buffer against the last indexed names", async (t) => {
  const project = testProject(t, { ["Project/" + shader]: base, ["Project/" + script]: "class Loader {}" });
  const index = await runIndexJob({ project, platform: process.platform, openDocuments: new Map() }, null, always);
  assert.ok(index);
  const text = 'class Loader { object Get() => global::UnityEngine.Shader.Find("Links/Nest"); }';
  const query = { kind: "shaderName" as const, action: "complete" as const, fileId: script, line: 1,
    col: text.indexOf("Links/Nest") + "Links/Nest".length + 1, text, unity: [] };
  const result = await searchIndex(index, project, process.platform, query, always);
  assert.equal(result.kind, "shaderName");
  assert.deepEqual(result.names, ["Links/Nested/Base"]);
  const unrelated = await searchIndex(index, project, process.platform, { ...query, text: "// " + text, col: query.col + 3 }, always);
  assert.equal(unrelated.kind, "shaderName");
  assert.equal(unrelated.site, undefined);
});

test("names that only Unity knows are offered and are not missing", async (t) => {
  const text = [
    'Shader "Links/Consumer" {',
    '  SubShader { UsePass "Legacy Shaders/Diffuse/ANY" UsePass "Links/Nested/Base/ABSENT" }',
    '  Fallback "Shader Graphs/Water"',
    '  Fallback "Gone"',
    '  Dependency "BaseMapShader" = "Links/Nested/Base"',
    '}',
  ].join("\n");
  // As it is typed.
  const live = text.replace('= "Links/Nested/Base"', '= ""');
  const finder = 'class Loader { object Get() => global::UnityEngine.Shader.Find("Shader Graphs/Water"); object No() => global::UnityEngine.Shader.Find("Gone"); }';
  const project = testProject(t, { ["Project/" + shader]: base, ["Project/" + consumer]: text, ["Project/" + script]: finder });
  const index = await runIndexJob({ project, platform: process.platform, openDocuments: new Map() }, null, always);
  assert.ok(index);
  const unity = ["Legacy Shaders/Diffuse", "Shader Graphs/Water"];
  const ask = async (query: Parameters<typeof searchIndex>[3]) => {
    const result = await searchIndex(index, project, process.platform, query, always);
    assert.equal(result.kind, "shaderName");
    return result;
  };
  const missing = async (fileId: string, known: string[]) => (await ask({ kind: "shaderName", action: "diagnostics", fileId, unity: known })).diagnostics?.map(({ value }) => value);
  assert.deepEqual(await missing(consumer, unity), ["Links/Nested/Base/ABSENT", "Gone"]);
  assert.deepEqual(await missing(script, unity), ["Gone"]);
  assert.deepEqual(await missing(script, []), ["Shader Graphs/Water", "Gone"]);

  const offered = async (line: number, after: string) =>
    (await ask({ kind: "shaderName", action: "complete", fileId: consumer, line, col: live.split("\n")[line - 1].indexOf(after) + after.length + 1, text: live, unity }));
  assert.deepEqual((await offered(3, 'Fallback "')).names, ["Legacy Shaders/Diffuse", "Links/Consumer", "Links/Nested/Base", "Shader Graphs/Water"]);
  const partial = await offered(3, 'Fallback "Shader G');
  assert.deepEqual([partial.names, partial.site?.length], [["Shader Graphs/Water"], "Shader Graphs/Water".length]);
  assert.deepEqual((await offered(5, '= "')).names?.length, 4);
  assert.deepEqual((await offered(2, 'UsePass "')).names, ["Legacy Shaders/Diffuse/", "Links/Nested/Base/FORWARD", "Shader Graphs/Water/"]);
  assert.equal((await offered(2, "SubShader")).names, undefined);
});

test("a lexical match does not authorize rewriting a C# receiver resolved in another file", async (t) => {
  const project = testProject(t, {
    ["Project/" + shader]: base,
    ["Project/" + script]: 'using UnityEngine; partial class Loader { object Get() => Shader.Find("Links/Nested/Base"); }',
    "Project/Assets/Loader.Other.cs": "partial class Loader { CustomApi Shader; }",
  });
  const index = await runIndexJob({ project, platform: process.platform, openDocuments: new Map() }, null, always);
  assert.ok(index);
  const [declaration] = index.names.sites.get(shader)!;
  const renamed = await searchIndex(index, project, process.platform, {
    kind: "shaderName", ...select(declaration), action: "rename", newName: "Links/Changed", open: new Map(),
  }, always);
  assert.equal(renamed.kind, "shaderName");
  assert.equal(renamed.edits, undefined);
});

const shaderGuid = "a".repeat(32);
const childGuid = "b".repeat(32);
const parentGuid = "c".repeat(32);
const meta = (guid: string) => "fileFormatVersion: 2\nguid: " + guid + "\n";
const pointer = (guid: string, fileId = "2100000") => "{fileID: " + fileId + ", guid: " + guid + ", type: 2}";
const material = (name: string, parent: string, keywords = "  m_ValidKeywords: []\n  m_InvalidKeywords: []") => [
  "%YAML 1.1",
  "--- !u!21 &2100000",
  "Material:",
  "  m_Name: " + name,
  "  m_Shader: " + pointer(shaderGuid, "4800000"),
  "  m_Parent: " + parent,
  keywords,
].join("\n");

test("material GUID chains track project roots, open edits, cycles, and duplicate assets", async (t) => {
  const make = (label: string) => testProject(t, {
    ["Project/" + shader]: base, ["Project/" + shader + ".meta"]: meta(shaderGuid),
    "Project/Assets/Parent.mat": material(label, "{fileID: 0}", "  m_ValidKeywords:\n  - PARENT"),
    "Project/Assets/Parent.mat.meta": meta(parentGuid),
    "Project/Assets/Child.mat": material("Child", pointer(parentGuid), "  m_ValidKeywords: []"),
    "Project/Assets/Child.mat.meta": meta(childGuid),
  });
  const [first, second] = [make("First"), make("Second")];
  const get = async (project: typeof first, openAssets = new Map<string, string>()) => {
    const index = await runIndexJob({ project, platform: process.platform, openDocuments: new Map(), openAssets }, null, always);
    assert.ok(index);
    const result = await searchIndex(index, project, process.platform, { kind: "material", guid: childGuid }, always);
    assert.equal(result.kind, "material");
    return result.material;
  };
  assert.deepEqual((await get(first)).chain.map((row) => [row.name, row.shaderPath, row.validKeywords]),
    [["Child", shader, []], ["First", shader, ["PARENT"]]]);
  assert.equal((await get(second)).chain[1].name, "Second");
  const index = await runIndexJob({ project: first, platform: process.platform, openDocuments: new Map() }, null, always);
  assert.ok(index);
  const byShader = await searchIndex(index, first, process.platform, { kind: "shaderMaterials", shader }, always);
  assert.equal(byShader.kind, "shaderMaterials");
  assert.deepEqual(byShader.found.materials.map((row) => row.guid).sort(), [childGuid, parentGuid]);
  assert.equal(byShader.found.complete, true);
  const cycle = await get(first, new Map([["Assets/Parent.mat", material("Edited", pointer(childGuid), "")]]));
  assert.equal(cycle.status, "cycle");
  assert.equal(cycle.chain[1].validKeywords, null);
  fs.renameSync(path.join(first.root, "Assets/Parent.mat"), path.join(first.root, "Assets/Moved.mat"));
  fs.renameSync(path.join(first.root, "Assets/Parent.mat.meta"), path.join(first.root, "Assets/Moved.mat.meta"));
  assert.equal((await get(first)).chain[1].path, "Assets/Moved.mat");
  writeFile(path.join(first.root, "Assets/Duplicate.mat"), material("Duplicate", "{fileID: 0}"));
  writeFile(path.join(first.root, "Assets/Duplicate.mat.meta"), meta(parentGuid));
  assert.equal((await get(first)).status, "ambiguous");
});

test("unindexed materials limit enumeration without erasing resolvable GUID chains", async (t) => {
  const project = testProject(t, {
    ["Project/" + shader]: base, ["Project/" + shader + ".meta"]: meta(shaderGuid),
    "Project/Assets/Child.mat": material("Child", "{fileID: 0}"),
    "Project/Assets/Child.mat.meta": meta(childGuid),
    "Project/Assets/NoMeta.mat": material("NoMeta", "{fileID: 0}"),
  });
  const check = async () => {
    const index = await runIndexJob({ project, platform: process.platform, openDocuments: new Map() }, null, always);
    assert.ok(index);
    const byShader = await searchIndex(index, project, process.platform, { kind: "shaderMaterials", shader }, always);
    assert.equal(byShader.kind, "shaderMaterials");
    assert.deepEqual(byShader.found.materials.map(({ name }) => name), ["Child"]);
    assert.equal(byShader.found.complete, false);
    const child = await searchIndex(index, project, process.platform, { kind: "material", guid: childGuid }, always);
    assert.equal(child.kind, "material");
    assert.equal(child.material.status, "resolved");
    const unknown = await searchIndex(index, project, process.platform, { kind: "material", guid: parentGuid }, always);
    assert.equal(unknown.kind, "material");
    assert.equal(unknown.material.status, "incomplete");
  };
  await check();
  writeFile(path.join(project.root, "Assets/NoMeta.mat.meta"), "guid: invalid\n");
  await check();
  writeFile(path.join(project.root, "Assets/NoMeta.mat.meta"), meta("d".repeat(32)));
  writeFile(path.join(project.root, "Assets/NoMeta.mat"), material("InvalidShader", "{fileID: 0}").replace(pointer(shaderGuid, "4800000"), "invalid"));
  await check();
});
