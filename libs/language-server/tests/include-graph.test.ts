import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { includeGraph, includeTrace } from "../src/features/include-graph";
import { IndexWorker } from "../src/indexing/index-worker-client";
import { ProjectAnalyses } from "../src/project/project-analyses";
import type { IncludeGraph, IncludeTrace } from "../src/protocol";
import { testProject } from "./fixture-tree";

const pass = (name: string, ...lines: string[]) => ["Pass", "{", `Name "${name}"`, "HLSLPROGRAM", ...lines, "ENDHLSL", "}"];
const FILES = {
  "Project/Assets/Main.shader": ['Shader "Test/Main"', "{", "SubShader", "{",
    ...pass("Forward", '#include "Lib.hlsl"', '#include "Gone.hlsl"', "#ifdef _FAST", '#include "Fast.hlsl"', "#endif"), ...pass("Shadow", '#include "Shadow.hlsl"'), "}", "}"].join("\n"),
  "Project/Assets/Lib.hlsl": "float lib;", "Project/Assets/Fast.hlsl": "float fast;", "Project/Assets/Shadow.hlsl": '#include "Lib.hlsl"',
};
const worker = fileURLToPath(new URL("../src/indexing/index-worker.ts", import.meta.url));
const names = ({ files, includes }: Pick<IncludeGraph | IncludeTrace, "files" | "includes">) => includes.map(({ from, line, path: written, to }) =>
  [files[from].id.slice(7), line, to === null ? `? ${written}` : files[to].id.slice(7)].join(" ")).sort();

test("the graph of a project has every include that is written, and says which find no file", async (t) => {
  const project = testProject(t, FILES);
  const analyses = new ProjectAnalyses([project], process.platform, undefined, { runner: new IndexWorker(worker) });
  t.after(() => analyses.dispose());
  assert.ok(await analyses.projectIndex(project.root));
  const graph = (await includeGraph(analyses, project.root, new AbortController().signal))!;
  assert.deepEqual(names(graph), ["Main.shader 11 Fast.hlsl", "Main.shader 19 Shadow.hlsl", "Main.shader 8 Lib.hlsl", "Main.shader 9 ? Gone.hlsl", "Shadow.hlsl 0 Lib.hlsl"]);
  const main = graph.files.find(({ id }) => id === "Assets/Main.shader")!;
  assert.deepEqual(main, { id: main.id, uri: pathToFileURL(path.join(project.root, "Assets", "Main.shader")).href, readOnly: false });
  assert.equal(await includeGraph(analyses, path.join(project.root, "Other"), new AbortController().signal), null);
});

test("a pass is traced from a place in its files, or by itself without changing what the editor shows", async (t) => {
  const project = testProject(t, FILES);
  const analyses = new ProjectAnalyses([project], process.platform);
  const uri = pathToFileURL(path.join(project.root, "Assets", "Main.shader")).href;
  const program = async (name: string) => {
    const context = await analyses.programContext(project.root, { shader: "Assets/Main.shader", pass: { shader: "Assets/Main.shader", subShader: 0, pass: 7, name, label: "" } });
    return context && includeTrace(context, null, () => true);
  };
  // The shader is not open, and the pass moved since it was picked.
  const shadow = (await program("Shadow"))!;
  assert.deepEqual([shadow.program.pass?.name, names(shadow)], ["Shadow", ["Main.shader 19 Shadow.hlsl", "Shadow.hlsl 0 Lib.hlsl"]]);
  assert.equal(await program("Removed"), null);

  analyses.setDocument(uri, FILES["Project/Assets/Main.shader"], 1);
  const forward = (await includeTrace((await analyses.documentContext(uri))!, 9, () => true))!;
  assert.equal(forward.program.pass?.name, "Forward");
  assert.deepEqual(names(forward), ["Main.shader 11 Fast.hlsl", "Main.shader 8 Lib.hlsl", "Main.shader 9 ? Gone.hlsl"]);
  assert.deepEqual(forward.includes.flatMap(({ state, condition }) => condition === undefined ? [] : [[state, condition]]), [["skipped", "#ifdef _FAST"]]);
  assert.deepEqual(forward.files.filter(({ read }) => !read).map(({ id }) => id), ["Assets/Fast.hlsl"]);
  assert.deepEqual(names((await program("Shadow"))!), names(shadow));
  assert.equal((await analyses.documentContext(uri))!.revision, forward.revision);
});
