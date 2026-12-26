// Rendering environment state of the IDE: environment keywords in profile
// tokens, keyword-tab overrides, presets, and which settings turned a keyword
// on. The rules themselves are the engine's (libs/engine/tests/rendering-environment.test.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { MOBILE_TEMPLATE_SETTINGS, type RenderingEnvironmentSettings } from "@clerin/shader-engine/profile/rendering-environment";
import {
  createDefaultRenderingEnvironment,
  enabledMacrosWithEnvironment,
  overridesFromEnabled,
  parseRenderingEnvironment,
  profileKeywordTokens,
} from "../src/scripts/shader-ide/bootstrap/rendering-environment-state";

test("environment tokens: defaults send none, pass-specific keywords get a kind", () => {
  const env = createDefaultRenderingEnvironment();
  const tokens = profileKeywordTokens(["_NORMALMAP"], env);
  assert.ok(tokens.includes("_NORMALMAP") && tokens.includes("_CLUSTER_LIGHT_LOOP"));
  assert.ok(tokens.includes("_SCREEN_SPACE_OCCLUSION@forward"));
  assert.ok(!tokens.some((t) => t.startsWith("@")));
  const android = profileKeywordTokens([], { ...env, platform: "vulkan-android", engine: { ...env.engine, lightmapEncoding: "low" } });
  assert.ok(android.includes("@platform:vulkan-android") && android.includes("@setting:lightmapEncoding=low"));
});

test("a stored value that a field no longer has keeps the default", () => {
  const defaults = createDefaultRenderingEnvironment();
  const read = parseRenderingEnvironment({ settings: { renderingPath: "deferred", msaa: "4x", gone: true }, scene: { mixedLighting: "distance-shadowmask", fog: "exp" }, engine: { colorSpace: "gamma" } });
  assert.deepEqual(read, {
    ...defaults, settings: { ...defaults.settings, renderingPath: "deferred" }, scene: { ...defaults.scene, fog: "exp" }, engine: { ...defaults.engine, colorSpace: "gamma" },
  });
});

test("keyword tab choices on environment keywords become overrides", () => {
  const env = createDefaultRenderingEnvironment();
  const enabled = enabledMacrosWithEnvironment(["_NORMALMAP"], env);
  enabled.delete("_SCREEN_SPACE_OCCLUSION");
  enabled.add("_LIGHT_COOKIES");
  const overrides = overridesFromEnabled(enabled, env);
  assert.deepEqual(overrides, { _LIGHT_COOKIES: true, _SCREEN_SPACE_OCCLUSION: false });
  const again = enabledMacrosWithEnvironment(enabled, { ...env, overrides });
  assert.deepEqual([...again].sort(), [...enabled].sort());
});

test("keyword presets hold material keywords; environment presets hold URP settings", async () => {
  const { resolveHighlightPresetMacros, detectHighlightMacroPresetId } = await import("../src/scripts/shader-ide/highlight-macro-controls");
  const { RENDERING_QUALITY_PRESETS, environmentKeywords, presetSelection } = await import("../src/scripts/shader-ide/bootstrap/rendering-environment-state");
  const env = (settings: RenderingEnvironmentSettings, platform?: string) => {
    const base = createDefaultRenderingEnvironment();
    return { ...base, platform: platform ?? base.platform, settings: { ...settings } };
  };
  const pc = environmentKeywords(env(RENDERING_QUALITY_PRESETS.pc), "forward");
  assert.ok(pc.has("_REFLECTION_PROBE_ATLAS") && pc.has("_CLUSTER_LIGHT_LOOP") && !pc.has("_ADDITIONAL_LIGHTS"));
  assert.ok(environmentKeywords(env(RENDERING_QUALITY_PRESETS["pc-deferred"]), "gbuffer").has("_RENDER_PASS_ENABLED"));
  assert.ok(!environmentKeywords(env(RENDERING_QUALITY_PRESETS["pc-forward"]), "forward").has("_CLUSTER_LIGHT_LOOP"));
  assert.equal(environmentKeywords(env(RENDERING_QUALITY_PRESETS.off), "forward").size, 0);
  assert.ok(environmentKeywords(env(RENDERING_QUALITY_PRESETS.mobile, "vulkan-android"), "forward").has("EVALUATE_SH_VERTEX"));
  assert.deepEqual(resolveHighlightPresetMacros("baseline-none"), []);
  // A keyword preset leaves the environment alone and is found again under any environment.
  const deferred = env(RENDERING_QUALITY_PRESETS["pc-deferred"]);
  const applied = presetSelection(deferred, "lit-default");
  assert.equal(applied.environment, deferred);
  assert.equal(detectHighlightMacroPresetId(applied.enabledMacros), "lit-default");
});

test("each environment keyword names the settings that turned it on", async () => {
  const { environmentKeywordSources } = await import("../src/scripts/shader-ide/bootstrap/rendering-environment-controls");
  const names = (sources: ReturnType<typeof environmentKeywordSources>, keyword: string) =>
    (sources.get(keyword) ?? []).map((s) => (s.kind === "control" ? s.control.key : s.kind));
  const pc = environmentKeywordSources(createDefaultRenderingEnvironment());
  assert.deepEqual(names(pc, "_CLUSTER_LIGHT_LOOP"), ["renderingPath"]);
  // Switches that are off (Screen Space Shadows, XR mobile) turned nothing on.
  assert.deepEqual(names(pc, "_MAIN_LIGHT_SHADOWS_CASCADE"), ["mainLightPerPixel", "mainLightShadows", "cascadeCount", "mainLightCastsShadows"]);
  const mobile = environmentKeywordSources({
    ...createDefaultRenderingEnvironment(),
    platform: "vulkan-android",
    settings: { ...MOBILE_TEMPLATE_SETTINGS },
    overrides: { _LIGHT_LAYERS: true },
  });
  assert.deepEqual(names(mobile, "EVALUATE_SH_VERTEX"), ["platform", "shEvaluation"]);
  assert.deepEqual(names(mobile, "_LIGHT_LAYERS"), ["override"]);
});
