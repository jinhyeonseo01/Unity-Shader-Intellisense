// A shader that follows the material selected in Unity.
import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { PreviewStore } from "../src/project/preview-store";
import { ShaderProfiles } from "../src/project/shader-profiles";
import type { SelectedMaterial } from "../src/project/unity-bridge";
import type { PreviewChange } from "../src/protocol";
import { testProject } from "./fixture-tree";

const SHADER = "Assets/S.shader";
const material = (name: string, keywords: string[], shader = SHADER, unsaved = false): SelectedMaterial =>
  ({ guid: name.repeat(32), fileId: "2100000", name, path: `Assets/${name}.mat`, shader, keywords, unsaved });

function following(t: TestContext) {
  const project = testProject(t, {});
  const preview = new PreviewStore(process.platform);
  const unity: { selected: SelectedMaterial[] | null } = { selected: [] };
  const profiles = new ShaderProfiles(project, preview, () => "", process.platform, { state: () => "connected", environment: () => null, selectedMaterials: () => unity.selected, shaderNames: () => null });
  type Shader = Extract<PreviewChange, { shader: string }>;
  const change = (given: Shader extends infer C ? C extends Shader ? Omit<C, "projectRoot" | "shader"> : never : never) =>
    preview.apply({ ...given, projectRoot: project.root, shader: SHADER } as PreviewChange);
  const shown = () => {
    const { slot, keywords, follow, unsaved } = profiles.materials.material(SHADER);
    return [slot.kind === "project" ? slot.name : slot.kind, keywords, follow, unsaved];
  };
  return { project, preview, unity, profiles, change, shown };
}

test("only a shader that follows it takes the selected material", (t) => {
  const { unity, profiles, change, shown } = following(t);
  unity.selected = [material("a", ["_A"], SHADER, true), material("b", ["_B"], "Assets/Other.shader")];
  assert.deepEqual(shown(), ["new", [], null, false]);
  assert.equal(change({ kind: "follow", on: true }), true);
  assert.deepEqual(shown(), ["a", ["_A"], "applied", true]);
  assert.deepEqual(profiles.layers(SHADER).material, ["_A"]);
  change({ kind: "follow", on: false });
  assert.deepEqual(shown(), ["new", [], null, false]);
});

test("without one selected material of the shader the earlier choice is back", (t) => {
  const { unity, change, shown } = following(t);
  change({ kind: "material", material: { kind: "saved", id: "1", name: "mine", keywords: ["_MINE"], selections: [] } });
  change({ kind: "follow", on: true });
  assert.deepEqual(shown(), ["saved", ["_MINE"], "none", false]);
  unity.selected = [material("a", ["_A"]), material("b", ["_B"])];
  assert.deepEqual(shown(), ["saved", ["_MINE"], "many", false]);
  unity.selected = null;
  assert.deepEqual(shown(), ["saved", ["_MINE"], "disconnected", false]);
  unity.selected = [material("b", ["_B"])];
  assert.deepEqual(shown(), ["b", ["_B"], "applied", false]);
  // A reset of the values keeps what the shader is shown with.
  change({ kind: "resetShader" });
  assert.deepEqual(shown(), ["b", ["_B"], "applied", false]);
  change({ kind: "material", material: { kind: "new" } });
  assert.deepEqual(shown(), ["new", [], null, false]);
});

test("following is kept with the preview's state", (t) => {
  const { project, preview, change } = following(t);
  change({ kind: "follow", on: true });
  preview.apply({ kind: "resetAll" });
  const next = new PreviewStore(process.platform);
  next.restore(JSON.parse(JSON.stringify(preview.state())));
  assert.deepEqual(next.project(project.root).shaders, { [SHADER]: { follow: true } });
});

test("a selection that changes nothing for a following shader tells of none", (t) => {
  const { unity, profiles, change } = following(t);
  unity.selected = [material("a", ["_A"])];
  assert.deepEqual(profiles.materials.selectionChanged(), []);
  change({ kind: "follow", on: true });
  assert.deepEqual(profiles.materials.selectionChanged(), [SHADER]);
  unity.selected = [material("a", ["_A"]), material("b", ["_B"], "Assets/Other.shader")];
  assert.deepEqual(profiles.materials.selectionChanged(), []);
  unity.selected = [material("a", ["_A", "_MORE"])];
  assert.deepEqual(profiles.materials.selectionChanged(), [SHADER]);
  unity.selected = null;
  assert.deepEqual(profiles.materials.selectionChanged(), [SHADER]);
});
