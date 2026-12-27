import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { findUnityProjects, isUnityProject, readEditorVersion, readUnityProject } from "../src/project/unity-project";
import { fixtureTree, packageJson, unityProject } from "./fixture-tree";

const noHub = { platform: "linux" as const, env: {}, home: "/nonexistent-home" };

test("a folder is a Unity project when it has ProjectVersion.txt, manifest.json and Assets/", (t) => {
  const root = fixtureTree(t, {
    ...unityProject("complete"),
    "no-version/Packages/manifest.json": "{}",
    "no-version/Assets/": "",
    "no-assets/ProjectSettings/ProjectVersion.txt": "m_EditorVersion: 6000.7.0f1\n",
    "no-assets/Packages/manifest.json": "{}",
    "only-solution/Assembly-CSharp.csproj": "<Project />",
    "only-solution/Assets/": "",
  });
  assert.equal(isUnityProject(path.join(root, "complete")), true);
  assert.equal(isUnityProject(path.join(root, "no-version")), false);
  assert.equal(isUnityProject(path.join(root, "no-assets")), false);
  assert.equal(isUnityProject(path.join(root, "only-solution")), false);
});

test("the project root opened is the project", (t) => {
  const root = fixtureTree(t, { ...unityProject(""), ...unityProject("Assets/Nested") });
  // A project's own folders are not searched for more projects.
  assert.deepEqual(findUnityProjects([root]), [root]);
});

test("a folder inside Assets/ belongs to the project above it", (t) => {
  const root = fixtureTree(t, { ...unityProject("Game"), "Game/Assets/Shaders/Lit.shader": "Shader \"Lit\" {}" });
  assert.deepEqual(findUnityProjects([path.join(root, "Game", "Assets", "Shaders")]), [path.join(root, "Game")]);
});

test("a repository root lists the projects in its subfolders, skipping generated and hidden folders", (t) => {
  const root = fixtureTree(t, {
    ...unityProject("client/Unity"),
    ...unityProject("tools/oracle/unity-project"),
    ...unityProject("node_modules/some-package/sample"),
    ...unityProject(".git/modules/copy"),
    ...unityProject("Library/copy"),
    // Five levels down: past the search depth.
    ...unityProject("a/b/c/d/too-deep"),
    "README.md": "",
  });
  assert.deepEqual(findUnityProjects([root]), [
    path.join(root, "client", "Unity"),
    path.join(root, "tools", "oracle", "unity-project"),
  ]);
});

test("workspace folders that lead to the same project list it once", (t) => {
  const root = fixtureTree(t, { ...unityProject("One"), ...unityProject("Two") });
  const one = path.join(root, "One");
  const two = path.join(root, "Two");
  assert.deepEqual(findUnityProjects([one, path.join(one, "Assets"), two]), [one, two]);
});

test("a folder with no Unity project finds none", (t) => {
  const root = fixtureTree(t, { "Shaders/Common.hlsl": "float4 Tint;", "Shaders/Blur.shader": "Shader \"Blur\" {}" });
  assert.deepEqual(findUnityProjects([root]), []);
});

test("the editor version is m_EditorVersion of ProjectVersion.txt", (t) => {
  const root = fixtureTree(t, { ...unityProject("", "6000.7.0f1"), ...unityProject("Old", "2022.3.62f1") });
  assert.equal(readEditorVersion(root), "6000.7.0f1");
  assert.equal(readEditorVersion(path.join(root, "Old")), "2022.3.62f1");
  assert.equal(readEditorVersion(path.join(root, "Assets")), null);
});

test("reading a project gives its version, editor, packages and rendering environment", (t) => {
  const root = fixtureTree(t, {
    ...unityProject("Game"),
    "Game/Packages/packages-lock.json": JSON.stringify({
      dependencies: {
        "com.example.tools": { version: "file:com.example.tools", depth: 0, source: "embedded", dependencies: {} },
      },
    }),
    "Game/Packages/com.example.tools/package.json": packageJson("com.example.tools", "1.0.0"),
    "Editors/6000.7.0f1/Editor/Data/Resources/": "",
  });
  const game = path.join(root, "Game");
  const editor = path.join(root, "Editors", "6000.7.0f1");
  assert.deepEqual(readUnityProject(game, { editorPath: editor, platform: "auto" }, noHub), {
    root: game,
    editorVersion: "6000.7.0f1",
    editorPath: editor,
    packages: [
      {
        name: "com.example.tools",
        version: "1.0.0",
        source: "embedded",
        path: path.join(game, "Packages", "com.example.tools"),
        readOnly: false,
      },
    ],
    // No settings files: the Built-in Render Pipeline on the graphics API the
    // Linux editor picks itself, until a file appears.
    rendering: {
      qualityLevels: [],
      quality: null,
      pipelineAsset: null,
      renderer: null,
      globalSettings: null, volumeProfile: null,
      source: "none",
      notice: null,
      platform: { id: "glcore-linux", source: "editor-default" },
      environment: null, unknownValues: [],
      player: { colorSpace: "linear", shaderPrecision: "platformDefault", lightmapEncodings: {}, normalMapEncodings: {} },
      keywords: ["@platform:glcore-linux", "@setting:lightmapEncoding=high"],
      files: ["ProjectSettings.asset", "QualitySettings.asset", "GraphicsSettings.asset"].map((file) => path.join(game, "ProjectSettings", file)),
    },
  });
});
