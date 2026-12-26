import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { MarkupContent } from "vscode-languageserver/node";
import { candidateHover, candidateLocations } from "../src/features/name-candidates";
import { IndexWorker } from "../src/indexing/index-worker-client";
import { ProjectAnalyses } from "../src/project/project-analyses";
import { testProject } from "./fixture-tree";

test("a name that the file's own includes do not explain leads to the project's declarations of it, and says so", async (t) => {
  // As a header that only the code of a Shader Graph includes: no shader hosts it.
  const alone = ["float Pass(float4 color, float fade) {", "#if defined(_A) && defined(_B)", "    color.rgb = Fog(color.rgb, fade);", "#endif", "    Fog(color.fade);", "    return Known(fade);", "}", "float Known(float x) { return x; }"].join("\n");
  const project = testProject(t, {
    "Project/Assets/Main.shader": 'Shader "Test/Main" { SubShader { Pass {\nHLSLPROGRAM\n#include "Fog.hlsl"\nENDHLSL\n} } }',
    "Project/Assets/Fog.hlsl": "// Blends with the fog.\nfloat3 Fog(float3 color, float alpha) { return color * alpha; }\nstruct FogData { float density; };\nfloat fade;",
    "Project/Assets/Alone.hlsl": alone,
  });
  const analyses = new ProjectAnalyses([project], process.platform, undefined, { runner: new IndexWorker(fileURLToPath(new URL("../src/indexing/index-worker.ts", import.meta.url))) });
  t.after(() => analyses.dispose());
  const uri = pathToFileURL(path.join(project.root, "Assets/Alone.hlsl")).href;
  analyses.setDocument(uri, alone, 1);
  const ask = async (line: number, name: string) => {
    const position = { line, character: alone.split("\n")[line].indexOf(name) + 1 };
    const context = (await analyses.documentContext(uri))!;
    const { signal } = new AbortController();
    const hover = await candidateHover(analyses, context, position, { candidatesNote: "Same name", symbolLink: "Details" }, signal, () => true);
    const places = await candidateLocations(analyses, context, position, signal, () => true);
    return { hover: (hover?.contents as MarkupContent | undefined)?.value ?? null, places: places.map(({ uri: file, range }) => [file.split("/").at(-1), range.start.line]) };
  };
  assert.deepEqual(await ask(2, "Fog"), { hover: null, places: [] });
  assert.ok(await analyses.projectIndex(project.root));
  for (const line of [2, 4]) {
    const { hover, places } = await ask(line, "Fog");
    assert.deepEqual(places, [["Fog.hlsl", 1]]);
    assert.match(hover!, /^Same name\n\n```hlsl\nfloat3 Fog\(float3 color, float alpha\)\n```\n\nBlends with the fog\\\.\n\nfunction · \[Fog\.hlsl:2\]/);
    assert.match(hover!, /\[Details\]\(command:unityShader\.showSymbol/);
  }
  // A variable of the file, a member and a name the file has are not the project's names.
  for (const [line, name] of [[2, "fade"], [4, "fade"], [5, "Known"]] as const) assert.deepEqual(await ask(line, name), { hover: null, places: [] });
});
