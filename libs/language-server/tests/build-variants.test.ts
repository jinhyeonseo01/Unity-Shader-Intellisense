// The variants a build kept, as Unity's render pipelines write them.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { changedSince, readBuildVariants, stagesOf } from "../src/project/build-variants";
import { testProject, writeFile } from "./fixture-tree";

const variant = (variantName: string, inputVariants: number, outputVariants: number) => ({ inputVariants, outputVariants, variantName, stripTimeMs: 0.1 });
const content = (variants: unknown[]) => JSON.stringify({ totalVariantsIn: 1, totalVariantsOut: 1, shaders: [
  { inputVariants: 1, outputVariants: 1, name: "Test/Two", pipelines: [{ inputVariants: 1, outputVariants: 1, pipeline: "UniversalPipeline", variants }] },
] });

test("a pass has the numbers of its stages, for every graphics API together", (t) => {
  const { root } = testProject(t, {});
  assert.equal(readBuildVariants(root), null);
  const file = path.join(root, "Temp", "shader-stripping.json");
  writeFile(file, content([
    variant("Forward (Lit) (Normal) (SubShader: 0) (ShaderType: Vertex)", 12, 3),
    variant("Forward (Lit) (Normal) (SubShader: 0) (ShaderType: Vertex)", 12, 4),
    variant("Forward (Lit) (Normal) (SubShader: 0) (ShaderType: Fragment)", 24, 0),
    variant("Pass 1 (ScriptableRenderPipeline) (SubShader: 1) (ShaderType: Vertex)", 1, 1),
  ]));
  const build = readBuildVariants(root)!;
  assert.equal(build.builtAt, fs.statSync(file).mtimeMs);
  // Unity compares the names of passes without regard to case.
  assert.deepEqual(stagesOf(build, { shader: "Test/Two", subShader: 0, pass: "FORWARD (Lit)" }), [{ stage: "vertex", before: 24, after: 7 }, { stage: "fragment", before: 24, after: 0 }]);
  assert.deepEqual(stagesOf(build, { shader: "Test/Two", subShader: 1, pass: "Pass 1" }), [{ stage: "vertex", before: 1, after: 1 }]);
  assert.deepEqual(stagesOf(build, { shader: "Test/Other", subShader: 0, pass: "Forward (Lit)" }), []);

  const source = path.join(root, "Assets", "Two.shader");
  writeFile(source, "");
  fs.utimesSync(source, 1000, build.builtAt / 1000 - 5);
  assert.equal(changedSince(build.builtAt, [source, path.join(root, "gone")]), false);
  fs.utimesSync(source, 1000, build.builtAt / 1000 + 5);
  assert.equal(changedSince(build.builtAt, [source]), true);
});

test("a file in another form has no numbers", (t) => {
  const { root } = testProject(t, {});
  const file = path.join(root, "Temp", "shader-stripping.json");
  for (const [at, text] of ["{", "null", "{}", '{"shaders":[null]}', content([variant("Forward", 1, 1)]), content([null])].entries()) {
    writeFile(file, text);
    // Two writes can come within what a file time tells apart.
    fs.utimesSync(file, 1000, 1000 + at);
    assert.deepEqual([text, readBuildVariants(root)?.passes], [text, null]);
  }
});
