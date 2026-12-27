// What the rules of the rendering environment answer for each version of URP,
// kept in urp-keywords-<version>.json. A new version of URP changes the rules
// of its own only: the results of the others stay as they are. The file says
// what the rules answered when it was written; urp-keywords-<version>.unity.json
// has what Unity answered, for the platform it was measured on.
//
// A rule that was wrong changes the file. Write it again and read the diff:
//   node --import ./tools/_lib/ts-register.mjs libs/engine/tests/urp-versions.test.ts --update
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ENVIRONMENT_FIELDS, fieldValues, withSetting, type SettingValue } from "../src/profile/environment-fields";
import { keywordReasons } from "../src/profile/environment-reasons";
import {
  DEFAULT_SCENE_ASSUMPTIONS,
  MOBILE_TEMPLATE_SETTINGS,
  PC_TEMPLATE_SETTINGS,
  type RenderingEnvironment,
  type RenderingEnvironmentSettings,
  type RenderingPassKind,
} from "../src/profile/rendering-environment";
import { acceptedIn, fieldIn, NEWEST_URP, resolveRenderingKeywords, URP_VERSIONS, type UrpVersion } from "../src/profile/urp-versions";
import { passKindKeywordTokens } from "../src/unit/unity-pass-unit";

// One platform of each kind the rules tell apart, first the one they mostly say nothing of.
const PLATFORMS = ["d3d12", "vulkan-android", "gles3-android", "gles3-web", "vulkan-quest", "switch"];
// The deferred paths and decals decide several rules together, which two changes to a template do not reach.
const STARTS: Record<string, RenderingEnvironmentSettings> = {
  PC: PC_TEMPLATE_SETTINGS,
  Mobile: MOBILE_TEMPLATE_SETTINGS,
  "Deferred with decals": { ...PC_TEMPLATE_SETTINGS, renderingPath: "deferred", decal: "automatic", decalLayers: true },
};

type Change = { key: string; value: SettingValue };

/** The keywords of an environment, then those that each setting, and two of them together where that is not both alone, add or take. */
function results(urp: UrpVersion): Record<string, string> {
  const changes = ENVIRONMENT_FIELDS.filter(({ key }) => !key.startsWith("engine.")).flatMap((field) => fieldIn(urp, field) ?? []).flatMap((field) => fieldValues(field).map((value): Change => ({ key: field.key, value })));
  const out: Record<string, string> = {};
  for (const [start, settings] of Object.entries(STARTS)) {
    for (const platform of PLATFORMS) {
      const keywords = (...made: Change[]) => {
        const environment = made.reduce<RenderingEnvironment>((values, { key, value }) => withSetting(values, key, value), { settings, scene: DEFAULT_SCENE_ASSUMPTIONS });
        return new Set(passKindKeywordTokens((kind) => resolveRenderingKeywords(environment, platform, kind, urp)));
      };
      const base = keywords();
      const difference = (now: ReadonlySet<string>) => [...[...now].filter((name) => !base.has(name)).map((name) => `+${name}`), ...[...base].filter((name) => !now.has(name)).map((name) => `-${name}`)].sort();
      const alone = new Map(changes.map((change) => [change, difference(keywords(change))]));
      out[`${start}, ${platform}`] = [...base].sort().join(" ");
      for (const [change, found] of alone) {
        if (found.length) out[`${start}, ${platform}: ${change.key} ${change.value}`] = found.join(" ");
      }
      // Two changes tell the same on each platform, but for the rules that the start and the platform decide.
      if (platform !== PLATFORMS[0]) continue;
      for (const [index, first] of changes.entries()) {
        for (const second of changes.slice(index + 1)) {
          if (first.key === second.key) continue;
          const found = difference(keywords(first, second)).join(" ");
          const both = [...new Set([...alone.get(first)!, ...alone.get(second)!])].sort().join(" ");
          if (found !== both) out[`${start}, ${platform}: ${first.key} ${first.value}, ${second.key} ${second.value}`] = found;
        }
      }
    }
  }
  return out;
}

for (const urp of URP_VERSIONS) {
  test(`URP ${urp.version}: settings give the keywords they gave before`, () => {
    const file = path.join(import.meta.dirname, `urp-keywords-${urp.version}.json`);
    const now = results(urp);
    if (process.argv.includes("--update")) fs.writeFileSync(file, `${JSON.stringify(now, null, 1)}\n`);
    assert.deepEqual(now, JSON.parse(fs.readFileSync(file, "utf8")));
  });
}

// `pnpm oracle:rendering-keywords` writes what Unity turned on.
type UnityKeywords = {
  graphicsApi: string;
  keywords: string[];
  /** What the changes are to. */
  base: RenderingEnvironment;
  /** `gtao`: which of the two kinds of occlusion ran. `on`: by pass, the places in `keywords`. */
  cases: { change: Record<string, SettingValue>; gtao?: true; on: Partial<Record<RenderingPassKind, string>> }[];
};

// An editor has the variants of every light, so deferred goes by the lights
// whatever Mixed Lighting says; a build goes by the setting, as the rules do
// (DeferredLights.ResolveMixedLightingMode).
const onlyInEditor = (name: string, { settings }: RenderingEnvironment) =>
  !settings.mixedLighting && settings.renderingPath.startsWith("deferred") && /^(?:LIGHTMAP_SHADOW_MIXING|SHADOWS_SHADOWMASK|_MIXED_LIGHTING_SUBTRACTIVE)$/.test(name);
// The first of a group without an off variant is on where no rule gives another: the analyzer takes it by itself.
const UNSAID = "_FOG_ANALYTIC";
// Keywords of passes that do not read them stay as the pass before left them.
const DEPTH_NORMALS = new Set(["_WRITE_SMOOTHNESS", "_WRITE_RENDERING_LAYERS"]);

for (const urp of URP_VERSIONS) {
  test(`URP ${urp.version}: settings give the keywords that Unity turned on`, () => {
    const unity = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, `urp-keywords-${urp.version}.unity.json`), "utf8")) as UnityKeywords;
    assert.equal(unity.graphicsApi, "Direct3D11");
    const base: RenderingEnvironment = { settings: { ...PC_TEMPLATE_SETTINGS, ...unity.base.settings }, scene: { ...DEFAULT_SCENE_ASSUMPTIONS, ...unity.base.scene } };
    const others = unity.cases.flatMap(({ change, gtao, on }) => {
      const environment = Object.entries(change).reduce((values, [key, value]) => withSetting(values, key, value), base);
      return Object.entries(on).flatMap(([pass, places]) => {
        const real = new Set(places.split(" ").filter(Boolean).map((place) => unity.keywords[Number(place)]));
        const rules = resolveRenderingKeywords(environment, "d3d11", pass as RenderingPassKind, urp);
        const wrong = unity.keywords.filter((name) => real.has(name) !== rules.has(name) && !(name === UNSAID && real.has(name))
          && (pass !== "depth-normals" || DEPTH_NORMALS.has(name)) && !(real.has(name) && onlyInEditor(name, environment)));
        return wrong.map((name) => `${name} is ${real.has(name) ? "on" : "off"} in ${pass}${gtao ? " with GTAO" : ""}: ${JSON.stringify(change)}`);
      });
    });
    assert.deepEqual(others, []);
  });
}

// A version before some of the newest one's settings, as an older version is written down.
const OLDER: UrpVersion = {
  version: "1.0",
  rules: { ...NEWEST_URP.rules, shadows: ({ settings }, add) => { if (settings.softShadows) add("_SHADOWS_SOFT"); } },
  absent: { settings: { exposure: false }, scene: { fog: "none" } },
  absentOptions: { "settings.renderingPath": ["deferred-plus"] },
};

test("what a version does not have changes nothing in it, whatever the values say", () => {
  const environment: RenderingEnvironment = { settings: PC_TEMPLATE_SETTINGS, scene: { ...DEFAULT_SCENE_ASSUMPTIONS, fog: "exp2" } };
  const newest = resolveRenderingKeywords(environment, "d3d12", "forward", NEWEST_URP);
  const older = resolveRenderingKeywords(environment, "d3d12", "forward", OLDER);
  // Off with the settings it lacks, and by its own rules for shadows; the other topics are the newest one's.
  assert.deepEqual([...newest].filter((name) => !older.has(name)).sort(), ["FOG_EXP2", "_ADDITIONAL_LIGHT_SHADOWS", "_EXPOSURE", "_MAIN_LIGHT_SHADOWS_CASCADE"]);
  assert.deepEqual([...older].filter((name) => !newest.has(name)), []);

  assert.deepEqual([["settings.exposure", true], ["settings.renderingPath", "deferred-plus"], ["settings.renderingPath", "deferred"], ["settings.none", true]]
    .map(([key, value]) => [acceptedIn(NEWEST_URP, key as string, value), acceptedIn(OLDER, key as string, value)]), [[true, false], [true, false], [true, true], [false, false]]);
});

test("a keyword's reasons name only the settings and choices the version has", () => {
  const environment: RenderingEnvironment = { settings: { ...PC_TEMPLATE_SETTINGS, exposure: false, renderingPath: "forward" }, scene: DEFAULT_SCENE_ASSUMPTIONS };
  const reasons = (urp: UrpVersion, name: string) => keywordReasons(environment, "d3d12", "forward", urp)([name], null).map(({ key, values }) => [key, ...values]);
  assert.deepEqual([reasons(NEWEST_URP, "_EXPOSURE"), reasons(OLDER, "_EXPOSURE")], [[["settings.exposure", true]], []]);
  assert.deepEqual([reasons(NEWEST_URP, "_CLUSTER_LIGHT_LOOP"), reasons(OLDER, "_CLUSTER_LIGHT_LOOP")],
    [[["settings.renderingPath", "Forward+", "Deferred+"]], [["settings.renderingPath", "Forward+"]]]);
});
