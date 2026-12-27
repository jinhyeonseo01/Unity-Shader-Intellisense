import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ENVIRONMENT_FIELDS } from "@clerin/shader-engine/profile/environment-fields";
import { DEFAULT_SCENE_ASSUMPTIONS } from "@clerin/shader-engine/profile/rendering-environment";
import { fieldIn, NEWEST_URP, urpVersionOf } from "@clerin/shader-engine/profile/urp-versions";
import { settingChangesDefines, type UnitySettings } from "@clerin/shader-engine/unit/unity-pass-unit";
import { ProjectAnalyses } from "../src/project/project-analyses";
import { engineSettings } from "../src/project/player-settings";
import { environmentKeywords, environmentTokens, readProjectRendering, readQualityLevel } from "../src/project/rendering-settings";
import { parseUnityYaml } from "../src/project/unity-yaml";
import { fixtureTree, testProject, unityProject } from "./fixture-tree";

// A Unity project whose quality levels are URP's template Mobile and PC
// assets, a Deferred+ asset with most settings changed, an asset with no
// settings written (URP's defaults) and a level with no pipeline asset.
const FIXTURE = fileURLToPath(new URL("./fixtures/urp-settings", import.meta.url));
// What Unity 6000.7 reads from it: pnpm oracle:rendering-settings.
const UNITY = JSON.parse(fs.readFileSync(`${FIXTURE}.unity.json`, "utf8")) as {
  levels: { name: string; pipelineAsset: string | null; settings: Record<string, unknown> | null; volumes: Record<string, string> | null; sceneVolumes: Record<string, string> | null }[];
  /** By platform. */
  player: Record<string, Record<string, string>>;
};

const URP = [{ name: "com.unity.render-pipelines.universal" }];
// The platform as a Windows editor of 6000.7 picks it for a project with no Player settings.
const AUTO = { setting: "auto", os: "win32" as const };

test("each quality level reads as Unity reads it", () => {
  // The settings that only another version of URP has are not in what Unity read.
  const measured = new Set<string>(ENVIRONMENT_FIELDS.filter((field) => fieldIn(urpVersionOf("17.7"), field)).map(({ key }) => key));
  assert.equal(UNITY.levels.length, 5);
  UNITY.levels.forEach((unity, level) => {
    const read = readQualityLevel(FIXTURE, level);
    assert.equal(read.pipelineAsset, unity.pipelineAsset, unity.name);
    const settings = read.environment && Object.fromEntries(Object.entries(read.environment.settings).filter(([name]) => measured.has(`settings.${name}`)));
    assert.deepEqual(settings, unity.settings, unity.name);
    // The profile of a scene lies over the project's. The rest of the scene is in no file.
    const underScene = readQualityLevel(FIXTURE, level, null, "Assets/Settings/Scene_Profile.asset");
    for (const [{ environment }, volumes] of [[read, unity.volumes], [underScene, unity.sceneVolumes]] as const) {
      assert.deepEqual(environment && environment.scene, volumes && { ...DEFAULT_SCENE_ASSUMPTIONS, ...volumes }, unity.name);
    }
  });
});

test("the Player settings read as Unity reads them, for the build target of each platform", () => {
  const { player } = readProjectRendering(FIXTURE, URP, AUTO);
  for (const [platform, unity] of Object.entries(UNITY.player)) {
    // Unity also has a normal map encoding where it gives no define, such as on Windows.
    const counts = ([name]: [string, string]) => settingChangesDefines(platform, name as keyof UnitySettings);
    assert.deepEqual(Object.entries(engineSettings(platform, player)).filter(counts), Object.entries(unity).filter(counts), platform);
  }
});

test("the editor's quality level gives the keywords shaders are analyzed under", () => {
  const rendering = readProjectRendering(FIXTURE, URP, AUTO);
  assert.deepEqual(rendering.qualityLevels, ["Mobile", "PC", "Deferred", "Defaults", "Built-in"]);
  assert.equal(rendering.quality, 1);
  assert.equal(rendering.pipelineAsset, "Assets/Settings/PC_RPAsset.asset");
  assert.equal(rendering.source, "project");
  assert.deepEqual(rendering.platform, { id: "d3d12", source: "editor-default" });
  assert.deepEqual(rendering.keywords, ["@platform:d3d12", "@setting:colorSpace=gamma", "@setting:shaderPrecision=unified", "@setting:lightmapEncoding=high",
    ...environmentKeywords(readQualityLevel(FIXTURE, 1).environment!, "d3d12", NEWEST_URP)]);
  assert.ok(rendering.keywords.includes("_CLUSTER_LIGHT_LOOP") && rendering.keywords.includes("_SCREEN_SPACE_OCCLUSION@forward"));
  // Every file the environment came from, to read it again when one changes.
  const files = rendering.files.map((file) => path.relative(FIXTURE, file).split(path.sep).join("/"));
  for (const file of ["ProjectSettings/QualitySettings.asset", "ProjectSettings/GraphicsSettings.asset", "Assets/Settings/PC_RPAsset.asset",
    "Assets/Settings/PC_Renderer.asset", "Assets/Settings/UniversalRenderPipelineGlobalSettings.asset",
    "Assets/Settings/DefaultVolumeProfile.asset", "Assets/Settings/SampleSceneProfile.asset"]) assert.ok(files.includes(file), file);
});

test("a file Unity did not write as text, or an asset that is not there, gives URP's PC template to a URP project", (t) => {
  const quality = (guid: string) => [
    "%YAML 1.1", "--- !u!47 &1", "QualitySettings:", "  m_CurrentQuality: 0", "  m_QualitySettings:",
    "  - serializedVersion: 5", "    name: Only", `    customRenderPipeline: {fileID: 11400000, guid: ${guid}, type: 2}`, "",
  ].join("\n");
  const root = fixtureTree(t, {
    ...unityProject("Binary"),
    "Binary/ProjectSettings/QualitySettings.asset": "\0\0\0\0\0\0\0\u001a binary",
    ...unityProject("Missing"),
    "Missing/ProjectSettings/QualitySettings.asset": quality("0123456789abcdef0123456789abcdef"),
  });
  const binary = readProjectRendering(path.join(root, "Binary"), URP, AUTO);
  assert.deepEqual(binary.notice, { reason: "binary", file: "ProjectSettings/QualitySettings.asset" });
  assert.equal(binary.source, "preset");
  assert.ok(binary.keywords.includes("_CLUSTER_LIGHT_LOOP"));
  const missing = readProjectRendering(path.join(root, "Missing"), URP, AUTO);
  assert.deepEqual([missing.notice, missing.source, missing.qualityLevels], [{ reason: "missing", file: "ProjectSettings/QualitySettings.asset" }, "preset", ["Only"]]);
  // Without the URP package the project renders some other way: no URP keywords.
  const withoutUrp = readProjectRendering(path.join(root, "Binary"), [], AUTO);
  assert.deepEqual([withoutUrp.source, withoutUrp.keywords], ["none", ["@platform:d3d12", "@setting:lightmapEncoding=high"]]);
});

test("lightmaps are encoded as the Player settings say for the platform's build target, else as Unity does", (t) => {
  // The entries as Unity 6000.7 writes them; a target set to Unity's own quality can have none.
  const player = (...entries: [target: string, quality: number][]) => ["%YAML 1.1", "--- !u!129 &1", "PlayerSettings:",
    `  m_BuildTargetGroupLightmapEncodingQuality:${entries.length ? "" : " []"}`,
    ...entries.flatMap(([target, quality]) => ["  - serializedVersion: 2", `    m_BuildTarget: ${target}`, `    m_EncodingQuality: ${quality}`]), ""].join("\n");
  const root = fixtureTree(t, {
    ...unityProject("Unset"), "Unset/ProjectSettings/ProjectSettings.asset": player(["Android", 1]),
    ...unityProject("Set"), "Set/ProjectSettings/ProjectSettings.asset": player(["Standalone", 1], ["Android", 0], ["iOS", 2]),
  });
  const encoding = (project: string, platform: string) => {
    const { player } = readProjectRendering(path.join(root, project), [], { setting: platform, os: "win32" });
    return environmentTokens(null, platform, engineSettings(platform, player), NEWEST_URP).slice(1);
  };
  // What GetLightmapEncodingQualityForPlatform of Unity 6000.7 answers; normal, the engine's own, needs no token.
  assert.deepEqual(["d3d12", "metal-macos", "vulkan-linux", "vulkan-android", "metal-ios"].map((platform) => encoding("Unset", platform)),
    [["@setting:lightmapEncoding=high"], ["@setting:lightmapEncoding=high"], ["@setting:lightmapEncoding=high"], [], ["@setting:lightmapEncoding=low"]]);
  assert.deepEqual(["d3d12", "vulkan-quest", "metal-ios"].map((platform) => encoding("Set", platform)),
    [[], ["@setting:lightmapEncoding=low"], ["@setting:lightmapEncoding=high"]]);
});

test("Unity's YAML: wrapped flow maps, lists at their key's indentation, quoted text and lines it wraps", () => {
  const [object] = parseUnityYaml([
    "%YAML 1.1",
    "%TAG !u! tag:unity3d.com,2011:",
    "--- !u!114 &11400000",
    "MonoBehaviour:",
    "  m_Shader: {fileID: 4800000, guid: cf852408f2e174538bcd9b7fda1c5ae7,",
    "    type: 3}",
    "  m_List:",
    "  - {fileID: 1}",
    "  - name: First",
    "    value: 1",
    "  m_Name: 'It''s'",
    "  m_Long: a long text that Unity",
    "    wraps onto the next line",
    "  m_Nested:",
    "    inner: {x: 0.5, y: [1, 2]}",
    "  m_Last: 3",
  ].join("\r\n"))!;
  assert.equal(object.className, "MonoBehaviour");
  assert.equal(object.fileId, "11400000");
  assert.deepEqual(object.fields, {
    m_Shader: { fileID: "4800000", guid: "cf852408f2e174538bcd9b7fda1c5ae7", type: "3" },
    m_List: [{ fileID: "1" }, { name: "First", value: "1" }],
    m_Name: "It's",
    m_Long: "a long text that Unity",
    m_Nested: { inner: { x: "0.5", y: ["1", "2"] } },
    m_Last: "3",
  });
  assert.equal(parseUnityYaml("\0\0binary"), null);
});

test("a shader is analyzed under the keywords of its project's environment", async (t) => {
  const shader = [
    'Shader "Test/Layers"', "{", "    SubShader", "    {", "        Pass", "        {", "            HLSLPROGRAM",
    "            #pragma multi_compile _ _LIGHT_LAYERS", "            #if defined(_LIGHT_LAYERS)", "            float layers;",
    "            #endif", "            ENDHLSL", "        }", "    }", "}",
  ].join("\n");
  const files: Record<string, string> = { "Project/Assets/Layers.shader": shader };
  for (const name of ["ProjectSettings/QualitySettings.asset", "ProjectSettings/GraphicsSettings.asset", "Assets/Settings/PC_RPAsset.asset",
    "Assets/Settings/PC_RPAsset.asset.meta", "Assets/Settings/PC_Renderer.asset", "Assets/Settings/PC_Renderer.asset.meta"]) {
    files[`Project/${name}`] = fs.readFileSync(path.join(FIXTURE, name), "utf8");
  }
  const inactive = async (project: ReturnType<typeof testProject>) => {
    const analyses = new ProjectAnalyses([project], process.platform);
    const uri = pathToFileURL(path.join(project.root, "Assets", "Layers.shader")).href;
    analyses.setDocument(uri, shader, 1);
    return (await analyses.documentView(uri))!.view!.inactive;
  };
  assert.deepEqual(await inactive(testProject(t, files)), []);
  assert.deepEqual((await inactive(testProject(t, { "Project/Assets/Layers.shader": shader }))).length, 1);
});
