import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { ROLE_CODE } from "@clerin/shader-engine/services/file-view";
import { ProjectAnalyses } from "../src/project/project-analyses";
import { readUnityProject } from "../src/project/unity-project";
import { fixtureTree, packageJson, unityProject } from "./fixture-tree";

const packageName = "com.example.shared";
const packageHeader = `Packages/${packageName}/Header.hlsl`;
const assetHeader = "Assets/Shaders/Local.hlsl";
const shader = "Assets/Shaders/Closed.Shader";

function projectSources(tag: string): Record<string, string> {
  const cache = `${tag}/Library/PackageCache/${packageName}@abcd`;
  return {
    ...unityProject(tag),
    [`${tag}/Packages/manifest.json`]: JSON.stringify({ dependencies: { [packageName]: "1.0.0" } }),
    [`${tag}/Packages/packages-lock.json`]: JSON.stringify({ dependencies: {
      [packageName]: { version: "1.0.0", depth: 0, source: "registry", dependencies: {} },
    } }),
    [`${cache}/package.json`]: packageJson(packageName, "1.0.0"),
    [`${cache}/Header.hlsl`]: `float Package${tag}() { return 1; }`,
    [`${tag}/${assetHeader}`]: `float Local${tag}() { return Package${tag}(); }`,
    [`${tag}/Assets/Shaders/Actual.inc`]: `float Extra${tag}() { return 1; }`,
    [`${tag}/Assets/Unhosted.hlsl`]: `float Unhosted${tag};`,
    [`${tag}/Assets/Note.txt`]: "Only the shader source roots are inventoried.",
    [`${tag}/Library/UnresolvedCopy.hlsl`]: "float OutsideTheResolvedRoots;",
    [`${tag}/${shader}`]: [
      'Shader "Test/Closed" { SubShader { Pass {',
      "HLSLPROGRAM",
      `#include "${packageHeader}"`,
      '#include "Local.hlsl"',
      '#include "Actual.inc"',
      "#if 0",
      '#include "../Unhosted.hlsl"',
      "#endif",
      `float Entry${tag}() { return Local${tag}() + Extra${tag}(); }`,
      "ENDHLSL",
      "} } }",
    ].join("\n"),
  };
}

const read = (root: string) => readUnityProject(root, { editorPath: null, platform: "d3d12" }, {
  platform: "linux", env: {}, home: path.join(root, "no-hub"),
});

test("full indices include closed shaders, resolved packages and their references without crossing project roots", async (t) => {
  const root = fixtureTree(t, { ...projectSources("First"), ...projectSources("Second") });
  const roots = [path.join(root, "First"), path.join(root, "Second")];
  const analyses = new ProjectAnalyses(roots.map(read), process.platform);
  const results = await Promise.all(roots.map((projectRoot) => analyses.projectIndex(projectRoot)));
  for (const [i, index] of results.entries()) {
    const tag = i === 0 ? "First" : "Second";
    const other = i === 0 ? "Second" : "First";
    assert.ok(index);
    assert.equal(index.projectRoot, roots[i]);
    assert.deepEqual([...index.files.keys()], [
      "Assets/Shaders/Actual.inc", shader, assetHeader, "Assets/Unhosted.hlsl", packageHeader,
    ]);
    assert.deepEqual(index.unreadableFiles, []);
    assert.deepEqual(index.units.map(({ fileId, pass }) => [fileId, pass]), [
      [shader, { subShader: 0, pass: 0 }], ["Assets/Unhosted.hlsl", null],
    ]);
    const [program] = index.units;
    assert.ok(index.files.get(shader)?.some(({ targetFileId }) => targetFileId === "Assets/Unhosted.hlsl"));
    assert.ok(!program.includes.some(({ targetFileId }) => targetFileId === "Assets/Unhosted.hlsl"));
    assert.ok(program.dependencies.has(packageHeader));
    const packageSymbols = program.files.get(packageHeader)?.symbols;
    assert.deepEqual(packageSymbols?.map(([, , row]) => row[2]), [`Package${tag}`]);
    const packageId = packageSymbols![0][1];
    assert.ok(program.files.get(assetHeader)?.occurrences.some(([, , , , , id, role]) => id === packageId && role === ROLE_CODE.call));
    assert.ok(![...program.files.values()].some(({ symbols }) => symbols.some(([, , row]) => row[2].endsWith(other))));
  }
  assert.equal(await analyses.projectIndex(root), null);
});

test("a full rebuild takes the open buffer and returns to the disk after close", async (t) => {
  const root = fixtureTree(t, projectSources("Game"));
  const projectRoot = path.join(root, "Game");
  const analyses = new ProjectAnalyses([read(projectRoot)], process.platform);
  const uri = pathToFileURL(path.join(projectRoot, assetHeader)).href;
  const symbols = async () => {
    const index = await analyses.projectIndex(projectRoot);
    const file = index?.units.find(({ fileId }) => fileId === shader)?.files.get(assetHeader);
    assert.ok(file);
    return file.symbols.map(([, , row]) => row[2]);
  };
  analyses.setDocument(uri, "float LocalGame() { return PackageGame(); }\nfloat Unsaved;", 1);
  assert.deepEqual(await symbols(), ["LocalGame", "Unsaved"]);
  analyses.closeDocument(uri);
  assert.deepEqual(await symbols(), ["LocalGame"]);
  assert.equal(await analyses.projectIndex(projectRoot, () => false), null);
});
