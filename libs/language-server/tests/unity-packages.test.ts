import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { readPackages } from "../src/project/unity-packages";
import { fixtureTree, packageJson, unityProject } from "./fixture-tree";

// The lock Unity 6000.7.0f1 wrote for a project with an embedded package in a
// folder of another name, an embedded package that also has a local entry in
// the manifest, an embedded copy of a registry package, a local package, a
// local tarball, built-in packages and a registry package.
const LOCK = JSON.stringify(
  {
    dependencies: {
      "com.example.both": { version: "file:com.example.both", depth: 0, source: "embedded", dependencies: {} },
      "com.example.local": { version: "file:../../LocalPkg", depth: 0, source: "local", dependencies: {} },
      "com.example.renamed": { version: "file:RenamedFolder", depth: 0, source: "embedded", dependencies: {} },
      "com.example.tarball": { version: "file:../../com.example.tarball-1.4.0.tgz", depth: 0, source: "local-tarball", dependencies: {} },
      "com.unity.ext.nunit": { version: "2.1.1", depth: 0, source: "builtin", dependencies: {} },
      "com.unity.nuget.mono-cecil": { version: "1.11.6", depth: 1, source: "registry", dependencies: {}, url: "https://packages.unity.com" },
      "com.unity.searcher": { version: "file:com.unity.searcher", depth: 0, source: "embedded", dependencies: {} },
      "com.unity.modules.imgui": { version: "1.0.0", depth: 0, source: "builtin", dependencies: {} },
    },
  },
  null,
  2,
);

const PROJECT_PACKAGES = {
  ...unityProject("Game"),
  "Game/Packages/packages-lock.json": LOCK,
  "Game/Packages/com.example.both/package.json": packageJson("com.example.both", "2.0.0"),
  "Game/Packages/RenamedFolder/package.json": packageJson("com.example.renamed", "1.0.0"),
  "Game/Packages/com.unity.searcher/package.json": packageJson("com.unity.searcher", "4.9.5"),
  "LocalPkg/package.json": packageJson("com.example.local", "1.2.0"),
};

// Where Unity unpacked the others: <name>@<hash>, and <name> for modules.
const PACKAGE_CACHE = {
  "Game/Library/PackageCache/com.example.tarball@d8aa80240d0c/package.json": packageJson("com.example.tarball", "1.4.0"),
  "Game/Library/PackageCache/com.unity.ext.nunit@f6178be85c6e/package.json": packageJson("com.unity.ext.nunit", "2.1.1"),
  "Game/Library/PackageCache/com.unity.nuget.mono-cecil@ecb9724e46ff/package.json": packageJson("com.unity.nuget.mono-cecil", "1.11.6"),
  "Game/Library/PackageCache/com.unity.modules.imgui/package.json": packageJson("com.unity.modules.imgui", "1.0.0"),
};

const EDITOR = {
  "Editor 6000.7.0f1/Editor/Data/Resources/PackageManager/BuiltInPackages/com.unity.ext.nunit/package.json": packageJson("com.unity.ext.nunit", "2.1.1"),
  "Editor 6000.7.0f1/Editor/Data/Resources/PackageManager/BuiltInPackages/com.unity.modules.imgui/package.json": packageJson("com.unity.modules.imgui", "1.0.0"),
};

const paths = (packages: ReturnType<typeof readPackages>) =>
  Object.fromEntries((packages ?? []).map((unityPackage) => [unityPackage.name, unityPackage.path]));

test("each package is where Unity compiles it from: the project, a local folder or PackageCache", (t) => {
  const root = fixtureTree(t, { ...PROJECT_PACKAGES, ...PACKAGE_CACHE });
  const game = path.join(root, "Game");
  const cache = path.join(game, "Library", "PackageCache");
  // Unity reported these resolved paths for the same lock.
  assert.deepEqual(readPackages(game, null, "win32"), [
    { name: "com.example.both", version: "file:com.example.both", source: "embedded", path: path.join(game, "Packages", "com.example.both"), readOnly: false },
    { name: "com.example.local", version: "file:../../LocalPkg", source: "local", path: path.join(root, "LocalPkg"), readOnly: false },
    { name: "com.example.renamed", version: "file:RenamedFolder", source: "embedded", path: path.join(game, "Packages", "RenamedFolder"), readOnly: false },
    {
      name: "com.example.tarball",
      version: "file:../../com.example.tarball-1.4.0.tgz",
      source: "local-tarball",
      path: path.join(cache, "com.example.tarball@d8aa80240d0c"),
      readOnly: true,
    },
    { name: "com.unity.ext.nunit", version: "2.1.1", source: "builtin", path: path.join(cache, "com.unity.ext.nunit@f6178be85c6e"), readOnly: true },
    {
      name: "com.unity.nuget.mono-cecil",
      version: "1.11.6",
      source: "registry",
      path: path.join(cache, "com.unity.nuget.mono-cecil@ecb9724e46ff"),
      readOnly: true,
    },
    { name: "com.unity.searcher", version: "file:com.unity.searcher", source: "embedded", path: path.join(game, "Packages", "com.unity.searcher"), readOnly: false },
    { name: "com.unity.modules.imgui", version: "1.0.0", source: "builtin", path: path.join(cache, "com.unity.modules.imgui"), readOnly: true },
  ]);
});

test("before Unity has made Library/, built-in packages are the editor's copies and the rest are missing", (t) => {
  const root = fixtureTree(t, { ...PROJECT_PACKAGES, ...EDITOR });
  const game = path.join(root, "Game");
  const builtIn = path.join(root, "Editor 6000.7.0f1", "Editor", "Data", "Resources", "PackageManager", "BuiltInPackages");
  const packages = readPackages(game, path.join(root, "Editor 6000.7.0f1"), "win32");
  assert.deepEqual(paths(packages), {
    "com.example.both": path.join(game, "Packages", "com.example.both"),
    "com.example.local": path.join(root, "LocalPkg"),
    "com.example.renamed": path.join(game, "Packages", "RenamedFolder"),
    "com.example.tarball": null,
    "com.unity.ext.nunit": path.join(builtIn, "com.unity.ext.nunit"),
    "com.unity.nuget.mono-cecil": null,
    "com.unity.searcher": path.join(game, "Packages", "com.unity.searcher"),
    "com.unity.modules.imgui": path.join(builtIn, "com.unity.modules.imgui"),
  });
  // With no editor found, the built-in packages are missing too.
  assert.equal(paths(readPackages(game, null, "win32"))["com.unity.ext.nunit"], null);
});

test("an unpacked copy of another version than the lock's is not used", (t) => {
  const root = fixtureTree(t, {
    ...PROJECT_PACKAGES,
    "Game/Library/PackageCache/com.unity.nuget.mono-cecil@0123456789ab/package.json": packageJson("com.unity.nuget.mono-cecil", "1.11.4"),
    "Game/Library/PackageCache/com.unity.ext.nunit@0123456789ab/package.json": packageJson("com.unity.ext.nunit", "2.0.5"),
    ...EDITOR,
  });
  const game = path.join(root, "Game");
  const found = paths(readPackages(game, path.join(root, "Editor 6000.7.0f1"), "win32"));
  assert.equal(found["com.unity.nuget.mono-cecil"], null);
  // A built-in package still has the editor's copy of the lock's version.
  assert.equal(
    found["com.unity.ext.nunit"],
    path.join(root, "Editor 6000.7.0f1", "Editor", "Data", "Resources", "PackageManager", "BuiltInPackages", "com.unity.ext.nunit"),
  );
});

test("of two unpacked copies of a tarball, the last one unpacked is used", (t) => {
  const root = fixtureTree(t, {
    ...PROJECT_PACKAGES,
    "Game/Library/PackageCache/com.example.tarball@c153bb35deb5/package.json": packageJson("com.example.tarball", "1.3.0"),
    "Game/Library/PackageCache/com.example.tarball@d8aa80240d0c/package.json": packageJson("com.example.tarball", "1.4.0"),
  });
  const cache = path.join(root, "Game", "Library", "PackageCache");
  fs.utimesSync(path.join(cache, "com.example.tarball@c153bb35deb5"), new Date(2026, 11, 1), new Date(2026, 11, 1));
  fs.utimesSync(path.join(cache, "com.example.tarball@d8aa80240d0c"), new Date(2026, 11, 2), new Date(2026, 11, 2));
  assert.equal(paths(readPackages(path.join(root, "Game"), null, "win32"))["com.example.tarball"], path.join(cache, "com.example.tarball@d8aa80240d0c"));
});

test("a missing embedded folder, a malformed entry and a missing lock", (t) => {
  const root = fixtureTree(t, {
    ...unityProject("Game"),
    "Game/Packages/packages-lock.json": JSON.stringify({
      dependencies: {
        "com.example.gone": { version: "file:com.example.gone", depth: 0, source: "embedded", dependencies: {} },
        "com.example.broken": { depth: 0, source: "registry" },
      },
    }),
    ...unityProject("NoLock"),
    ...unityProject("BadLock"),
    "BadLock/Packages/packages-lock.json": "{ not json",
  });
  assert.deepEqual(readPackages(path.join(root, "Game"), null, "win32"), [
    { name: "com.example.gone", version: "file:com.example.gone", source: "embedded", path: null, readOnly: false },
  ]);
  assert.equal(readPackages(path.join(root, "NoLock"), null, "win32"), null);
  assert.equal(readPackages(path.join(root, "BadLock"), null, "win32"), null);
});
