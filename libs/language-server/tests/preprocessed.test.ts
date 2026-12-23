import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { preprocessedOutput } from "../src/features/preprocessed";
import { ProjectAnalyses } from "../src/project/project-analyses";
import { MAIN_SHADER, testProject } from "./fixture-tree";

const LIB = ["// Scales by the pass's SCALE.", "float Scaled(float x) { return x * SCALE; }", "#ifdef NEVER", "float never;", "#endif", "float last;"].join("\n");

test("a header's line is found in the preprocessed pass that hosts it, whose lines name their files", async (t) => {
  const project = testProject(t, { "Project/Assets/Main.shader": MAIN_SHADER, "Project/Assets/Lib.hlsl": LIB });
  const analyses = new ProjectAnalyses([project], process.platform);
  const uriOf = (fileId: string) => pathToFileURL(path.join(project.root, ...fileId.split("/"))).href;
  analyses.setDocument(uriOf("Assets/Main.shader"), MAIN_SHADER, 1);
  analyses.setDocument(uriOf("Assets/Lib.hlsl"), LIB, 1);
  const context = (await analyses.documentContext(uriOf("Assets/Lib.hlsl")))!;
  const output = async (line: number) => (await preprocessedOutput(context, line, () => true))!;

  const found = await output(1);
  const lines = found.text.split("\n");
  assert.equal(found.shader, "Assets/Main.shader");
  assert.ok(found.pass && lines[0].includes(found.pass), lines[0]);
  assert.equal(found.sources.length, lines.length);
  assert.equal(found.exact, true);
  assert.match(lines[found.line!], /^float Scaled\(float x\) \{ return x \* [^S]+; \}$/);
  const [file, line, character] = found.sources[found.line!]!;
  assert.deepEqual([found.files[file], line, character], [uriOf("Assets/Lib.hlsl"), 1, 0]);
  // A line that is off is not in the text: the next one of the file is.
  const off = await output(3);
  assert.deepEqual([off.exact, lines[off.line!]], [false, "float last;"]);
  assert.equal(off.text, found.text);
});
