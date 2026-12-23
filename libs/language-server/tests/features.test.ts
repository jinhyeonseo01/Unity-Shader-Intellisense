import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { MarkupKind, type MarkupContent } from "vscode-languageserver/node";
import { debugDump } from "../src/features/debug-dump";
import { hover } from "../src/features/hover";
import { definition } from "../src/features/navigation";
import { shaderContext } from "../src/features/shader-context";
import { ProjectAnalyses } from "../src/project/project-analyses";
import { MAIN_SHADER, testProject } from "./fixture-tree";

const LIB = ["// Scales by the pass's SCALE.", "float Scaled(float x) { return x * SCALE; }"].join("\n");

test("an open header is analyzed in a pass of a shader open beside it, and answers in file URIs", async (t) => {
  const project = testProject(t, { "Project/Assets/Main.shader": MAIN_SHADER, "Project/Assets/Lib.hlsl": LIB });
  const analyses = new ProjectAnalyses([project], process.platform);
  const uriOf = (fileId: string) => pathToFileURL(path.join(project.root, ...fileId.split("/"))).href;
  const contextOf = async (fileId: string) => (await analyses.documentContext(uriOf(fileId)))!;
  const scale = { line: 1, character: LIB.split("\n")[1].indexOf("SCALE") };

  analyses.setDocument(uriOf("Assets/Lib.hlsl"), LIB, 1);
  assert.equal((await contextOf("Assets/Lib.hlsl")).profile.host, null);
  assert.deepEqual(await definition(await contextOf("Assets/Lib.hlsl"), scale), []);

  analyses.setDocument(uriOf("Assets/Main.shader"), MAIN_SHADER, 1);
  const header = await contextOf("Assets/Lib.hlsl");
  assert.deepEqual(header.profile.host, { shader: "Assets/Main.shader", pass: { subShader: 0, pass: 0 } });
  assert.deepEqual(await definition(header, scale), [
    { uri: uriOf("Assets/Main.shader"), range: { start: { line: 7, character: 20 }, end: { line: 7, character: 25 } } },
  ]);

  const shown = await hover(await contextOf("Assets/Main.shader"), { line: 9, character: MAIN_SHADER.split("\n")[9].indexOf("Scaled") });
  const markdown = shown?.contents as MarkupContent;
  assert.equal(markdown.kind, MarkupKind.Markdown);
  assert.equal(markdown.value, [
    "```hlsl\nfloat Scaled(float x)\n```",
    "Scales by the pass's SCALE\\.",
    `function · [Lib.hlsl:2](<${uriOf("Assets/Lib.hlsl")}#L2>)`,
  ].join("\n\n"));

  const dump = await debugDump(analyses, [project], uriOf("Assets/Lib.hlsl"));
  assert.match(dump, /^File id: Assets\/Lib\.hlsl$/m);
  assert.match(dump, /^Host: Assets\/Main\.shader, SubShader 0 pass 0$/m);
  assert.match(dump, /^  Unity package: absent$/m);
  assert.ok(dump.includes(`  Assets/Main.shader: ${path.join(project.root, "Assets", "Main.shader")}`));

  // With the shader closed, the header has no host left.
  analyses.closeDocument(uriOf("Assets/Main.shader"));
  assert.equal((await contextOf("Assets/Lib.hlsl")).profile.host, null);
  const outside = await debugDump(analyses, [project], pathToFileURL(path.join(project.root, "..", "Elsewhere.hlsl")).href);
  assert.match(outside, /^No Unity project holds this document\.$/m);
});

test("a document's context names its shader and pass, the platform and the settings its keywords come from", async (t) => {
  const SHADER = [
    'Shader "Test/Two"', "{", "    SubShader", "    {",
    "        Pass", "        {", '            Name "ShadowCaster"', "            HLSLPROGRAM", '            #include "Lib.hlsl"', "            ENDHLSL", "        }",
    "        Pass", "        {", '            Name "ForwardLit"', "            HLSLPROGRAM", '            #include "Lib.hlsl"', "            ENDHLSL", "        }",
    "    }", "}",
  ].join("\n");
  const base = testProject(t, { "Project/Assets/Two.shader": SHADER, "Project/Assets/Lib.hlsl": LIB });
  const project = {
    ...base,
    packages: [{ name: "com.unity.render-pipelines.universal", version: "17.7.0", source: "builtin", path: null, readOnly: true }],
    rendering: {
      ...base.rendering, qualityLevels: ["Mobile", "PC"], quality: 1, source: "preset" as const,
      notice: { reason: "binary" as const, file: "ProjectSettings/QualitySettings.asset" },
    },
  };
  const analyses = new ProjectAnalyses([project], process.platform);
  const uriOf = (fileId: string) => pathToFileURL(path.join(project.root, ...fileId.split("/"))).href;
  const contextOf = async (fileId: string, line: number) => shaderContext((await analyses.documentContext(uriOf(fileId)))!, line);

  analyses.setDocument(uriOf("Assets/Lib.hlsl"), LIB, 1);
  const alone = await contextOf("Assets/Lib.hlsl", 0);
  assert.deepEqual(alone, {
    file: "Assets/Lib.hlsl", revision: 0, host: null, material: null, keywords: [], selections: [], conditions: [], environment: [], changes: 0,
    project: { root: project.root, editorVersion: "6000.7.0f1", editorFound: false, urpVersion: "17.7.0", standalone: false, unmeasured: [] },
    shader: null,
    pass: null,
    passLines: null,
    platform: { id: "d3d12", source: "editor-default" },
    rendering: { source: "preset", quality: "PC", pipelineAsset: null, notice: { reason: "binary", file: "ProjectSettings/QualitySettings.asset" }, connected: false },
  });

  analyses.setDocument(uriOf("Assets/Two.shader"), SHADER, 1);
  const where = async (fileId: string, line: number) => {
    const { shader, pass } = await contextOf(fileId, line);
    return [shader, pass];
  };
  // A header takes the pass its host shader is picked for; a .shader the pass at the cursor, the Forward pass outside programs.
  assert.deepEqual(await where("Assets/Lib.hlsl", 0), ["Assets/Two.shader", "ForwardLit"]);
  assert.deepEqual(await where("Assets/Two.shader", 8), ["Assets/Two.shader", "ShadowCaster"]);
  assert.deepEqual(await where("Assets/Two.shader", 15), ["Assets/Two.shader", "ForwardLit"]);
  assert.deepEqual(await where("Assets/Two.shader", 0), ["Assets/Two.shader", "ForwardLit"]);
});
