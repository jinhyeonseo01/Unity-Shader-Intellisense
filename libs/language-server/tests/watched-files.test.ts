import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { FileChangeType } from "vscode-languageserver/node";
import { isWatchedFile, WatchedFolders } from "../src/project/watched-files";
import { fixtureTree, unityProject, writeFile } from "./fixture-tree";

const { Created, Changed, Deleted } = FileChangeType;

function watched(t: TestContext, files: string[]) {
  const root = fixtureTree(t, { ...unityProject(""), ...Object.fromEntries(files.map((file) => [file, ""])) });
  const at = (relative: string) => path.join(root, relative);
  const folders = new WatchedFolders();
  folders.add(root);
  return {
    at,
    async told(...changes: [relative: string, type: FileChangeType][]) {
      const found = await folders.filesOf(changes.map(([relative, type]) => ({ uri: pathToFileURL(at(relative)).href, type })));
      return found.map(({ uri, type }) => `${type === Created ? "+" : "-"}${uri.slice(pathToFileURL(root).href.length + 1)}`).sort();
    },
  };
}

test("a renamed or deleted folder stands for the watched files in it", async (t) => {
  const { at, told } = watched(t, ["Assets/Lib/Deep/A.hlsl", "Assets/Lib/Rock.mat", "Assets/Lib/PC.asset", "Assets/Lib/Rock.png", "Assets/Library.hlsl", "Packages/Own/B.shader"]);
  assert.deepEqual(await told(["Assets/Lib/Rock.png", Changed]), []);
  fs.renameSync(at("Assets/Lib"), at("Assets/Lib.v2"));
  assert.deepEqual(await told(["Assets/Lib.v2", Created], ["Assets/Lib", Deleted]), [
    "+Assets/Lib.v2/Deep/A.hlsl", "+Assets/Lib.v2/PC.asset", "+Assets/Lib.v2/Rock.mat",
    "-Assets/Lib/Deep/A.hlsl", "-Assets/Lib/PC.asset", "-Assets/Lib/Rock.mat",
  ]);
  fs.rmSync(at("Assets/Lib.v2"), { recursive: true });
  assert.deepEqual(await told(["Assets/Lib.v2", Deleted]), ["-Assets/Lib.v2/Deep/A.hlsl", "-Assets/Lib.v2/PC.asset", "-Assets/Lib.v2/Rock.mat"]);
  assert.deepEqual(await told(["Assets/Lib.v2", Deleted]), []);
  fs.rmSync(at("Packages/Own"), { recursive: true });
  assert.deepEqual(await told(["Packages/Own", Deleted]), ["-Packages/Own/B.shader"]);
});

test("files reported as files are known, and are not reported again with their folder", async (t) => {
  const { at, told } = watched(t, []);
  writeFile(at("Assets/New/A.hlsl"), "");
  writeFile(at("Assets/New/B.hlsl"), "");
  assert.deepEqual(await told(["Assets/New", Created], ["Assets/New/A.hlsl", Created]), ["+Assets/New/B.hlsl"]);
  fs.unlinkSync(at("Assets/New/B.hlsl"));
  assert.deepEqual(await told(["Assets/New/B.hlsl", Deleted]), []);
  fs.rmSync(at("Assets/New"), { recursive: true });
  assert.deepEqual(await told(["Assets/New", Deleted]), ["-Assets/New/A.hlsl"]);
});

// The server reads the projects again for a watched file that is no source.
test("what Unity writes besides shaders and settings changes nothing", async (t) => {
  const { at, told } = watched(t, ["Assets/A.hlsl"]);
  const others = ["Assets/Rock.png", "Assets/Rock.png.meta", "Assets/Textures.meta", "Assets/Notes/Read.txt", "Packages/com.example.own/package.json"];
  for (const file of others) {
    writeFile(at(file), "");
    assert.equal(isWatchedFile(pathToFileURL(at(file)).href), false, file);
  }
  assert.deepEqual(await told(...[...others, "Assets/Notes"].map((file): [string, FileChangeType] => [file, Created])), []);
  assert.deepEqual(await told(...[...others, "Assets/Notes"].map((file): [string, FileChangeType] => [file, Deleted])), []);
  for (const file of ["ProjectSettings/ProjectVersion.txt", "Packages/manifest.json", "Packages/packages-lock.json",
    "Library/PackageCache/com.example.kept@1a2b/package.json", "Assets/PC.asset", "Assets/Rock.shader.meta"]) {
    assert.equal(isWatchedFile(pathToFileURL(at(file)).href), true, file);
  }
});
