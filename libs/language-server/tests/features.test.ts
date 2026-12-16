import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { MarkupKind, type MarkupContent } from "vscode-languageserver/node";
import type { UnityProject } from "../src/protocol";
import { debugDump } from "../src/features/debug-dump";
import { hover } from "../src/features/hover";
import { definition } from "../src/features/navigation";
import { ProjectAnalyses } from "../src/project/project-analyses";
import { fixtureTree, unityProject } from "./fixture-tree";

const SHADER = [
  'Shader "Test/Main"',
  "{",
  "    SubShader",
  "    {",
  "        Pass",
  "        {",
  "            HLSLPROGRAM",
  "            #define SCALE 2",
  '            #include "Lib.hlsl"',
  "            float4 frag() : SV_Target { return Scaled(1); }",
  "            ENDHLSL",
  "        }",
  "    }",
  "}",
].join("\n");

const LIB = ["// Scales by the pass's SCALE.", "float Scaled(float x) { return x * SCALE; }"].join("\n");

test("an open header is analyzed in a pass of a shader open beside it, and answers in file URIs", async (t) => {
  const root = fixtureTree(t, { ...unityProject("Project"), "Project/Assets/Main.shader": SHADER, "Project/Assets/Lib.hlsl": LIB });
  const project: UnityProject = { root: path.join(root, "Project"), editorVersion: "6000.7.0f1", editorPath: null, packages: [] };
  const analyses = new ProjectAnalyses([project], process.platform);
  const uriOf = (fileId: string) => pathToFileURL(path.join(project.root, ...fileId.split("/"))).href;
  const contextOf = async (fileId: string) => (await analyses.documentContext(uriOf(fileId)))!;
  const scale = { line: 1, character: LIB.split("\n")[1].indexOf("SCALE") };

  analyses.setDocument(uriOf("Assets/Lib.hlsl"), LIB, 1);
  assert.equal((await contextOf("Assets/Lib.hlsl")).profile.host, null);
  assert.deepEqual(await definition(await contextOf("Assets/Lib.hlsl"), scale), []);

  analyses.setDocument(uriOf("Assets/Main.shader"), SHADER, 1);
  const header = await contextOf("Assets/Lib.hlsl");
  assert.deepEqual(header.profile.host, { shader: "Assets/Main.shader", pass: { subShader: 0, pass: 0 } });
  assert.deepEqual(await definition(header, scale), [
    { uri: uriOf("Assets/Main.shader"), range: { start: { line: 7, character: 20 }, end: { line: 7, character: 25 } } },
  ]);

  const shown = await hover(await contextOf("Assets/Main.shader"), { line: 9, character: SHADER.split("\n")[9].indexOf("Scaled") });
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
  assert.ok(dump.includes(`  Assets/Main.shader: ${path.join(project.root, "Assets", "Main.shader")}`));

  // With the shader closed, the header has no host left.
  analyses.closeDocument(uriOf("Assets/Main.shader"));
  assert.equal((await contextOf("Assets/Lib.hlsl")).profile.host, null);
  const outside = await debugDump(analyses, [project], pathToFileURL(path.join(root, "Elsewhere.hlsl")).href);
  assert.match(outside, /^No Unity project holds this document\.$/m);
});
