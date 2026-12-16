import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { findUnityEditor, hubInstallFolders, type Host } from "../src/project/unity-editor";
import { fixtureTree, writeFile } from "./fixture-tree";

// A Windows machine whose Program Files and AppData are folders of the test's tree.
function windowsHost(root: string): Host {
  return {
    platform: "win32",
    env: { ProgramFiles: path.join(root, "Program Files"), APPDATA: path.join(root, "AppData", "Roaming") },
    home: path.join(root, "home"),
  };
}

const windowsEditor = (folder: string) => ({ [`${folder}/Editor/Data/Resources/PackageManager/BuiltInPackages/`]: "" });

test("an editor in Unity Hub's default install folder is found by the project's version", (t) => {
  const root = fixtureTree(t, {
    ...windowsEditor("Program Files/Unity/Hub/Editor/6000.7.0f1"),
    ...windowsEditor("Program Files/Unity/Hub/Editor/6000.6.11f1"),
  });
  const host = windowsHost(root);
  assert.equal(findUnityEditor("6000.7.0f1", null, host), path.join(root, "Program Files", "Unity", "Hub", "Editor", "6000.7.0f1"));
  assert.equal(findUnityEditor("2022.3.62f1", null, host), null);
});

test("an editor in the install folder chosen in Unity Hub is found", (t) => {
  const root = fixtureTree(t, windowsEditor("D/Unity Editors/6000.7.0f1"));
  const chosen = path.join(root, "D", "Unity Editors");
  // Hub keeps the chosen folder as a JSON string.
  writeFile(path.join(root, "AppData", "Roaming", "UnityHub", "secondaryInstallPath.json"), JSON.stringify(chosen));
  const host = windowsHost(root);
  assert.deepEqual(hubInstallFolders(host), [path.join(root, "Program Files", "Unity", "Hub", "Editor"), chosen]);
  assert.equal(findUnityEditor("6000.7.0f1", null, host), path.join(chosen, "6000.7.0f1"));
});

test("the editor folder set in unityShader.editorPath comes first, if it holds an editor", (t) => {
  const root = fixtureTree(t, {
    ...windowsEditor("Program Files/Unity/Hub/Editor/6000.7.0f1"),
    ...windowsEditor("Custom/Unity 6"),
    "Not an editor/readme.txt": "",
  });
  const host = windowsHost(root);
  assert.equal(findUnityEditor("6000.7.0f1", path.join(root, "Custom", "Unity 6"), host), path.join(root, "Custom", "Unity 6"));
  // Even for a project with no version.
  assert.equal(findUnityEditor(null, path.join(root, "Custom", "Unity 6"), host), path.join(root, "Custom", "Unity 6"));
  assert.equal(
    findUnityEditor("6000.7.0f1", path.join(root, "Not an editor"), host),
    path.join(root, "Program Files", "Unity", "Hub", "Editor", "6000.7.0f1"),
  );
  assert.equal(findUnityEditor(null, null, host), null);
});

test("on macOS the editor is an app bundle and Hub's settings are in Application Support", (t) => {
  // Hub's default folder on macOS is a fixed path, so the version is one no Mac has there.
  const root = fixtureTree(t, { "Editors/9999.1.0f1/Unity.app/Contents/Resources/": "" });
  writeFile(
    path.join(root, "home", "Library", "Application Support", "UnityHub", "secondaryInstallPath.json"),
    JSON.stringify(path.join(root, "Editors")),
  );
  const host: Host = { platform: "darwin", env: {}, home: path.join(root, "home") };
  assert.deepEqual(hubInstallFolders(host), ["/Applications/Unity/Hub/Editor", path.join(root, "Editors")]);
  assert.equal(findUnityEditor("9999.1.0f1", null, host), path.join(root, "Editors", "9999.1.0f1"));
});

test("on Linux Hub installs into the home folder and keeps its settings in ~/.config", (t) => {
  const root = fixtureTree(t, { "home/Unity/Hub/Editor/6000.7.0f1/Editor/Data/Resources/": "" });
  const host: Host = { platform: "linux", env: {}, home: path.join(root, "home") };
  assert.deepEqual(hubInstallFolders(host), [path.join(root, "home", "Unity", "Hub", "Editor")]);
  assert.equal(findUnityEditor("6000.7.0f1", null, host), path.join(root, "home", "Unity", "Hub", "Editor", "6000.7.0f1"));
});
