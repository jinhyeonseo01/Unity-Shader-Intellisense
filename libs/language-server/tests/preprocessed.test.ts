import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { preprocessedOutput } from "../src/features/preprocessed";
import { laidOut, preprocessedComparison, sideBySide } from "../src/features/preprocessed-comparison";
import { ProjectAnalyses } from "../src/project/project-analyses";
import type { UnityAnswer, UnityVariantRequest } from "../src/project/unity-bridge";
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

test("a program is compared with what Unity makes of it, whatever its layout", async (t) => {
  const project = testProject(t, { "Project/Assets/Main.shader": MAIN_SHADER, "Project/Assets/Lib.hlsl": LIB });
  const analyses = new ProjectAnalyses([project], process.platform);
  const uriOf = (fileId: string) => pathToFileURL(path.join(project.root, ...fileId.split("/"))).href;
  analyses.setDocument(uriOf("Assets/Main.shader"), MAIN_SHADER, 1);
  analyses.setDocument(uriOf("Assets/Lib.hlsl"), LIB, 1);
  const context = (await analyses.documentContext(uriOf("Assets/Lib.hlsl")))!;
  const asked: UnityVariantRequest[] = [];
  const compare = (unsaved: string[], answer: UnityAnswer) => preprocessedComparison(context, 1, { unsaved, ask: async (_root, stage) => (asked.push(stage), answer) }, () => true);

  assert.deepEqual(await compare([uriOf("Assets/Lib.hlsl")], { content: {}, error: null }), { refusal: "unsaved" });
  assert.deepEqual(asked, []);
  assert.deepEqual(await compare([uriOf("Assets/Else.hlsl")], { content: null, error: "unread" }), { refusal: "unread" });
  const { asset, subShader, pass, stage } = asked[0];
  assert.deepEqual([asset, subShader, pass, stage], ["Assets/Main.shader", 0, 0, "fragment"]);
  const own = await preprocessedOutput(context, 1, () => true);
  const same = await compare([], { content: { text: own!.text.replace(/[(){};]/g, " $& ") }, error: null });
  assert.ok(same && "own" in same && same.own.includes("float Scaled(float x) {\n    return x * 2;\n}"), JSON.stringify(same));
  assert.equal(same.own, same.unity);
});

test("both layouts of a program are the same, but for the tokens that differ", () => {
  const ours = '#line 3 "A.hlsl"\nstatic const int B = 0;\nstatic const int A = 0;\nfloat4 f(float2 uv) { for (int i = 0; i < 2; i++) { uv[0] += a.x; } if (uv.x) return 1; }\nstruct S { float a; };';
  assert.equal(laidOut(ours), [
    "static const int A = 0;", "static const int B = 0;", "float4 f(float2 uv) {", "    for (int i = 0; i < 2; i ++) {", "        uv[0] += a.x;", "    }",
    "    if (uv.x) return 1;", "}", "struct S {", "    float a;", "};", ""].join("\n"));
  const unity = "cbuffer UnityDynamicKeywords { int B; };\n# pragma warning(disable : 3205)\nstatic const int A = 0;\nfloat x;";
  const { own, unity: theirs } = sideBySide("static const int A = 0;\nstatic const int B = 0;\nfloat x;", unity);
  assert.deepEqual([own, theirs], ["static const int A = 0;\nfloat x;\n", own]);
});
