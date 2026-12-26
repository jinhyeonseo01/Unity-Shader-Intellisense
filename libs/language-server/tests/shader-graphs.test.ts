import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { formatMessage } from "@clerin/shader-engine/text/message";
import type { IndexQueryResult } from "../src/indexing/index-search";
import { IndexWorker } from "../src/indexing/index-worker-client";
import { graphUri, shaderOfGraph } from "../src/project/graph-shaders";
import { ProjectAnalyses } from "../src/project/project-analyses";
import { readShaderGraph } from "../src/project/shader-graph";
import type { UnityAnswer, UnityOperation } from "../src/project/unity-bridge";
import { testProject } from "./fixture-tree";

const guid = (digit: string) => digit.repeat(32);
type Slot = [name: string, type: string, output?: boolean, bare?: boolean];
type Node = { calls: string; slots: Slot[]; from?: string; precision?: number } | { subgraph: string };

/** A graph as Unity saves it: JSON objects with an empty line between them. */
function graph(nodes: Node[], more: { properties?: Record<string, unknown>[]; keywords?: Record<string, unknown>[] } = {}): string {
  const objects: Record<string, unknown>[] = [];
  const add = (type: string, fields: Record<string, unknown>) => {
    const id = String(objects.length + 1);
    objects.push({ m_SGVersion: 0, m_Type: `UnityEditor.ShaderGraph.${type}`, m_ObjectId: id, ...fields });
    return { m_Id: id };
  };
  const m_Nodes = nodes.map((node) => "subgraph" in node
    ? add("SubGraphNode", { m_SerializedSubGraph: `{\n    "subGraph": {\n        "fileID": 1,\n        "guid": "${node.subgraph}",\n        "type": 3\n    }\n}` })
    : add("CustomFunctionNode", {
      m_FunctionName: node.calls, m_SourceType: node.from ? 0 : 1, m_FunctionSource: node.from ?? "", m_Precision: node.precision ?? 0, m_FunctionBody: "Out = {\n\n};",
      m_Slots: node.slots.map(([name, type, output, bare]) => add(`${type}MaterialSlot`, { m_ShaderOutputName: name, m_SlotType: output ? 1 : 0, m_BareResource: bare === true })),
    }));
  const m_Properties = (more.properties ?? []).map(({ type, ...fields }) => add(`Internal.${String(type)}ShaderProperty`, fields));
  const m_Keywords = (more.keywords ?? []).map((fields) => add("ShaderKeyword", fields));
  const first = { m_SGVersion: 3, m_Type: "UnityEditor.ShaderGraph.GraphData", m_ObjectId: "0", m_Path: "Shader Graphs", m_GraphPrecision: 1, m_Nodes, m_Properties, m_Keywords };
  return [first, ...objects].map((object) => JSON.stringify(object, null, 4)).join("\n\n");
}

const HEADER = [
  "struct UnityTexture2D { int a; };",
  "void Ripple_float(float3 p, UnityTexture2D tex, out float3 result) { result = p; }",
  "void Ripple_half(half3 p, UnityTexture2D tex, out half3 result) { result = p; }",
  "void Tint_float(float3 color, float amount, out float3 result) { result = color * amount; }",
  "void Only_half(half a, out half b) { b = a; }",
  "void Wide_float(float4 a, float2 b, out float3 c) { c = a.xyz; }",
  "#if defined(NEVER)",
  "void Hidden_float(out float a) { a = 1; }",
  "#endif",
].join("\n");
const RIPPLE: Node = { calls: "Ripple", from: guid("a"), slots: [["P", "Vector3"], ["Tex", "Texture2DInput"], ["Out", "Vector3", true]] };

/** A project with the header, whose GUID is a's, and its index. */
async function indexed(t: TestContext, graphs: Record<string, string>, ask?: (operation: UnityOperation) => Promise<UnityAnswer>) {
  const project = testProject(t, {
    "Project/Assets/Functions.hlsl": HEADER, "Project/Assets/Functions.hlsl.meta": `guid: ${guid("a")}`,
    ...Object.fromEntries(Object.entries(graphs).map(([file, text]) => [`Project/Assets/${file}`, text])),
  });
  const runner = new IndexWorker(fileURLToPath(new URL("../src/indexing/index-worker.ts", import.meta.url)));
  const changed: string[] = [];
  let hash = 0;
  const unity = { ask: async (_root: string, operation: UnityOperation) => ask!(operation), state: () => "connected" as const,
    environment: () => null, selectedMaterials: () => null, shaderNames: () => null,
    importedGraphs: () => new Map([["Assets/Ripple.shadergraph", String(hash)]]) };
  const analyses = new ProjectAnalyses([project], process.platform, undefined, { runner }, undefined, ask && unity, (_root, file) => changed.push(file));
  t.after(() => analyses.dispose());
  const build = async () => assert.ok(await analyses.projectIndex(project.root));
  await build();
  const search = async <Kind extends IndexQueryResult["kind"]>(kind: "graphFunctions" | "hosts") => {
    const scope = analyses.indexScope(project.root)!;
    return await analyses.searchIndex(scope, { kind, fileId: "Assets/Functions.hlsl" }, scope.signal!) as Extract<IndexQueryResult, { kind: Kind }>;
  };
  return {
    project, analyses, changed, build, search,
    /** Unity made another shader of the graph. */
    importAgain: () => {
      hash++;
      analyses.unityImported(project.root);
    },
    uri: (file: string) => pathToFileURL(path.join(project.root, "Assets", file)).href,
    document: (file: string) => graphUri(path.join(project.root, "Assets", shaderOfGraph(file))),
    problems: async () => (await search<"graphFunctions">("graphFunctions")).problems.map(({ at, code, message }) => `${at.line}:${at.col} ${code} ${formatMessage(message)}`),
  };
}

test("a graph's file tells of its properties, keywords, subgraphs and functions in HLSL files", () => {
  const read = readShaderGraph(graph([RIPPLE, { subgraph: guid("b") }, { calls: "Inline", slots: [["Out", "Vector1", true]] }], {
    properties: [
      { type: "Vector1", m_Name: "Strength", m_DefaultReferenceName: "_Strength", m_OverrideReferenceName: "", m_FloatType: 1, m_RangeValues: { x: 0, y: 2 }, m_Value: 0.5 },
      { type: "Color", m_Name: "Tint", m_DefaultReferenceName: "_Default", m_OverrideReferenceName: "_Tint", m_Value: { r: 1, g: 0, b: 0, a: 1 } },
      { type: "Vector1", m_Name: "Hidden", m_DefaultReferenceName: "_Hidden", m_GeneratePropertyBlock: false },
    ],
    keywords: [
      { m_DefaultReferenceName: "_FAST", m_KeywordType: 0, m_Entries: [] },
      { m_DefaultReferenceName: "_MODE", m_KeywordType: 1, m_Entries: [{ referenceName: "A" }, { referenceName: "B" }] },
    ],
  }).replace(/\n/g, "\r\n"));
  assert.deepEqual(read, {
    folder: "Shader Graphs", subgraphs: [guid("b")], keywords: ["_FAST", "_MODE_A", "_MODE_B"],
    properties: [{ name: "_Strength", label: "Strength", type: "Range(0, 2)", value: "0.5" }, { name: "_Tint", label: "Tint", type: "Color", value: "(1, 0, 0, 1)" }],
    functions: [{ name: "Ripple", precision: null, source: guid("a"), inputs: [{ name: "P", type: "float3" }, { name: "Tex", type: "UnityTexture2D" }], outputs: [{ name: "Out", type: "float3" }] }],
  });
  assert.equal(readShaderGraph("{ \"m_SerializableNodes\": [] }"), null);
  assert.equal(readShaderGraph(""), null);
});

test("a Custom Function node is told of when the HLSL file has no function for it", async (t) => {
  const calls = (name: string, slots: Slot[], precision?: number): Node => ({ calls: name, from: guid("a"), slots, precision });
  const { problems } = await indexed(t, {
    "Right.shadergraph": graph([
      RIPPLE,
      // HLSL drops components and repeats a scalar.
      calls("Wide", [["A", "Vector1"], ["B", "Vector3"], ["Out", "Vector2", true]]),
      calls("Tint", [["Color", "Vector3"], ["Amount", "Boolean"], ["Out", "ColorRGB", true]], 1),
      calls("Hidden", [["Out", "Vector1", true]]),
    ]),
    "Wrong.shadergraph": graph([
      calls("Riple", [["Out", "Vector1", true]]),
      calls("Tint", [["Color", "Vector3"], ["Out", "Vector3", true]]),
      calls("Only", [["A", "Vector1"], ["Out", "Vector1", true]], 1),
      calls("Wide", [["A", "Vector3"], ["B", "Vector2"], ["Out", "Vector3", true]]),
      calls("Ripple", [["P", "Vector3"], ["Tex", "Texture2DInput", false, true], ["Out", "Vector3", true]], 1),
      calls("Ripple", [["P", "Vector3"], ["Tex", "Texture2DInput"], ["More", "Vector3"]], 2),
    ]),
    // Unity imports nothing here.
    "Samples~/Other.shadergraph": graph([calls("Missing", [])]),
  });
  assert.deepEqual((await problems()).sort(), [
    "1:1 GRAPH_FUNCTION_MISSING Wrong.shadergraph calls 'Riple_float' / 'Riple_half', which this file does not declare.",
    "2:6 GRAPH_FUNCTION_ARGUMENTS Wrong.shadergraph connects 'Tex' (Texture2D) to the parameter 'tex' (UnityTexture2D) of 'Ripple_float', and HLSL does not convert one to the other.",
    "3:6 GRAPH_FUNCTION_ARGUMENTS Wrong.shadergraph gives its input 'More' to the parameter 'result' of 'Ripple_half', which is 'out'.",
    "4:6 GRAPH_FUNCTION_ARGUMENTS Wrong.shadergraph calls 'Tint_float' with 2 arguments, but it takes 3.",
    "5:6 GRAPH_FUNCTION_MISSING Wrong.shadergraph calls 'Only_float', which this file does not declare.",
    "6:6 GRAPH_FUNCTION_ARGUMENTS Wrong.shadergraph connects 'A' (float3) to the parameter 'a' (float4) of 'Wide_float', and HLSL does not convert one to the other.",
  ]);
});

test("the graphs that use a header are found through subgraphs, and again when one is saved", async (t) => {
  const { project, analyses, uri, build, search } = await indexed(t, {
    "Direct.shadergraph": graph([RIPPLE]),
    "Through.shadergraph": graph([{ subgraph: guid("c") }]),
    "Unrelated.shadergraph": graph([]),
    "Outer.shadersubgraph": graph([{ subgraph: guid("b") }]), "Outer.shadersubgraph.meta": `guid: ${guid("c")}`,
    "Inner.shadersubgraph": graph([RIPPLE]), "Inner.shadersubgraph.meta": `guid: ${guid("b")}`,
  });
  const graphs = async () => (await search<"hosts">("hosts")).graphs;
  assert.deepEqual(await graphs(), ["Assets/Direct.shadergraph", "Assets/Through.shadergraph"]);
  fs.writeFileSync(path.join(project.root, "Assets", "Inner.shadersubgraph"), graph([]));
  analyses.fileChanged(uri("Inner.shadersubgraph"));
  await build();
  assert.deepEqual(await graphs(), ["Assets/Direct.shadergraph"]);
});

/** What Unity answers for a graph that calls Ripple. */
const answer = (body = "Ripple_float(p, UnityBuildTexture2DStructNoScale(_Tex), o);"): UnityAnswer => ({ error: null, content: {
  error: "", name: "Shader Graphs/Ripple",
  properties: [{ name: "_Tint", label: "Tint", type: "Color", value: "(1, 1, 1, 1)", attributes: ["MainColor"] }],
  subShaders: [{ tags: [{ name: "RenderPipeline", value: "UniversalPipeline" }], passes: [{
    name: "Universal Forward", tags: [{ name: "LightMode", value: "UniversalForward" }],
    source: ["#define FROM_UNITY 1", "/* UNITY: Original start of shader */", "#pragma vertex vert", "#pragma fragment frag", "#define FROM_GRAPH 1",
      '#include "Assets/Functions.hlsl"', "UnityTexture2D _Tex;",
      "float4 vert(float4 p : POSITION) : SV_Position { return p; }",
      `float4 frag() : SV_Target { float3 p = 0; float3 o; ${body} return float4(o, 1); }`].join("\r\n"),
  }] }],
} });

test("the code Unity makes of a graph is a shader of the project, which hosts the file of its function", async (t) => {
  const asked: UnityOperation[] = [];
  let given = answer("Ripple_float(p, _Tex, o);");
  const { analyses, changed, importAgain, uri, document } = await indexed(t, { "Ripple.shadergraph": graph([RIPPLE]) }, async (operation) => {
    asked.push(operation);
    return given;
  });
  const settled = async (count: number) => {
    for (let tries = 0; changed.length < count && tries < 200; tries++) await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(changed.length, count);
  };
  // The header is analyzed alone until Unity has answered; nothing waits for it.
  analyses.setDocument(uri("Functions.hlsl"), HEADER, 1);
  assert.equal((await analyses.documentContext(uri("Functions.hlsl")))!.profile.host, null);
  await settled(1);
  const shader = "Assets/Ripple.shadergraph.shader";
  const context = (await analyses.documentContext(uri("Functions.hlsl")))!;
  assert.deepEqual(context.profile.host, { shader, pass: { subShader: 0, pass: 0 } });
  assert.deepEqual((await analyses.hostChoices(uri("Functions.hlsl")))!.choices.map(({ name }) => name), ["Universal Forward"]);
  assert.deepEqual(asked, [{ operation: "source", asset: "Assets/Ripple.shadergraph" }]);

  const at = document("Ripple.shadergraph");
  const text = (await analyses.graphDocument(at))!;
  assert.match(text, /^\/\/ Unity made this code of Assets\/Ripple\.shadergraph\./);
  assert.match(text, /\n {4}Properties\n {4}\{\n {8}\[MainColor\] _Tint\("Tint", Color\) = \(1, 1, 1, 1\)\n/);
  assert.doesNotMatch(text, /FROM_UNITY/);
  assert.equal(asked.length, 1);
  analyses.setDocument(at, text, 1);
  const view = (await analyses.documentView(at))!;
  assert.deepEqual(view.view!.diagnostics!.filter(({ severity }) => severity === "error"), []);
  assert.ok(view.context.files.readOnly(shader));

  // It is asked for again once Unity has read the graph, not when the file changes.
  given = answer("Ripple_float(p + 1, _Tex, o);");
  analyses.fileChanged(uri("Ripple.shadergraph"));
  analyses.unityImported(analyses.indexScopes()[0].root);
  assert.equal(asked.length, 1);
  importAgain();
  await settled(2);
  assert.match((await analyses.graphDocument(at))!, /p \+ 1/);

  // An editor that quit gives nothing; what it gave stays.
  given = { content: null, error: "closed" };
  importAgain();
  while (asked.length < 3) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.match((await analyses.graphDocument(at))!, /p \+ 1/);
  assert.equal(changed.length, 2);
});

test("a header that only the code of a graph includes is analyzed in it once the graph was opened, also when its document is closed", async (t) => {
  const { analyses, uri, document } = await indexed(t, { "Ripple.shadergraph": graph([]) }, async () => answer("Ripple_float(p, _Tex, o);"));
  const shown = async () => [(await analyses.documentContext(uri("Functions.hlsl")))!.profile.host?.shader, (await analyses.hostChoices(uri("Functions.hlsl")))!.choices.map(({ name }) => name)];
  analyses.setDocument(uri("Functions.hlsl"), HEADER, 1);
  assert.deepEqual(await shown(), [undefined, []]);
  const found = ["Assets/Ripple.shadergraph.shader", ["Universal Forward"]];
  const at = document("Ripple.shadergraph");
  analyses.setDocument(at, (await analyses.graphDocument(at))!, 1);
  assert.deepEqual(await shown(), found);
  analyses.closeDocument(at);
  assert.deepEqual(await shown(), found);
});

test("without Unity a graph's document has what its file says, and why there is no code", async (t) => {
  const { project, analyses, changed, uri, document } = await indexed(t, { "Own.shadergraph": graph([RIPPLE], {
    properties: [{ type: "Boolean", m_Name: "On", m_DefaultReferenceName: "_On", m_Value: true }], keywords: [{ m_DefaultReferenceName: "_FAST" }],
  }) });
  const at = document("Own.shadergraph");
  const text = (await analyses.graphDocument(at))!;
  assert.match(text, /^\/\/ Unity makes the code of this graph\..*\n\/\/ Keywords: _FAST\n\/\/ Functions in HLSL files: Ripple\nShader "Shader Graphs\/Own"\n\{\n {4}Properties\n {4}\{\n {8}_On\("On", Float\) = 1\n/);
  analyses.setDocument(at, text, 1);
  assert.deepEqual((await analyses.documentView(at))!.view!.diagnostics, []);
  fs.writeFileSync(path.join(project.root, "Assets", "Own.shadergraph"), graph([]));
  analyses.fileChanged(uri("Own.shadergraph"));
  assert.deepEqual(changed, ["Assets/Own.shadergraph"]);
  assert.doesNotMatch((await analyses.graphDocument(at))!, /Ripple/);
  assert.equal(await analyses.graphDocument(uri("Own.shadergraph")), null);
});

test("a graph's document has the URI VS Code gives it", () => {
  assert.equal(graphUri("C:\\Users\\a b (1)\\한+#[x]!&'.shadergraph.shader"), "unity-shader-graph:/c%3A/Users/a%20b%20%281%29/%ED%95%9C%2B%23%5Bx%5D%21%26%27.shadergraph.shader");
  assert.equal(graphUri("/home/me/Water.shadergraph.shader"), "unity-shader-graph:/home/me/Water.shadergraph.shader");
});
