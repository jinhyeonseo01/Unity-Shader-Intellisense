import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import type { UnityPackage } from "../src/protocol";
import { ProjectFiles } from "../src/project/project-files";
import { shaderFiles } from "../src/project/shader-files";
import { packageJson, testProject, writeFile } from "./fixture-tree";

const FILES = {
  "Project/Assets/Shaders/Lit.shader": "",
  "Project/Assets/Shaders/Lit.shader.meta": "",
  "Project/Assets/Shaders/Nested/Lib.HLSL": "",
  "Project/Assets/Graph.shadergraph": "",
  "Project/Assets/Part.shadersubgraph": "",
  "Project/Assets/Samples~/Unimported.shadergraph": "",
  "Project/Assets/Scripts/Rock.cs": "",
};

test("the list has the index's sources and the graphs Unity imports, by the folder it takes them from", async (t) => {
  const project = testProject(t, FILES);
  const add = (name: string, source: string, folder: string, files: string[], readOnly = true): UnityPackage => {
    const at = path.join(path.dirname(project.root), folder);
    writeFile(path.join(at, "package.json"), packageJson(name, "1.2.3"));
    for (const file of files) writeFile(path.join(at, file), "");
    return { name, version: "1.2.3", source, path: at, readOnly };
  };
  project.packages = [
    add("com.example.embedded", "embedded", "Project/Packages/Embedded", ["A.hlsl"], false),
    add("com.example.local", "local", "Shared/Local", ["B.compute"], false),
    add("com.example.cached", "registry", "Project/Library/PackageCache/com.example.cached@1a2b", ["Runtime/C.cginc"]),
    add("com.example.editor", "builtin", "Editor/BuiltIn/com.example.editor", ["D.raytrace"]),
    add("com.example.scripts", "registry", "Project/Library/PackageCache/com.example.scripts@1a2b", ["Only.cs"]),
    { name: "com.example.missing", version: "1.0.0", source: "registry", path: null, readOnly: true },
  ];
  project.editorPath = path.join(path.dirname(project.root), "Unity");
  // A copy of a package that the lock does not name.
  writeFile(path.join(project.root, "Library", "PackageCache", "com.example.cached@0000", "Old.hlsl"), "");
  for (const resources of ["Editor/Data/Resources", "Unity.app/Contents/Resources"]) {
    writeFile(path.join(project.editorPath, resources, "CGIncludes", "UnityCG.cginc"), "");
  }

  const { projectRoot, roots } = await shaderFiles(project, process.platform);
  assert.equal(projectRoot, project.root);
  assert.deepEqual(roots!.map(({ id, kind, version, elsewhere, readOnly, files }) => [id, kind, version, elsewhere, readOnly, files]), [
    ["Assets", "assets", null, false, false, ["Graph.shadergraph", "Shaders/Lit.shader", "Shaders/Nested/Lib.HLSL"]],
    ["Packages/com.example.embedded", "packages", "1.2.3", false, false, ["A.hlsl"]],
    ["Packages/com.example.local", "packages", "1.2.3", true, false, ["B.compute"]],
    ["Packages/com.example.cached", "packageCache", "1.2.3", false, true, ["Runtime/C.cginc"]],
    ["Packages/com.example.editor", "packageCache", "1.2.3", true, true, ["D.raytrace"]],
    ["<BUILTIN>", "builtin", null, false, true, ["UnityCG.cginc"]],
  ]);
  assert.deepEqual(roots!.flatMap(({ id, files }) => files.map((file) => `${id}/${file}`)).sort(),
    (await new ProjectFiles(project, process.platform).sourceFileIds(() => true)).concat("Assets/Graph.shadergraph").sort());
  for (const { path: folder, files } of roots!) assert.ok(fs.existsSync(path.join(folder, files[0])));
});

test("a folder that cannot be read is named in the list, and is an error to the index", async (t) => {
  const project = testProject(t, FILES);
  const readdir = fs.promises.readdir.bind(fs.promises);
  t.mock.method(fs.promises, "readdir", ((folder: string, options: { withFileTypes: true }) =>
    path.basename(folder) === "Nested" ? Promise.reject(Object.assign(new Error("denied"), { code: "EACCES" })) : readdir(folder, options)) as typeof readdir);
  const [assets] = (await shaderFiles(project, process.platform)).roots!;
  assert.deepEqual([assets.files, assets.unreadable], [["Graph.shadergraph", "Shaders/Lit.shader"], ["Shaders/Nested"]]);
  await assert.rejects(new ProjectFiles(project, process.platform).sourceFileIds(() => true, true), /denied/);
});

test("a folder outside a project is not read as a whole", async (t) => {
  const project = testProject(t, FILES);
  project.standalone = { unityVersion: "none", installed: [], fileRoot: "Assets" };
  assert.deepEqual(await shaderFiles(project, process.platform), { projectRoot: project.root, roots: null });
});
