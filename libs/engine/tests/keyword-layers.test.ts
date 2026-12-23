// Previewed keywords over the material's and the environment's.
import assert from "node:assert/strict";
import { test } from "node:test";
import { KEYWORD_CHOICES, keywordOwner, KEYWORD_SECTIONS } from "../src/profile/keyword-catalog";
import { keywordGroupValue, layeredKeywords, withoutSelection, withSelection } from "../src/profile/keyword-layers";
import { ENVIRONMENT_SECTIONS, environmentFieldAccepts } from "../src/profile/environment-fields";
import { DEFAULT_SCENE_ASSUMPTIONS, PC_TEMPLATE_SETTINGS } from "../src/profile/rendering-environment";
import { UNITY_SETTING_DEFAULTS } from "../src/unit/unity-pass-unit";

const environment = ["@platform:d3d12", "_FOG", "_SHADOWS", "_SSAO@forward"];
const layers = { environment, material: ["_DETAIL_A"], selections: [] };
const shadows = { options: ["_", "_SHADOWS", "_SHADOWS_CASCADE"] };

test("a previewed option replaces what the layers below turned on in its group, in every kind of pass", () => {
  assert.deepEqual(layeredKeywords(layers), ["@platform:d3d12", "_DETAIL_A", "_FOG", "_SHADOWS", "_SSAO@forward"]);
  const selections = [
    { options: ["_SHADOWS", "_SHADOWS_CASCADE"], value: "_SHADOWS_CASCADE" },
    { options: ["_SSAO"], value: null },
  ];
  assert.deepEqual(layeredKeywords({ ...layers, selections }), ["@platform:d3d12", "_DETAIL_A", "_FOG", "_SHADOWS_CASCADE"]);
});

test("a group tells its value, the layer that set it and the value it goes back to", () => {
  const value = (options: string[], selections: Parameters<typeof withSelection>[0] = [], pass: string | null = "ForwardLit") =>
    keywordGroupValue({ options }, { ...layers, selections }, pass);
  const off = { value: null, source: "default", displaced: [] };
  assert.deepEqual(value(["_", "_SSAO"]).applied, { value: "_SSAO", source: "environment", displaced: [] });
  assert.deepEqual(value(["_", "_SSAO"], [], "ShadowCaster").applied, off, "an environment keyword of another kind of pass");
  assert.deepEqual(value(["_", "_DETAIL_A", "_DETAIL_B"]).base, { value: "_DETAIL_A", source: "material", displaced: [] });
  assert.deepEqual(value(["_X", "_Y"]).base, { value: "_X", source: "default", displaced: [] }, "a group without an off option");

  const cascade = [{ options: ["_SHADOWS", "_SHADOWS_CASCADE"], value: "_SHADOWS_CASCADE" }];
  assert.deepEqual(keywordGroupValue(shadows, { ...layers, selections: cascade }, null), {
    base: { value: "_SHADOWS", source: "environment", displaced: [] },
    applied: { value: "_SHADOWS_CASCADE", source: "preview", displaced: [] },
  });
  // Turned off is a choice; following the base is the absence of one.
  const none = [{ options: ["_FOG"], value: null }];
  assert.deepEqual(value(["_", "_FOG"], none).applied, { value: null, source: "preview", displaced: [] });
  assert.equal(value(["_", "_FOG"], none).base.value, "_FOG");
  assert.deepEqual(keywordGroupValue(shadows, { environment: ["_SHADOWS", "_SHADOWS_CASCADE"], material: [], selections: [] }, null).base,
    { value: "_SHADOWS", source: "environment", displaced: ["_SHADOWS_CASCADE"] });
});

test("a material's own pick replaces the environment's keyword and lies under the preview", () => {
  const materialSelections = [{ options: ["_SHADOWS", "_SHADOWS_CASCADE"], value: "_SHADOWS_CASCADE" }, { options: ["_FOG"], value: null }];
  const saved = { ...layers, materialSelections };
  assert.deepEqual(layeredKeywords(saved), ["@platform:d3d12", "_DETAIL_A", "_SHADOWS_CASCADE", "_SSAO@forward"]);
  const cascade = { value: "_SHADOWS_CASCADE", source: "material", displaced: [] };
  assert.deepEqual(keywordGroupValue(shadows, saved, null), { base: cascade, applied: cascade });
  const off = { value: null, source: "material", displaced: [] };
  assert.deepEqual(keywordGroupValue({ options: ["_", "_FOG"] }, saved, null).base, off);
  const selections = [{ options: ["_FOG"], value: "_FOG" }];
  assert.deepEqual(keywordGroupValue({ options: ["_", "_FOG"] }, { ...saved, selections }, null),
    { base: off, applied: { value: "_FOG", source: "preview", displaced: [] } });
});

test("one group keeps one selection", () => {
  const first = withSelection([], { options: ["_A", "_B"], value: "_A" });
  const second = withSelection(first, { options: ["_C"], value: "_C" });
  assert.deepEqual(withSelection(second, { options: ["_A", "_B"], value: "_B" }),
    [{ options: ["_C"], value: "_C" }, { options: ["_A", "_B"], value: "_B" }]);
  assert.deepEqual(withoutSelection(second, ["_B"]), [{ options: ["_C"], value: "_C" }]);
});

test("a group belongs to the settings, the material or the scene, and each listed keyword to one section", () => {
  assert.equal(keywordOwner({ kind: "multi_compile", options: ["_", "_MAIN_LIGHT_SHADOWS"] }), "environment");
  assert.equal(keywordOwner({ kind: "shader_feature", options: ["_", "_ADDITIONAL_LIGHTS"] }), "environment");
  assert.equal(keywordOwner({ kind: "shader_feature", options: ["_", "_RIM"] }), "material");
  assert.equal(keywordOwner({ kind: "multi_compile", options: ["_", "INSTANCING_ON"] }), "scene");
  const names = KEYWORD_SECTIONS.flatMap((section) => [...section.names]);
  assert.equal(new Set(names).size, names.length);
  const chosen = KEYWORD_CHOICES.flat();
  assert.equal(new Set(chosen).size, chosen.length);
  assert.deepEqual(chosen.filter((name) => !(names as string[]).includes(name)), []);
});

test("every rendering environment setting is a field that accepts its own values", () => {
  const values = { settings: PC_TEMPLATE_SETTINGS, scene: DEFAULT_SCENE_ASSUMPTIONS, engine: UNITY_SETTING_DEFAULTS };
  const fields = ENVIRONMENT_SECTIONS.flatMap((section) => section.fields);
  for (const [group, defaults] of Object.entries(values)) {
    const keys = fields.filter((field) => field.group === group).map(({ key }) => key);
    assert.deepEqual(keys.sort(), Object.keys(defaults).sort(), group);
    for (const [key, value] of Object.entries(defaults)) assert.ok(environmentFieldAccepts(group as "settings", key, value), `${key}: ${value}`);
  }
  for (const [key, value] of [["renderingPath", "raytraced"], ["cascadeCount", "4"], ["cascadeCount", 5], ["ssao", "true"], ["unknown", true]] as const) {
    assert.equal(environmentFieldAccepts("settings", key, value), false, `${key}: ${value}`);
  }
});
