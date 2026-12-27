import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import type { UnityProject } from "../src/protocol";
import { readPlayer } from "../src/project/player-settings";
import { ProjectAnalyses } from "../src/project/project-analyses";
import { diskProjectHost, ProjectFiles } from "../src/project/project-files";
import { fixtureTree, unityProject, writeFile } from "./fixture-tree";

const EDITOR_RESOURCES = process.platform === "darwin" ? "Unity.app/Contents/Resources" : "Editor/Data/Resources";

// A project with an embedded package, a package in Library/PackageCache and an editor.
function projectAt(root: string): UnityProject {
  return {
    root: path.join(root, "Project"),
    editorVersion: "6000.7.0f1",
    editorPath: path.join(root, "Editor"),
    packages: [
      { name: "com.example.embedded", version: "file:Embedded", source: "embedded", path: path.join(root, "Project", "Packages", "Embedded"), readOnly: false },
      { name: "com.example.cached", version: "1.0.0", source: "registry", path: path.join(root, "Project", "Library", "PackageCache", "com.example.cached@1a2b"), readOnly: true },
      { name: "com.example.missing", version: "1.0.0", source: "registry", path: null, readOnly: true },
    ],
    rendering: {
      qualityLevels: [], quality: null, pipelineAsset: null, source: "none", notice: null,
      platform: { id: "d3d12", source: "editor-default" }, renderer: null, globalSettings: null, volumeProfile: null, environment: null, unknownValues: [], player: readPlayer(undefined), keywords: ["@platform:d3d12"], files: [],
    },
  };
}

test("file ids map to the folders Unity resolved and back", (t) => {
  const root = fixtureTree(t, {});
  const files = new ProjectFiles(projectAt(root), process.platform);
  const cases: [string, string][] = [
    ["Assets/Shaders/Lit.shader", "Project/Assets/Shaders/Lit.shader"],
    ["Packages/com.example.embedded/ShaderLibrary/A.hlsl", "Project/Packages/Embedded/ShaderLibrary/A.hlsl"],
    ["Packages/com.example.cached/ShaderLibrary/B.hlsl", "Project/Library/PackageCache/com.example.cached@1a2b/ShaderLibrary/B.hlsl"],
    ["<BUILTIN>/UnityCG.cginc", `Editor/${EDITOR_RESOURCES}/CGIncludes/UnityCG.cginc`],
  ];
  for (const [fileId, relative] of cases) {
    const filePath = path.join(root, ...relative.split("/"));
    assert.equal(files.pathOf(fileId), filePath);
    assert.equal(files.fileIdOf(filePath), fileId);
  }
  // A package not on disk, and files outside every root.
  assert.equal(files.pathOf("Packages/com.example.missing/A.hlsl"), null);
  assert.equal(files.fileIdOf(path.join(root, "Project", "Library", "Other.hlsl")), null);
  assert.equal(files.fileIdOf(path.join(root, "Project", "Assets")), null);
  assert.equal(files.fileIdOf(path.join(root, "Elsewhere", "Assets", "A.hlsl")), null);
});

test("the disk host reads files without a byte order mark and answers whether they exist", async (t) => {
  const root = fixtureTree(t, { "Project/Assets/A.hlsl": "﻿float A;", "Project/Assets/Folder/": "" });
  const host = diskProjectHost(new ProjectFiles(projectAt(root), process.platform));
  assert.equal(await host.fetchSource("Assets/A.hlsl"), "float A;");
  assert.equal(await host.fetchSource("Assets/Missing.hlsl"), null);
  assert.equal(host.exists("Assets/A.hlsl"), true);
  assert.equal(host.exists("Assets/Folder"), false);
  assert.equal(host.exists("Packages/com.example.missing/A.hlsl"), false);
});

test("the project version selects the active branch even without an installed editor", async (t) => {
  const root = fixtureTree(t, unityProject("Project"));
  const uri = pathToFileURL(path.join(root, "Project/Assets/A.hlsl")).href;
  for (const [editorVersion, name] of [["6000.7.0f1", "Original"], ["6000.7.1f1", "Patched"]]) {
    const analyses = new ProjectAnalyses([{ ...projectAt(root), editorVersion, editorPath: null }], process.platform);
    analyses.setDocument(uri, "#if UNITY_VERSION >= 60070001\n#define Patched 1\n#else\n#define Original 1\n#endif", 1);
    const context = (await analyses.documentContext(uri))!;
    const symbols = await context.service.documentSymbols(context.fileId, context.profile);
    assert.ok(symbols.some((row) => row.name === name), editorVersion);
  }
});

test("analyses read open documents over the disk and changed files again", async (t) => {
  const shader = 'Shader "Test" { SubShader { Pass { HLSLPROGRAM\n#include "Lib.hlsl"\nENDHLSL } } }';
  const root = fixtureTree(t, { ...unityProject("Project"), "Project/Assets/Main.shader": shader });
  const analyses = new ProjectAnalyses([projectAt(root)], process.platform);
  const uriOf = (relative: string) => pathToFileURL(path.join(root, "Project", ...relative.split("/"))).href;
  const read = async () => {
    const { fileId, files, unresolved } = await analyses.documentAnalysis(uriOf("Assets/Main.shader"));
    return { fileId, files: files.filter((file) => !file.startsWith("<unity>/")), unresolved };
  };
  analyses.setDocument(uriOf("Assets/Main.shader"), shader, 1);
  assert.deepEqual(await read(), { fileId: "Assets/Main.shader", files: ["Assets/Main.shader"], unresolved: ["Lib.hlsl"] });

  // Created on disk.
  writeFile(path.join(root, "Project", "Assets", "Lib.hlsl"), "float Lib;");
  analyses.fileChanged(uriOf("Assets/Lib.hlsl"));
  assert.deepEqual((await read()).files, ["Assets/Main.shader", "Assets/Lib.hlsl"]);

  // Its unsaved buffer stands over the disk until it is closed.
  analyses.setDocument(uriOf("Assets/Lib.hlsl"), '#include "Packages/com.example.embedded/Colors.hlsl"', 1);
  assert.deepEqual(await read(), {
    fileId: "Assets/Main.shader",
    files: ["Assets/Main.shader", "Assets/Lib.hlsl"],
    unresolved: ["Packages/com.example.embedded/Colors.hlsl"],
  });
  writeFile(path.join(root, "Project", "Packages", "Embedded", "Colors.hlsl"), "float Colors;");
  analyses.fileChanged(uriOf("Packages/Embedded/Colors.hlsl"));
  assert.deepEqual((await read()).files, ["Assets/Main.shader", "Assets/Lib.hlsl", "Packages/com.example.embedded/Colors.hlsl"]);
  analyses.closeDocument(uriOf("Assets/Lib.hlsl"));
  assert.deepEqual((await read()).files, ["Assets/Main.shader", "Assets/Lib.hlsl"]);

  // A file in no project.
  assert.deepEqual(await analyses.documentAnalysis(pathToFileURL(path.join(root, "Loose.hlsl")).href), { fileId: null, files: [], unresolved: [] });
});
