import assert from "node:assert/strict";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { DiagnosticSeverity } from "vscode-languageserver/node";
import { documentDiagnostics } from "../src/features/file-view";
import { shaderContext } from "../src/features/shader-context";
import { PreviewStore } from "../src/project/preview-store";
import { ProjectAnalyses } from "../src/project/project-analyses";
import { readStandaloneFolder, standaloneFolders } from "../src/project/standalone-folder";
import { installedEditors, type Host } from "../src/project/unity-editor";
import { findUnityProjects } from "../src/project/unity-project";
import { fixtureTree, packageJson, testProject, unityProject } from "./fixture-tree";

const HUB = "Program Files/Unity/Hub/Editor";
const URP = "com.unity.render-pipelines.universal";
const builtIn = (version: string, name: string) => `${HUB}/${version}/Editor/Data/Resources/PackageManager/BuiltInPackages/${name}`;
const editor = (version: string, urp: string) => ({
  [`${builtIn(version, URP)}/package.json`]: packageJson(URP, urp),
  [`${builtIn(version, URP)}/ShaderLibrary/Core.hlsl`]: `#define URP_OF_${version.replace(/\W/g, "_")} 1\nfloat4 FromUrp(float4 color) { return color; }\n`,
});
const hostOf = (root: string): Host =>
  ({ platform: "win32", env: { ProgramFiles: path.join(root, "Program Files"), APPDATA: path.join(root, "AppData") }, home: path.join(root, "home") });
const options = (unityVersion?: string) => ({ editorPath: null, platform: "auto", unityVersion });

const TINT = `#include "Packages/${URP}/ShaderLibrary/Core.hlsl"\n#include "Lib.hlsl"\nfloat4 Tint(float4 color) { return FromUrp(Half(color)); }\n`;
const MACROS = `${TINT}TEXTURE2D(_Map);\nCBUFFER_START(UnityPerMaterial)\nfloat4 _Map_ST;\nCBUFFER_END\nstruct Input { UNITY_VERTEX_INPUT_INSTANCE_ID };\n`;
const FILES = { "Shaders/Tint.hlsl": TINT, "Shaders/Lib.hlsl": "float4 Half(float4 color) { return color * 0.5; }\n" };
const uriOf = (...segments: string[]) => pathToFileURL(path.join(...segments)).href;

async function viewOf(t: TestContext, analyses: ProjectAnalyses, uri: string, text: string) {
  t.after(() => analyses.dispose());
  analyses.setDocument(uri, text, 1);
  const { context, view } = (await analyses.documentView(uri))!;
  const found = documentDiagnostics(context, view, "warning");
  return { context, diagnostics: found.map(({ code }) => code), severities: found.map(({ severity }) => severity), shown: await shaderContext(context, 0) };
}

test("only a folder that belongs to no project is one of its own", (t) => {
  const root = fixtureTree(t, { ...FILES, ...unityProject("Repo/Game"), "Shaders/Inner/A.hlsl": "", "Shared/com.example.shared/ShaderLibrary/": "", "Other/": "" });
  const at = (...segments: string[]) => path.join(root, ...segments);
  const game = { ...testProject(t, {}, [{ name: "com.example.shared", version: "file:x", source: "local", path: at("Shared/com.example.shared"), readOnly: false }]), root: at("Repo", "Game") };
  const folders = [at("Shaders"), at("Shaders", "Inner"), at("Repo"), at("Repo", "Game", "Assets"), at("Shared", "com.example.shared", "ShaderLibrary"), at("Other"), at("Shaders")];
  assert.deepEqual(findUnityProjects(folders), [at("Repo", "Game")]);
  assert.deepEqual(standaloneFolders(folders, [game]), [at("Shaders"), at("Other")]);
});

test("the supported editors of this computer are listed, the newest first", (t) => {
  const root = fixtureTree(t, { ...editor("6000.7.0b12", "17.7.0"), ...editor("6000.7.0f1", "17.7.0"), ...editor("6000.10.2f1", "17.10.0"), ...editor("6000.6.11f1", "17.6.0"),
    [`${HUB}/6000.8.0f1/`]: "", "Built/Unity 6000.9.0a3/Editor/Data/Resources/": "" });
  const versions = (setting: string | null) => installedEditors(setting, hostOf(root)).map(({ version }) => version);
  assert.deepEqual(versions(null), ["6000.10.2f1", "6000.7.0f1", "6000.7.0b12"]);
  assert.deepEqual(versions(path.join(root, "Built", "Unity 6000.9.0a3")), ["6000.9.0a3", "6000.10.2f1", "6000.7.0f1", "6000.7.0b12"]);
});

test("a folder is analyzed with the packages of the chosen version and a preset", async (t) => {
  const root = fixtureTree(t, { ...FILES, ...editor("6000.7.0f1", "17.7.0"), ...editor("6000.8.0f1", "17.8.0") });
  const folder = path.join(root, "Shaders");
  const uri = uriOf(folder, "Tint.hlsl");
  for (const [setting, version, urpVersion] of [[undefined, "6000.8.0f1", "17.8.0"], ["6000.7.0f1", "6000.7.0f1", "17.7.0"]] as const) {
    const project = readStandaloneFolder(folder, options(setting), hostOf(root));
    const { diagnostics, shown, context } = await viewOf(t, new ProjectAnalyses([project], "win32"), uri, TINT);
    assert.deepEqual(diagnostics, []);
    const unmeasured = setting ? [] : [{ product: "Unity", version: "6000.8", used: "6000.7" }, { product: "URP", version: "17.8", used: "17.7" }];
    assert.deepEqual(shown.project, { root: folder, editorVersion: version, editorFound: true, urpVersion, standalone: true, unopened: false, unmeasured });
    assert.deepEqual([shown.rendering.quality, shown.rendering.source, shown.platform.id], ["PC", "preset", "d3d12"]);
    assert.ok(context.profile.keywords.includes("_MAIN_LIGHT_SHADOWS_CASCADE"));
  }
});

test("without an editor a file is read alone, and what the packages would have is not called wrong", async (t) => {
  const root = fixtureTree(t, FILES);
  const folder = path.join(root, "Shaders");
  for (const setting of ["auto", "none", "6000.7.0f1"]) {
    const project = readStandaloneFolder(folder, options(setting), hostOf(root));
    assert.deepEqual([project.editorPath, project.packages, project.editorVersion], [null, null, setting === "6000.7.0f1" ? setting : null]);
    const { diagnostics, severities } = await viewOf(t, new ProjectAnalyses([project], "win32"), uriOf(folder, "Tint.hlsl"), MACROS);
    assert.deepEqual([diagnostics, severities], [["PP_DIRECTIVE"], [DiagnosticSeverity.Information]]);
    // A file of the folder that is not there is still a mistake.
    const wrong = await viewOf(t, new ProjectAnalyses([project], "win32"), uriOf(folder, "Tint.hlsl"), '#include "Gone.hlsl"\n');
    assert.notEqual(wrong.severities[0], DiagnosticSeverity.Information);
  }
});

test("the files of a Unity package include each other by its name, before the editor's copy", async (t) => {
  const own = `#include "Packages/${URP}/ShaderLibrary/Own.hlsl"\nfloat4 A() { return Own(); }\n`;
  const root = fixtureTree(t, { ...editor("6000.7.0f1", "17.7.0"), "Copy/package.json": packageJson(URP, "17.7.9"), "Copy/ShaderLibrary/Own.hlsl": "float4 Own() { return 1; }\n" });
  const project = readStandaloneFolder(path.join(root, "Copy"), options(), hostOf(root));
  assert.equal(project.packages?.some(({ name }) => name === URP), false);
  const { context, diagnostics } = await viewOf(t, new ProjectAnalyses([project], "win32"), uriOf(root, "Copy", "A.hlsl"), own);
  assert.deepEqual([context.fileId, diagnostics], [`Packages/${URP}/A.hlsl`, []]);
});

test("a preset is previewed like a quality level, and only in its folder", async (t) => {
  const root = fixtureTree(t, { ...FILES, ...editor("6000.7.0f1", "17.7.0") });
  const folder = path.join(root, "Shaders");
  const game = testProject(t, { "Project/Assets/Lib.hlsl": FILES["Shaders/Lib.hlsl"] });
  const preview = new PreviewStore("win32");
  const analyses = new ProjectAnalyses([game, readStandaloneFolder(folder, options(), hostOf(root))], "win32", undefined, undefined, preview);
  const inGame = uriOf(game.root, "Assets", "Lib.hlsl");
  const before = await viewOf(t, analyses, inGame, FILES["Shaders/Lib.hlsl"]);
  for (const [quality, cascades, soft] of [["Mobile", false, false], ["Built-in", false, false], ["PC", true, true]] as const) {
    preview.apply({ kind: "environment", projectRoot: folder, set: { quality } });
    const { shown, context } = await viewOf(t, analyses, uriOf(folder, "Tint.hlsl"), TINT);
    assert.equal(shown.rendering.quality, quality);
    assert.deepEqual([context.profile.keywords.includes("_MAIN_LIGHT_SHADOWS_CASCADE"), context.profile.keywords.includes("_SHADOWS_SOFT")], [cascades, soft]);
  }
  const after = await viewOf(t, analyses, inGame, FILES["Shaders/Lib.hlsl"]);
  assert.deepEqual(after.context.profile.keywords, before.context.profile.keywords);
  assert.equal(after.shown.project.standalone, false);
});

test("a file of a project's local package is the project's, also in a folder that holds it", async (t) => {
  const root = fixtureTree(t, { "Shared/com.example.shared/package.json": packageJson("com.example.shared", "1.0.0"), "Shared/com.example.shared/A.hlsl": "float4 A;\n", "Shared/B.hlsl": "float4 B;\n" });
  const shared = path.join(root, "Shared");
  const game = testProject(t, {}, [{ name: "com.example.shared", version: "file:x", source: "local", path: path.join(shared, "com.example.shared"), readOnly: false }]);
  assert.deepEqual(standaloneFolders([shared], [game]), [shared]);
  const analyses = new ProjectAnalyses([game, readStandaloneFolder(shared, options("none"), hostOf(root))], "win32");
  const { context } = await viewOf(t, analyses, uriOf(shared, "com.example.shared", "A.hlsl"), "float4 A;\n");
  assert.deepEqual([context.project.root, context.fileId], [game.root, "Packages/com.example.shared/A.hlsl"]);
  assert.ok(analyses.hasSingleProjectFile(uriOf(shared, "com.example.shared", "A.hlsl"), game.root));
  assert.equal((await viewOf(t, analyses, uriOf(shared, "B.hlsl"), "float4 B;\n")).context.project.root, shared);
});
