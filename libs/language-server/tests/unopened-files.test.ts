import assert from "node:assert/strict";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { documentDiagnostics } from "../src/features/file-view";
import { ProjectAnalyses } from "../src/project/project-analyses";
import { readStandaloneFolder } from "../src/project/standalone-folder";
import { isUnityFile } from "../src/project/unopened-files";
import type { Host } from "../src/project/unity-editor";
import type { ProjectOptions } from "../src/project/unity-project";
import type { UnityProject } from "../src/protocol";
import { fixtureTree, packageJson, testProject, unityProject } from "./fixture-tree";

const URP = "com.unity.render-pipelines.universal";
const EDITOR = "Program Files/Unity/Hub/Editor/6000.7.0f1/Editor/Data/Resources/PackageManager/BuiltInPackages";
const editor = { [`${EDITOR}/${URP}/package.json`]: packageJson(URP, "17.7.0"), [`${EDITOR}/${URP}/ShaderLibrary/Core.hlsl`]: "float4 FromUrp(float4 color) { return color; }\n" };
const PLAIN = "float4 Tint(float4 color) { return color * 0.5; }\n";
const USES_URP = `#include "Packages/${URP}/ShaderLibrary/Core.hlsl"\nfloat4 A() { return FromUrp(1); }\n`;

function opener(t: TestContext, root: string, projects: UnityProject[] = [], options: Partial<ProjectOptions> = {}) {
  const host: Host = { platform: "win32", env: { ProgramFiles: path.join(root, "Program Files"), APPDATA: path.join(root, "AppData") }, home: path.join(root, "home") };
  const statuses: string[] = [];
  const analyses = new ProjectAnalyses(projects, process.platform, undefined,
    { runner: { run: async () => null, dispose: () => undefined }, status: ({ projectRoot, state }) => statuses.push(`${state} ${projectRoot}`) }, undefined, undefined, undefined,
    { options: { editorPath: null, platform: "auto", ...options }, host });
  t.after(() => analyses.dispose());
  const uriOf = (file: string) => pathToFileURL(path.join(root, file)).href;
  return {
    analyses, statuses, host, uriOf,
    async open(file: string, text: string) {
      analyses.setDocument(uriOf(file), text, 1);
      const found = await analyses.documentView(uriOf(file));
      return found && { ...found, codes: documentDiagnostics(found.context, found.view, "warning", [], found.incomplete).map(({ code }) => code) };
    },
    roots: () => analyses.unityProjects().map(({ root: at }) => at),
  };
}

test("a file opened by itself is analyzed with an installed editor's packages, and finds the folders above it", async (t) => {
  const root = fixtureTree(t, { ...editor, "Lib/Shared.hlsl": PLAIN });
  const { open, analyses, uriOf, roots, statuses } = opener(t, root);
  analyses.startIndexing();
  const found = await open("Effects/A.hlsl", `${USES_URP}#include "../Lib/Shared.hlsl"\nfloat4 B() { return Tint(1); }\n`);
  assert.deepEqual([found!.codes, found!.context.project.editorVersion, found!.context.project.unopened], [[], "6000.7.0f1", true]);
  const drive = path.parse(root).root;
  assert.deepEqual([roots(), statuses], [[drive], [`off ${drive}`]]);
  // A header reached from it is that of its editor.
  assert.equal((await open(`${EDITOR}/${URP}/ShaderLibrary/Core.hlsl`, "float4 FromUrp(float4 color) { return color; }\n"))!.context.fileId, `Packages/${URP}/ShaderLibrary/Core.hlsl`);
  assert.equal(roots().length, 1);
  analyses.closeDocument(uriOf("Effects/A.hlsl"));
  assert.equal(roots().length, 1);
  analyses.closeDocument(uriOf(`${EDITOR}/${URP}/ShaderLibrary/Core.hlsl`));
  assert.deepEqual([roots(), statuses.length], [[], 2]);
});

test("without an editor it is analyzed as plain HLSL", async (t) => {
  const { open } = opener(t, fixtureTree(t, {}));
  const found = await open("A.hlsl", `${PLAIN}float4 B() { return Tint(dot(1, 1)) + Unknown(1); }\n`);
  assert.deepEqual([found!.codes, found!.context.project.packages], [[], null]);
  const functions = await found!.context.service.documentSymbols(found!.context.fileId, found!.context.profile);
  assert.deepEqual(functions.map(({ name }) => name), ["Tint", "B"]);
});

test("a file of a project that is not open is analyzed with that project, also beside one opened by itself", async (t) => {
  const other = unityProject("Other", "6000.7.3f1");
  const root = fixtureTree(t, { ...editor, ...other, "Other/Assets/Lib.hlsl": PLAIN });
  const game = testProject(t, { "Project/Assets/A.hlsl": PLAIN });
  const { open, analyses, uriOf, roots } = opener(t, root, [game]);
  await open("Loose.hlsl", PLAIN);
  const found = await open("Other/Assets/A.hlsl", '#include "Assets/Lib.hlsl"\nfloat4 B() { return Tint(1) + OfItsShader; }\n');
  const { project, fileId } = found!.context;
  // Only an index could find the shader that declares the name.
  assert.deepEqual([project.root, project.editorVersion, project.indexEnabled, fileId, found!.codes], [path.join(root, "Other"), "6000.7.3f1", false, "Assets/A.hlsl", []]);
  assert.deepEqual(roots(), [game.root, path.join(root, "Other"), path.parse(root).root]);
  // What is beside its Assets is in no project.
  assert.equal((await open("Other/Notes/B.hlsl", PLAIN))!.context.project.root, path.parse(root).root);
  // A project of the workspace keeps its files to itself.
  const inGame = pathToFileURL(path.join(game.root, "Assets", "A.hlsl")).href;
  analyses.setDocument(inGame, PLAIN, 1);
  assert.equal((await analyses.documentContext(inGame))!.project.root, game.root);
  for (const file of ["Loose.hlsl", "Other/Notes/B.hlsl", "Other/Assets/A.hlsl"]) analyses.closeDocument(uriOf(file));
  assert.deepEqual(roots(), [game.root]);
});

test("a file of a Unity package opened by itself finds the others by the package's name", async (t) => {
  const root = fixtureTree(t, { ...editor, "Pack/package.json": packageJson("com.example.pack", "1.0.0"), "Pack/Lib/Own.hlsl": PLAIN });
  const found = await opener(t, root).open("Pack/Lib/A.hlsl", '#include "Packages/com.example.pack/Lib/Own.hlsl"\nfloat4 B() { return Tint(1); }\n');
  assert.deepEqual([found!.codes, found!.context.fileId], [[], "Packages/com.example.pack/Lib/A.hlsl"]);
});

test("outside a project, names are not called wrong once an include is not found", async (t) => {
  const root = fixtureTree(t, { ...editor, "Folder/Outer.hlsl": '#include "/Engine/Private/Common.ush"\n' });
  const { host, open } = opener(t, root);
  const text = '#include "/Engine/Private/Common.ush"\nfloat4 A() { return FromEngine(1); }\n';
  assert.deepEqual((await open("A.hlsl", text))!.codes, ["PP_DIRECTIVE"]);
  const folder = readStandaloneFolder(path.join(root, "Folder"), { editorPath: null, platform: "auto" }, host);
  const inFolder = opener(t, root, [folder]);
  assert.deepEqual((await inFolder.open("Folder/A.hlsl", text))!.codes, ["PP_DIRECTIVE"]);
  assert.deepEqual((await inFolder.open("Folder/B.hlsl", '#include "Outer.hlsl"\nfloat4 A() { return FromEngine(1); }\n'))!.codes, []);
  assert.deepEqual((await inFolder.open("Folder/C.hlsl", "float4 A() { return FromEngine(1); }\n"))!.codes, ["HLSL_UNRESOLVED"]);
});

test("a file is Unity's by its extension, its .meta, its package or its includes", (t) => {
  const root = fixtureTree(t, { "Meta.hlsl.meta": "guid: 1\n", "Pack/package.json": packageJson("com.example.pack", "1.0.0"), "Node/package.json": '{ "name": "socket.io" }' });
  const unitys = (file: string, text = PLAIN) => isUnityFile(path.join(root, file), text);
  assert.deepEqual(["A.compute", "A.cginc", "A.shader", "Meta.hlsl", "Pack/Lib/A.hlsl"].map((file) => unitys(file)), [true, true, true, true, true]);
  assert.deepEqual([USES_URP, '  # include "UnityCG.cginc"\n', "#include_with_pragmas <Packages/com.example/A.hlsl>\n"].map((text) => unitys("A.hlsl", text)), [true, true, true]);
  assert.deepEqual([unitys("A.hlsl"), unitys("A.hlsli"), unitys("Node/A.hlsl"), unitys("A.hlsl", '#include "Common.ush"\n// UnityCG.cginc\n')], [false, false, false, false]);
});

test("with onlyUnityFiles the other .hlsl files are left alone, and are judged again when saved", async (t) => {
  const root = fixtureTree(t, { ...editor, ...unityProject("Other"), "Folder/Lib.hlsl": PLAIN });
  const options = { editorPath: null, platform: "auto", onlyUnityFiles: true };
  const folder = path.join(root, "Folder");
  const game = testProject(t, {});
  const { open, analyses, uriOf, roots } = opener(t, root, [game, readStandaloneFolder(folder, options, opener(t, root).host)], options);
  assert.deepEqual([await open("A.hlsl", PLAIN), await open("Folder/Lib.hlsl", "float4 Changed() { return 1; }\n"), roots()], [null, null, [game.root, folder]]);
  assert.deepEqual([analyses.leaves(uriOf("A.hlsl")), analyses.leaves(uriOf("Folder/Lib.hlsl"))], [true, true]);
  // A shader that includes it reads it all the same, as it is open.
  assert.deepEqual((await open("Folder/A.compute", '#include "Lib.hlsl"\nfloat4 A() { return Changed(); }\n'))!.codes, []);
  assert.ok(await open("Other/Assets/A.hlsl", PLAIN));
  const inGame = pathToFileURL(path.join(game.root, "Assets", "A.hlsl")).href;
  analyses.setDocument(inGame, PLAIN, 1);
  assert.ok(await analyses.documentContext(inGame));

  analyses.setDocument(uriOf("A.hlsl"), USES_URP, 2);
  assert.equal(await analyses.documentContext(uriOf("A.hlsl")), null);
  assert.equal(analyses.judgeAgain(uriOf("A.hlsl"), USES_URP, 2), true);
  assert.equal((await analyses.documentContext(uriOf("A.hlsl")))!.project.unopened, true);
  assert.equal(analyses.judgeAgain(uriOf("A.hlsl"), USES_URP, 2), false);
  assert.equal(analyses.judgeAgain(uriOf("A.hlsl"), PLAIN, 3), true);
  assert.deepEqual([await analyses.documentContext(uriOf("A.hlsl")), roots().includes(path.parse(root).root)], [null, false]);
});
