// The rendering environment as a running Unity editor has it, and how far the
// rules hold for the versions of a project.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { NEWEST_URP } from "@clerin/shader-engine/profile/urp-versions";
import { environmentForm } from "../src/project/environment-form";
import { PreviewStore } from "../src/project/preview-store";
import { readProjectRendering } from "../src/project/rendering-settings";
import { ShaderProfiles } from "../src/project/shader-profiles";
import type { UnityEnvironment } from "../src/project/unity-bridge";
import { parseUnityJson, parseUnityYaml, type UnityObject } from "../src/project/unity-yaml";
import { unknownSettings, unmeasuredVersions } from "../src/project/urp-source";
import type { UnityPackage, UnityProject } from "../src/protocol";
import { fixtureTree } from "./fixture-tree";

const FIXTURE = fileURLToPath(new URL("./fixtures/urp-settings", import.meta.url));
const PC = "Assets/Settings/PC_RPAsset.asset";
const urp = (version: string | null = "17.7.0", folder: string | null = null, readOnly = true): UnityPackage =>
  ({ name: "com.unity.render-pipelines.universal", version, source: "builtin", path: folder, readOnly });

function live(t: TestContext, platform = "auto") {
  const root = fixtureTree(t, {});
  fs.cpSync(FIXTURE, root, { recursive: true });
  const project: UnityProject = {
    root, editorVersion: "6000.7.1f1", editorPath: null, packages: [urp()], rendering: readProjectRendering(root, [urp()], { setting: platform, os: "win32" }),
  };
  const unity: { told: UnityEnvironment | null } = { told: null };
  const preview = new PreviewStore(process.platform);
  const profiles = new ShaderProfiles(project, preview, () => "", "win32", { state: () => "connected", environment: () => unity.told, selectedMaterials: () => null, shaderNames: () => null });
  const field = async (key: string) => (await environmentForm(project, profiles, 0)).sections.flatMap(({ fields }) => fields).find((candidate) => candidate.key === key)!;
  return { root, project, unity, preview, profiles, field };
}

/** A file as the editor would tell it, with other values in its first object. */
function inMemory(root: string, file: string, values: Record<string, string>): UnityEnvironment["assets"][number] {
  const [first, ...rest] = parseUnityYaml(fs.readFileSync(path.join(root, file), "utf8"))!;
  const guid = /guid: (\w+)/.exec(fs.readFileSync(path.join(root, `${file}.meta`), "utf8"))![1];
  return { path: file, guid, objects: [{ ...first, fields: { ...first.fields, ...values } }, ...rest] };
}

test("the JSON of an object reads as its file does", () => {
  const read = parseUnityJson("11400000", "a".repeat(32), `{"MonoBehaviour":{"m_On":true,"m_Off":false,"m_Mode":2,"m_Scale":0.5,"m_Name":"it's","m_None":{"instanceID":0},
    "m_Ref":{"fileID":7833122117494664109,"guid":"${"b".repeat(32)}","type":2},"m_List":[],"m_Map":[{"first":"Some.Type","second":{"fileID":11400000,"guid":"c","type":2}}]}}`);
  const expected: UnityObject = {
    classId: 0, fileId: "11400000", className: "MonoBehaviour",
    fields: {
      m_On: "1", m_Off: "0", m_Mode: "2", m_Scale: "0.5", m_Name: "it's", m_None: { fileID: "0" },
      m_Ref: { fileID: "7833122117494664109", guid: "b".repeat(32), type: "2" }, m_List: [],
      m_Map: { "Some.Type": { fileID: "11400000", guid: "c", type: "2" } }, m_Script: { fileID: "11500000", guid: "a".repeat(32), type: "3" },
    },
  };
  assert.deepEqual(read, expected);
  assert.equal(parseUnityJson("1", "", "{ half"), null);
});

test("a setting that is not saved applies, next to the value of the file, until it is saved or undone", async (t) => {
  const { root, unity, profiles, field } = live(t);
  const hasSoft = () => profiles.keywords("Assets/S.shader").includes("_SHADOWS_SOFT");
  assert.equal(profiles.connected, false);
  assert.equal(hasSoft(), true);
  unity.told = { graphicsApi: 18, quality: 1, assets: [inMemory(root, PC, { m_SoftShadowsSupported: "0" })] };
  assert.equal(profiles.editorChanged(), true);
  assert.equal(hasSoft(), false);
  assert.deepEqual([(await field("settings.softShadows")).base, (await field("settings.softShadows")).saved], [false, true]);
  assert.equal("saved" in await field("settings.ssao"), false);
  // Undoing it leaves the asset marked as changed in Unity.
  unity.told = { graphicsApi: 18, quality: 1, assets: [inMemory(root, PC, {})] };
  assert.equal(profiles.editorChanged(), true);
  assert.equal(hasSoft(), true);
  assert.equal("saved" in await field("settings.softShadows"), false);
  unity.told = { graphicsApi: 18, quality: 1, assets: [] };
  assert.equal(profiles.editorChanged(), false);
  unity.told = null;
  assert.equal(profiles.editorChanged(), true);
  assert.equal(profiles.connected, false);
});

test("the editor's level and graphics API go before the files, and a preview and the platform setting before those", (t) => {
  const { project, unity, preview, profiles } = live(t);
  unity.told = { graphicsApi: 21, quality: 0, assets: [] };
  profiles.editorChanged();
  const shown = () => [profiles.environment().platform, profiles.environment().quality];
  assert.deepEqual(shown(), [{ id: "vulkan-windows", source: "unity" }, "Mobile"]);
  assert.ok(preview.apply({ kind: "environment", projectRoot: project.root, set: { quality: "Deferred", platform: "metal-ios" } }));
  assert.deepEqual(shown(), [{ id: "metal-ios", source: "preview" }, "Deferred"]);
  // The index keeps to the files.
  assert.equal(project.rendering.quality, 1);
  // An API the engine has no platform for leaves what the files say.
  unity.told = { graphicsApi: 4, quality: 0, assets: [] };
  preview.apply({ kind: "resetAll" });
  profiles.editorChanged();
  assert.deepEqual(shown()[0], { id: "d3d12", source: "editor-default" });

  const chosen = live(t, "metal-macos");
  chosen.unity.told = { graphicsApi: 21, quality: 0, assets: [] };
  chosen.profiles.editorChanged();
  assert.deepEqual(chosen.profiles.environment().platform, { id: "metal-macos", source: "setting" });
});

test("versions without measured rules are told with the nearest measured one", (t) => {
  const { project } = live(t);
  assert.deepEqual(unmeasuredVersions({ ...project, packages: [urp("17.7.3")] }), []);
  // Nothing is told of a package that is not on disk, whose version is not known.
  assert.deepEqual(unmeasuredVersions({ ...project, packages: [urp(null)] }), []);
  assert.deepEqual(unmeasuredVersions({ ...project, editorVersion: "6000.8.0b2", packages: [urp("17.8.0")] }), [
    { product: "Unity", version: "6000.8", used: "6000.7" }, { product: "URP", version: "17.8", used: "17.7" },
  ]);
});

test("a setting whose name the project's URP does not have is marked", async (t) => {
  const { project } = live(t);
  const folder = fixtureTree(t, { "Runtime/Data/Asset.cs": "bool m_SoftShadowsSupported; int m_ShadowCascadeCountNew;", "Runtime/Keywords.cs": '"_SHADOWS_SOFT" "_MAIN_LIGHT_SHADOWS_CASCADE"' });
  const unknown = await unknownSettings({ ...project, packages: [urp("17.8.0", folder)] });
  assert.deepEqual([unknown.has("settings.softShadows"), unknown.has("settings.cascadeCount")], [false, true]);
  // Unity's own copy of a measured version is not read.
  assert.equal((await unknownSettings({ ...project, packages: [urp("17.7.0", folder)] })).size, 0);
  assert.equal((await unknownSettings({ ...project, packages: [urp("17.7.0", folder, false)] })).has("settings.cascadeCount"), true);
  assert.equal((await unknownSettings({ ...project, packages: [urp("17.8.0", path.join(folder, "gone"))] })).size, 0);
});

test("a value the file has and that has no known meaning is marked, next to the one used instead", async (t) => {
  const { root, project, unity, profiles, field } = live(t);
  assert.deepEqual(project.rendering.unknownValues, []);
  const renderer = "Assets/Settings/PC_Renderer.asset";
  const { objects, ...asset } = inMemory(root, renderer, {});
  unity.told = { graphicsApi: 18, quality: 1, assets: [{ ...asset, objects: objects.map((object) => ("m_RenderingMode" in object.fields ? { ...object, fields: { ...object.fields, m_RenderingMode: "4" } } : object)) }] };
  profiles.editorChanged();
  const { base, unknown } = await field("settings.renderingPath");
  assert.deepEqual([base, unknown], ["forward", "value"]);
  assert.equal("unknown" in await field("settings.ssao"), false);
});

test("a project's form and preview have only what its version of URP has", async (t) => {
  const { project, preview, profiles, field } = live(t);
  preview.apply({ kind: "environment", projectRoot: project.root, set: { platform: "metal-ios", settings: { exposure: false, renderingPath: "deferred-plus", ssao: false } } });
  assert.equal(profiles.environment().items.length, 4);
  // The preview stays when the project gets another version, here one without two of the values.
  const older = new ShaderProfiles(project, preview, () => "", "win32");
  Object.assign(older, { urp: { ...NEWEST_URP, absent: { settings: { exposure: false } }, absentOptions: { "settings.renderingPath": ["deferred-plus"] } } });
  assert.deepEqual(older.environment().items.map(({ key }) => key), ["platform", "settings.ssao"]);
  assert.equal(older.environment().environment!.settings.renderingPath, "forward-plus");
  assert.ok(!older.environment().tokens.includes("_EXPOSURE") && older.environment().tokens.includes("_CLUSTER_LIGHT_LOOP"));
  const fields = (await environmentForm(project, older, 0)).sections.flatMap((section) => section.fields);
  assert.equal(fields.some(({ key }) => key === "settings.exposure"), false);
  const options = (from: typeof fields[number]) => from.options!.map(([value]) => value);
  assert.deepEqual(options(fields.find(({ key }) => key === "settings.renderingPath")!), ["forward", "forward-plus", "deferred"]);
  assert.equal(options(await field("settings.renderingPath")).length, 4);
});
