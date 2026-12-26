// Rendering environment: settings -> URP keywords
// (docs/reviews/urp-settings-keywords-2026-12-01.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_SCENE_ASSUMPTIONS,
  MOBILE_TEMPLATE_SETTINGS,
  PC_TEMPLATE_SETTINGS,
  type RenderingEnvironment,
  type RenderingEnvironmentSettings,
  type RenderingPassKind,
} from "../src/profile/rendering-environment";
import { RENDERING_ENVIRONMENT_KEYWORDS, resolveDecalTechnique } from "../src/profile/environment-rules";
import { NEWEST_URP, nearestMeasured, resolveRenderingKeywords, URP_VERSIONS } from "../src/profile/urp-versions";
import { ENVIRONMENT_FIELDS, ENVIRONMENT_SECTIONS, environmentBrief, fieldValues, withSetting } from "../src/profile/environment-fields";
import { keywordReasons } from "../src/profile/environment-reasons";
import { briefText, reasonsText } from "../src/profile/environment-text";
import { passKindKeywordTokens, splitProfileKeywords } from "../src/unit/unity-pass-unit";
import { WorkspaceAnalyzer } from "../src/unit/workspace-analyzer";

const enabled = (environment: RenderingEnvironment, platform: string, pass: RenderingPassKind = "forward") => resolveRenderingKeywords(environment, platform, pass, NEWEST_URP);
const keywords = (settings: RenderingEnvironmentSettings, platform: string, pass: "forward" | "gbuffer" | "depth-normals" = "forward") =>
  [...enabled({ settings, scene: DEFAULT_SCENE_ASSUMPTIONS }, platform, pass)].sort();

test("PC template on D3D11 matches the review's template table", () => {
  assert.deepEqual(keywords(PC_TEMPLATE_SETTINGS, "d3d11"), [
    "_ADDITIONAL_LIGHT_SHADOWS", "_CLUSTER_LIGHT_LOOP", "_FORWARD_PLUS", "BILLBOARD_FACE_CAMERA_POS", "_LIGHT_LAYERS", "_MAIN_LIGHT_SHADOWS_CASCADE",
    "_REFLECTION_PROBE_ATLAS", "_REFLECTION_PROBE_BLENDING", "_REFLECTION_PROBE_BOX_PROJECTION",
    "_SCREEN_SPACE_OCCLUSION", "_SHADOWS_SOFT", "_EXPOSURE",
  ].sort());
});

test("Mobile template on Android: Forward, no atlas, SH per vertex", () => {
  assert.deepEqual(keywords(MOBILE_TEMPLATE_SETTINGS, "vulkan-android"), [
    "EVALUATE_SH_VERTEX", "BILLBOARD_FACE_CAMERA_POS", "_ADDITIONAL_LIGHTS", "_LIGHT_LAYERS", "_MAIN_LIGHT_SHADOWS",
    "_REFLECTION_PROBE_BLENDING", "_REFLECTION_PROBE_BOX_PROJECTION", "_EXPOSURE",
  ].sort());
});

test("a Fog volume picks the fog mode keyword; exposure and falloff follow Graphics settings", () => {
  const scene = (fogVolume: "none" | "analytic" | "volumetric") => ({ ...DEFAULT_SCENE_ASSUMPTIONS, fogVolume });
  const fog = (volumetricFog: boolean, fogVolume: "none" | "analytic" | "volumetric") =>
    [...enabled({ settings: { ...PC_TEMPLATE_SETTINGS, volumetricFog }, scene: scene(fogVolume) }, "d3d11")]
      .filter((k) => /FOG/.test(k)).sort();
  assert.deepEqual(fog(false, "volumetric"), []);
  assert.deepEqual(fog(true, "none"), []);
  assert.deepEqual(fog(true, "analytic"), ["_FOG_ANALYTIC", "_VOLUMETRIC_FOG"]);
  assert.deepEqual(fog(true, "volumetric"), ["_FOG_VOLUMETRIC", "_VOLUMETRIC_FOG"]);
  const other = keywords({ ...PC_TEMPLATE_SETTINGS, exposure: false, lightFalloff: "quadratic" }, "d3d11");
  assert.ok(!other.includes("_EXPOSURE") && other.includes("_LIGHT_FALLOFF_QUADRATIC"));
});

test("screen space reflections need the feature and a volume that leaves them on; After Opaque keeps only the smoothness", () => {
  const found = (settings: Partial<RenderingEnvironmentSettings>, mode: "none" | "opaque" = "opaque") =>
    (["forward", "gbuffer", "depth-normals", "other"] as const).map((pass) => [...enabled(
      { settings: { ...PC_TEMPLATE_SETTINGS, ...settings }, scene: { ...DEFAULT_SCENE_ASSUMPTIONS, screenSpaceReflection: mode } }, "d3d11", pass)]
      .filter((name) => /REFLECTION$|SMOOTHNESS/.test(name)).join());
  assert.deepEqual(found({}), ["", "", "", ""]);
  assert.deepEqual(found({ screenSpaceReflection: true }), ["_SCREEN_SPACE_REFLECTION", "_SCREEN_SPACE_REFLECTION", "_WRITE_SMOOTHNESS", ""]);
  assert.deepEqual(found({ screenSpaceReflection: true, screenSpaceReflectionAfterOpaque: true }), ["", "", "_WRITE_SMOOTHNESS", ""]);
  assert.deepEqual(found({ screenSpaceReflection: true }, "none"), ["", "", "", ""]);
});

test("the Quality settings' Shadowmask Mode tells Shadowmask from Distance Shadowmask", () => {
  const found = (shadowmaskMode: "shadowmask" | "distance-shadowmask", mixedLighting: "subtractive" | "shadowmask") =>
    [...enabled({ settings: { ...PC_TEMPLATE_SETTINGS, shadowmaskMode }, scene: { ...DEFAULT_SCENE_ASSUMPTIONS, mixedLighting } }, "d3d11")]
      .filter((name) => /SHADOWMASK|SHADOW_MIXING|SUBTRACTIVE/.test(name)).sort();
  assert.deepEqual(found("shadowmask", "shadowmask"), ["LIGHTMAP_SHADOW_MIXING", "SHADOWS_SHADOWMASK"]);
  assert.deepEqual(found("distance-shadowmask", "shadowmask"), ["SHADOWS_SHADOWMASK"]);
  assert.deepEqual(found("distance-shadowmask", "subtractive"), ["LIGHTMAP_SHADOW_MIXING", "_MIXED_LIGHTING_SUBTRACTIVE"]);
});

test("atlas needs a clustered path; deferred always enables the render pass keyword", () => {
  assert.ok(!keywords({ ...PC_TEMPLATE_SETTINGS, renderingPath: "forward" }, "d3d11").includes("_REFLECTION_PROBE_ATLAS"));
  const deferred = keywords({ ...PC_TEMPLATE_SETTINGS, renderingPath: "deferred", accurateGbufferNormals: true }, "d3d11", "gbuffer");
  for (const name of ["_RENDER_PASS_ENABLED", "_GBUFFER_NORMALS_OCT", "_WRITE_RENDERING_LAYERS"]) assert.ok(deferred.includes(name), name);
  assert.ok(!deferred.includes("_SCREEN_SPACE_OCCLUSION"));
});

test("decal technique follows path and platform", () => {
  const decal = { ...PC_TEMPLATE_SETTINGS, decal: "automatic" as const };
  assert.equal(resolveDecalTechnique(decal, "d3d11"), "dbuffer");
  assert.equal(resolveDecalTechnique(decal, "vulkan-android"), "screen-space");
  assert.equal(resolveDecalTechnique({ ...decal, renderingPath: "deferred" }, "gles3-android"), "gbuffer");
  assert.equal(resolveDecalTechnique({ ...decal, renderingPath: "deferred", accurateGbufferNormals: true }, "vulkan-android"), "dbuffer");
  assert.ok(keywords(decal, "d3d11").includes("_DBUFFER_MRT3"));
  assert.ok(!keywords({ ...decal, decal: "dbuffer" }, "gles3-android").includes("_DBUFFER_MRT3"));
});

test("XR mobile uses soft shadow tiers; WebGL drops APV", () => {
  const quest = keywords({ ...PC_TEMPLATE_SETTINGS, softShadowQuality: "medium" }, "vulkan-quest");
  assert.ok(quest.includes("_SHADOWS_SOFT_MEDIUM") && !quest.includes("_SHADOWS_SOFT"));
  const apv = { ...PC_TEMPLATE_SETTINGS, adaptiveProbeVolumes: true, probeVolumeShBands: 2 as const };
  assert.ok(keywords(apv, "d3d11").includes("PROBE_VOLUMES_L2"));
  assert.ok(!keywords(apv, "gles3-web").includes("PROBE_VOLUMES_L2"));
  assert.ok(keywords(apv, "webgpu-web").includes("PROBE_VOLUMES_L2"));
});

test("the keywords the rules turn on are the ones listed as the environment's", () => {
  // Every pair of values, since one setting often counts only with another.
  const changes = ENVIRONMENT_FIELDS.filter(({ key }) => !key.startsWith("engine.")).flatMap((field) => fieldValues(field).map((value) => [field.key, value] as const));
  const found = new Set<string>();
  for (const first of changes) {
    for (const second of changes) {
      const environment = [first, second].reduce<RenderingEnvironment>((values, [key, value]) => withSetting(values, key, value),
        { settings: PC_TEMPLATE_SETTINGS, scene: DEFAULT_SCENE_ASSUMPTIONS });
      for (const pass of ["forward", "gbuffer", "depth-normals"] as const) {
        for (const name of enabled(environment, "d3d12", pass)) found.add(name);
      }
    }
  }
  assert.deepEqual([...found].sort(), [...RENDERING_ENVIRONMENT_KEYWORDS].sort());
});

test("a keyword's reasons are the settings that have it on, or that alone would turn it on", () => {
  const reasons = (settings: Partial<RenderingEnvironmentSettings>, pass: "forward" | "gbuffer" = "forward", platform = "d3d12") => {
    const of = keywordReasons({ settings: { ...PC_TEMPLATE_SETTINGS, ...settings }, scene: DEFAULT_SCENE_ASSUMPTIONS }, platform, pass, NEWEST_URP);
    return (options: string[], value: string | null) => of(options, value).map(({ key, values }) => [key, ...values]);
  };
  const template = reasons({});
  assert.deepEqual(template(["_SHADOWS_SOFT"], "_SHADOWS_SOFT"), [["settings.softShadows"], ["scene.mainLightSoftShadows"]]);
  assert.deepEqual(template(["_LIGHT_COOKIES"], null), [["scene.cookieLights", true]]);
  assert.deepEqual(reasons({ renderingPath: "forward" })(["_CLUSTER_LIGHT_LOOP"], null), [["settings.renderingPath", "Forward+", "Deferred+"]]);
  assert.deepEqual(reasons({ ssaoAfterOpaque: true })(["_SCREEN_SPACE_OCCLUSION"], null), [["settings.ssaoAfterOpaque", false]]);
  // In a pass of another kind no setting turns it on, and two settings that each do are no single reason.
  assert.deepEqual(reasons({}, "gbuffer")(["_SCREEN_SPACE_OCCLUSION"], null), []);
  assert.deepEqual(reasons({ gpuResidentDrawer: true })(["_REFLECTION_PROBE_BLENDING"], "_REFLECTION_PROBE_BLENDING"), []);
  assert.deepEqual(reasons({ shEvaluation: "auto" }, "forward", "vulkan-android")(["EVALUATE_SH_VERTEX"], "EVALUATE_SH_VERTEX"), [["platform", "vulkan-android"], ["settings.shEvaluation"]]);
});

test("the reasons read as a line of the main ones and one of all", () => {
  const environment = { settings: { ...PC_TEMPLATE_SETTINGS, ssaoAfterOpaque: true }, scene: DEFAULT_SCENE_ASSUMPTIONS };
  const of = keywordReasons(environment, "d3d12", "forward", NEWEST_URP);
  const text = (name: string, value: string | null) => reasonsText(of([name], value), { nameOf: (key) => key, off: "Off" });
  const shadows = "Main Light: Per Pixel, Main Light: Cast Shadows";
  assert.deepEqual(text("_MAIN_LIGHT_SHADOWS_CASCADE", "_MAIN_LIGHT_SHADOWS_CASCADE"), { short: `${shadows} +2`, full: `${shadows}, Cascade Count, scene.mainLightCastsShadows` });
  assert.equal(text("_SCREEN_SPACE_OCCLUSION", null).full, "SSAO: After Opaque: Off");
  assert.equal(text("_ADDITIONAL_LIGHTS", null).full, "Rendering Path: Forward / Deferred");
});

test("a folded section is summed up by its main settings that are on", () => {
  const brief = (id: string, settings: Partial<RenderingEnvironmentSettings> = {}) => {
    const { fields } = ENVIRONMENT_SECTIONS.find((section) => section.id === id)!;
    return briefText(environmentBrief(fields, { settings: { ...PC_TEMPLATE_SETTINGS, ...settings }, scene: DEFAULT_SCENE_ASSUMPTIONS }), { nameOf: (key) => key });
  };
  assert.equal(brief("urpAsset"), "Additional Lights Per Pixel, Cascades 4, Soft Shadows");
  assert.deepEqual([brief("renderer"), brief("rendererFeatures", { ssao: false }), brief("lights")],
    ["Forward+", "", "scene.mainLightCastsShadows, scene.additionalLightsVisible"]);
});

test("the versions of URP with rules are those whose C# the rules were read against", () => {
  // `pnpm check:urp-keywords --update` records a version once its keywords are sorted out.
  const record = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "../../../tools/checks/urp-keywords.json"), "utf8")) as { versions: string[] };
  assert.deepEqual(record.versions, URP_VERSIONS.map(({ version }) => version).sort());
});

test("a version takes the rules of its own minor version, of the nearest one, or of the newest", () => {
  const used = (version: string | null) => Object.values(nearestMeasured(version, ["18.0", "17.7"]));
  assert.deepEqual(["18.0.2", "17.7.11", "17.6.0", "17.10.0", "18.3.0", "19.0.0"].map(used), [
    ["18.0", "18.0"], ["17.7", "17.7"], ["17.6", "17.7"], ["17.10", "17.7"], ["18.3", "18.0"], ["19.0", "18.0"],
  ]);
  assert.deepEqual([null, "", "file:../urp"].map(used), [[null, "18.0"], [null, "18.0"], [null, "18.0"]]);
});

// ---- profile tokens: the environment travels inside the keyword list ----

test("profile tokens split into platform, settings and the keywords of a pass", () => {
  const split = splitProfileKeywords(
    ["@platform:vulkan-android", "@setting:lightmapEncoding=low", "@setting:colorSpace=bogus", "_A", "_W@depth-normals", "_F@forward"],
    "DepthNormals",
  );
  assert.equal(split.platform, "vulkan-android");
  assert.deepEqual(split.settings, { lightmapEncoding: "low" });
  assert.deepEqual(split.keywords.sort(), ["_A", "_W"]);
  assert.deepEqual(splitProfileKeywords(["_F@forward"], null).keywords, ["_F"]);
});

test("keywords every pass kind has travel as names, the rest per pass kind", () => {
  const tokens = passKindKeywordTokens((kind) => new Set(kind === "forward" ? ["_A", "_F"] : kind === "gbuffer" ? ["_A", "_G"] : ["_A"]));
  assert.deepEqual(tokens.sort(), ["_A", "_F@forward", "_G@gbuffer"]);
  const screen = passKindKeywordTokens((kind) => enabled(
    { settings: { ...PC_TEMPLATE_SETTINGS, screenSpaceShadows: true }, scene: DEFAULT_SCENE_ASSUMPTIONS }, "d3d11", kind));
  assert.ok(screen.includes("_MAIN_LIGHT_SHADOWS_SCREEN@forward") && screen.includes("_MAIN_LIGHT_SHADOWS_CASCADE@other"));
  assert.deepEqual(splitProfileKeywords(screen, "ShadowCaster").keywords.filter((name) => name.startsWith("_MAIN")), ["_MAIN_LIGHT_SHADOWS_CASCADE"]);
});

test("the analyzer reads platform tokens", async () => {
  const analyzer = new WorkspaceAnalyzer({ fetchSource: async () => null });
  analyzer.setDocument("Assets/P.hlsl", "#if defined(SHADER_API_MOBILE)\nfloat mobile;\n#endif\n");
  const inactive = async (keywords: string[]) =>
    ((await analyzer.analyze("Assets/P.hlsl", 1, { keywords }))!.services.unit.result.inactiveRanges.get("Assets/P.hlsl") ?? []).length;
  assert.equal(await inactive([]), 1);
  assert.equal(await inactive(["@platform:vulkan-android"]), 0);
});
