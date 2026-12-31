// What the user previews: how it reaches the analyses, and what it leaves alone.
import assert from "node:assert/strict";
import { cpSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { TextDocument } from "vscode-languageserver-textdocument";
import { DocumentViews } from "../src/document-views";
import { completion, projectCompletion, signatureHelp } from "../src/features/completion";
import { documentSymbols } from "../src/features/document-symbols";
import { documentDiagnostics, inactiveCode, variantDiagnostic } from "../src/features/file-view";
import { prepareRename } from "../src/features/editing";
import { hover } from "../src/features/hover";
import { definition } from "../src/features/navigation";
import { documentKeywords, skippedBranchAt, skippedBranches } from "../src/features/keywords";
import { projectReferences } from "../src/features/project-search";
import { semanticTokens } from "../src/features/semantic-tokens";
import { shaderContext } from "../src/features/shader-context";
import type { IndexRunner } from "../src/indexing/index-job";
import { IndexWorker } from "../src/indexing/index-worker-client";
import { PreviewStore, type PreviewReach } from "../src/project/preview-store";
import { ProjectAnalyses } from "../src/project/project-analyses";
import { readProjectRendering } from "../src/project/rendering-settings";
import type { DroppedMaterial, FileViewParams, PreviewChange, UnityProject } from "../src/protocol";
import { fixtureTree, testProject, unityProject } from "./fixture-tree";

const shader = "Assets/Main.shader";
const header = "Assets/Lib.hlsl";
const MAIN = [
  'Shader "Test/Main" { SubShader { Pass { Name "ForwardLit"',
  "HLSLPROGRAM",
  "#pragma shader_feature_local _ _DETAIL _DETAIL_HIGH",
  "#pragma shader_feature_local _NORMAL",
  '#include "Lib.hlsl"',
  "#if defined(_NORMAL)",
  '#include "Extra.hlsl"',
  "#endif",
  "ENDHLSL",
  '} Pass { Name "ShadowCaster"',
  "HLSLPROGRAM",
  '#include "Lib.hlsl"',
  "ENDHLSL",
  "} } }",
].join("\n");
const LIB = ["#if defined(_DETAIL)", "float on;", "#else", "float off;", "#endif"].join("\n");
const FILES = { [`Project/${shader}`]: MAIN, [`Project/${header}`]: LIB, "Project/Assets/Extra.hlsl": "float extra;\n" };
const detail = (value: string | null) => ({ options: ["_DETAIL", "_DETAIL_HIGH"], value });
const uriOf = (project: UnityProject, fileId: string) => pathToFileURL(path.join(project.root, ...fileId.split("/"))).href;

/** A server without the protocol: the store, the analyses and the views over it. */
function server(t: TestContext, projects: UnityProject[], runner?: IndexRunner<unknown>) {
  const dropped: DroppedMaterial[] = [];
  const during: { view?: () => void } = {};
  const documents = new Map<string, TextDocument>();
  const sent: FileViewParams[] = [];
  const preview = new PreviewStore(process.platform, (reach, gone) => {
    dropped.push(...gone);
    views.contextChanged([...documents.keys()].filter((uri) => analyses.previewReaches(uri, reach)));
  });
  const analyses = new ProjectAnalyses<unknown>(projects, process.platform, undefined, runner && { runner }, preview);
  t.after(() => analyses.dispose());
  const views = new DocumentViews(async () => analyses, { get: (uri) => documents.get(uri), all: () => [...documents.values()] }, {
    diagnostics: () => undefined, fileView: (view) => sent.push(view), refresh: () => undefined, error: (message) => assert.fail(message),
  }, { fileView: true, delayMs: 0, unresolved: async () => {
    const act = during.view;
    during.view = undefined;
    act?.();
    return "off";
  } });
  const open = (project: UnityProject, fileId: string, text: string) => {
    const uri = uriOf(project, fileId);
    const version = (documents.get(uri)?.version ?? 0) + 1;
    documents.set(uri, TextDocument.create(uri, "hlsl", version, text));
    analyses.setDocument(uri, text, version);
    views.changed(uri, true);
    return uri;
  };
  const context = async (uri: string, line = 0) => shaderContext((await analyses.documentContext(uri))!, line);
  /** The lines of a header the views drew as inactive, one item for each view sent since the last call. */
  const inactive = async (uri: string) => {
    await views.settled();
    return sent.splice(0).filter((view) => view.uri === uri).map((view) => view.inactiveLines.map(([first]) => first));
  };
  return { preview, analyses, views, open, context, inactive, dropped, during };
}

test("a shader's previewed keywords reach its headers, and going back discards the view in between", async (t) => {
  const project = testProject(t, FILES);
  let builds = 0;
  const runner: IndexRunner<unknown> = { run: async () => { builds++; return {}; }, dispose: () => undefined };
  const { preview, analyses, open, context, inactive, during } = server(t, [project], runner);
  await analyses.projectIndex(project.root);
  open(project, shader, MAIN);
  const lib = open(project, header, LIB);
  const [[off]] = [await inactive(lib)];
  const set = (value: string | null) => assert.ok(preview.apply({ kind: "keywords", projectRoot: project.root, shader, selections: [detail(value)], follow: [] }));

  set("_DETAIL");
  const [on] = await inactive(lib);
  assert.notDeepEqual(on, off);
  const shown = await context(lib);
  assert.deepEqual([shown.host, shown.changes, shown.revision], ["auto", 1, 1]);
  assert.deepEqual(shown.keywords.map(({ options, applied, base, previewed, declared }) => [options.join(" "), applied, base.value, previewed, declared.line]), [
    ["_ _DETAIL _DETAIL_HIGH", { value: "_DETAIL", source: "preview", displaced: [] }, null, true, 2],
    ["_ _NORMAL", { value: null, source: "default", displaced: [] }, null, false, 3],
  ]);

  // A -> B, and back to A while B's view is made: only A's is sent.
  during.view = () => set("_DETAIL");
  set("_DETAIL_HIGH");
  assert.deepEqual(await inactive(lib), [on]);
  preview.apply({ kind: "keywords", projectRoot: project.root, shader, selections: [], follow: ["_DETAIL"] });
  assert.deepEqual((await inactive(lib)).at(-1), off);
  assert.equal((await context(lib)).changes, 0);
  // The index is of the project's own values.
  assert.equal(builds, 1);
});

test("a keyword that the pass does not declare turns off the ones it shares a choice with, and one for every pass applies", async (t) => {
  const project = testProject(t, FILES);
  const { preview, open, context } = server(t, [project]);
  const uri = open(project, shader, MAIN);
  const change = (selections: ReturnType<typeof detail>[], follow: string[] = []) => assert.ok(preview.apply({ kind: "keywords", projectRoot: project.root, shader, selections, follow }));
  const choice = { options: ["_DETAIL", "_DETAIL_HIGH", "_DETAIL_ULTRA"], value: "_DETAIL_ULTRA" };
  change([choice, { options: ["SHADERGRAPH_PREVIEW"], value: "SHADERGRAPH_PREVIEW" }]);
  const { keywords, selections, changes } = await context(uri);
  assert.deepEqual([keywords[0].owner, keywords[0].applied, keywords[0].previewed], ["material", { value: null, source: "preview", displaced: [] }, true]);
  assert.deepEqual([selections.map(({ value }) => value), changes], [["_DETAIL_ULTRA", "SHADERGRAPH_PREVIEW"], 2]);
  // A pick of the group takes the place of the whole choice.
  change([detail("_DETAIL")], ["SHADERGRAPH_PREVIEW"]);
  assert.deepEqual((await context(uri)).selections, [detail("_DETAIL")]);
});

test("a document lists its keyword groups and names, and what turns on the branches they skip", async (t) => {
  const project = testProject(t, FILES);
  const { preview, analyses, open } = server(t, [project]);
  const uri = open(project, shader, MAIN);
  const lib = open(project, header, LIB);
  const found = async (at: string) => (await analyses.documentContext(at))!;
  const named = async (at: string) => {
    const { groups, names, pragmas, ...rest } = await documentKeywords(await found(at));
    return { ...rest, pragmas: pragmas.map((group) => groups[group].declared.line),
      names: names.map(({ name, range, group }) => [name, range.start.line, groups[group].applied.value, groups[group].applied.source]) };
  };
  const main = await named(uri);
  assert.deepEqual([main.shader, main.projectRoot, main.readOnly, main.material?.slot.kind], [shader, project.root, false, "new"]);
  assert.deepEqual([main.pragmas, main.names], [[2, 3], [
    ["_DETAIL", 2, null, "default"], ["_DETAIL_HIGH", 2, null, "default"], ["_NORMAL", 3, null, "default"], ["_NORMAL", 5, null, "default"],
  ]]);
  const change = (selections: object[], follow: string[] = []) => ({ kind: "keywords", projectRoot: project.root, shader, selections, follow });
  assert.deepEqual(await skippedBranches(await found(uri), 0, 20),
    [{ line: 5, condition: "#if defined(_NORMAL)", keywords: ["_NORMAL"], defines: null, change: change([{ options: ["_NORMAL"], value: "_NORMAL" }]) }]);

  // The header is in the shader's pass, and so are its keywords.
  const off = await skippedBranchAt(await found(lib), 1);
  assert.deepEqual(off, { line: 0, condition: "#if defined(_DETAIL)", keywords: ["_DETAIL"], defines: null, change: change([detail("_DETAIL")]) });
  assert.ok(preview.apply(off!.change!));
  const header1 = await named(lib);
  assert.deepEqual([header1.shader, header1.pragmas, header1.names], [shader, [], [["_DETAIL", 0, "_DETAIL", "preview"]]]);
  // What is on has no keyword to turn on for its #else.
  assert.deepEqual(await skippedBranchAt(await found(lib), 3), { line: 2, condition: "#if defined(_DETAIL)\n#else", keywords: null, defines: null, change: null });
  assert.equal(await skippedBranchAt(await found(lib), 1), null);

  // Turning on what only the preview turned off follows the material again.
  preview.apply({ kind: "material", projectRoot: project.root, shader, material: { kind: "saved", id: "1", name: "Mine", keywords: ["_DETAIL"], selections: [] } });
  preview.apply({ kind: "keywords", projectRoot: project.root, shader, selections: [detail(null)], follow: [] });
  assert.deepEqual((await skippedBranchAt(await found(lib), 1))?.change, change([], ["_DETAIL", "_DETAIL_HIGH"]));
});

test("a value given to a name of a header's conditions counts while that header is shown, and nowhere else", async (t) => {
  const code = ["#include \"Inner.hlsl\"", "#if QUALITY > 1", "float high;", "#elif defined(DEPTH)", "float depth;", "#endif", "#if SIZE > 4", "float4 large;", "#endif"].join("\n");
  const inner = ["#ifdef DEPTH", "float inner;", "#endif"].join("\n");
  const main = MAIN.replace('Name "ShadowCaster"\nHLSLPROGRAM', 'Name "ShadowCaster"\nHLSLPROGRAM\n#define DEPTH').replace("shader_feature_local _NORMAL", "shader_feature_local _NORMAL\n#define SIZE 4");
  const project = testProject(t, { ...FILES, [`Project/${shader}`]: main, [`Project/${header}`]: code, "Project/Assets/Inner.hlsl": inner });
  const { preview, analyses, views, open, context, inactive } = server(t, [project]);
  open(project, shader, main);
  const lib = open(project, header, code);
  const part = open(project, "Assets/Inner.hlsl", inner);
  const set = (values: Record<string, string | null>) => assert.ok(preview.apply({ kind: "defines", projectRoot: project.root, file: header, set: values }));
  assert.deepEqual(await inactive(lib), [[2, 7]]);
  await inactive(part);
  const { conditions } = await context(lib);
  assert.deepEqual(conditions.map(({ name, toggle, values, given, defined }) => [name, toggle, values, given, defined && [defined.value, defined.fileId, defined.line]]), [
    ["QUALITY", false, ["1", "2"], null, null],
    ["DEPTH", true, ["1"], null, null],
    ["SIZE", false, ["4", "5"], null, ["4", shader, 4]],
  ]);
  // The other pass is really compiled with it.
  assert.deepEqual(conditions.map(({ passes }) => passes.map(({ shader: host, label }) => [host, label])), [[], [[shader, "ShadowCaster"]], []]);
  const skipped = async () => (await skippedBranches((await analyses.documentContext(lib))!, 0, 20)).map(({ line, keywords, defines }) => [line, keywords, defines]);
  assert.deepEqual(await skipped(), [[1, null, { QUALITY: "2" }], [3, null, { DEPTH: "1" }], [6, null, null]]);

  set({ QUALITY: "2", SIZE: "9" });
  assert.deepEqual(await inactive(lib), [[4, 7]]);
  assert.deepEqual(await inactive(part), []);
  assert.deepEqual([(await context(lib)).changes, (await context(lib)).conditions.map(({ given }) => given)], [2, ["2", null, "9"]]);
  set({ QUALITY: null, DEPTH: "1", GONE: "3" });
  await views.settled();
  assert.deepEqual(await skipped(), [[1, null, { QUALITY: "2" }], [6, null, null]]);
  assert.deepEqual((await context(part)).conditions.map(({ name, given }) => [name, given]), [["DEPTH", null]]);
  // A value whose name the file does not test can still be taken away.
  assert.deepEqual((await context(lib)).conditions.map(({ name, ranges, given }) => [name, ranges.length, given]), [["QUALITY", 1, null], ["DEPTH", 1, "1"], ["GONE", 0, "3"], ["SIZE", 1, "9"]]);
  // Neither the shader nor what is checked of the header under other keywords uses it.
  assert.deepEqual((await analyses.documentContext(uriOf(project, shader)))!.profile.keywords.filter((token) => token.startsWith("@define")), []);
  assert.ok(preview.apply({ kind: "resetAll" }));
  await views.settled();
  assert.deepEqual([(await skipped()).length, preview.state()], [3, { projects: [] }]);
});

test("a question under other keywords leaves the document's context alone", async (t) => {
  const project = testProject(t, FILES);
  const { preview, analyses, open, context } = server(t, [project]);
  const uri = open(project, shader, MAIN);
  open(project, header, LIB);
  const before = await context(uri, 2);
  const { service, profile } = (await analyses.documentContext(uri))!;
  await service.fileView(header, { keywords: [...profile.keywords, "_DETAIL"], host: { shader, pass: { subShader: 0, pass: 0 } } });
  assert.ok(await analyses.hostChoices(uriOf(project, header)));
  assert.deepEqual(await context(uri, 2), before);
  assert.equal(preview.revision, 0);
});

test("a shader of the same path in another project has its own preview", async (t) => {
  const [a, b] = [testProject(t, FILES), testProject(t, FILES)];
  const { preview, open, context } = server(t, [a, b]);
  const [inA, inB] = [open(a, shader, MAIN), open(b, shader, MAIN)];
  preview.apply({ kind: "keywords", projectRoot: a.root, shader, selections: [detail("_DETAIL")], follow: [] });
  const value = async (uri: string) => (await context(uri, 2)).keywords[0].applied.value;
  assert.deepEqual([await value(inA), await value(inB)], ["_DETAIL", null]);
});

test("a header can be hosted by a pass that only the preview makes include it, or by the pass the user picks", async (t) => {
  const project = testProject(t, FILES);
  const { preview, analyses, open, context } = server(t, [project], new IndexWorker(fileURLToPath(new URL("../src/indexing/index-worker.ts", import.meta.url))));
  await analyses.projectIndex(project.root);
  const extra = open(project, "Assets/Extra.hlsl", "float extra;\n");
  const lib = open(project, header, LIB);
  assert.equal((await context(extra)).shader, null);
  preview.apply({ kind: "keywords", projectRoot: project.root, shader, selections: [{ options: ["_NORMAL"], value: "_NORMAL" }], follow: [] });
  assert.equal((await context(extra)).shader, shader);

  const choices = (await analyses.hostChoices(lib))!;
  assert.deepEqual([choices.choices.map(({ name, line }) => [name, line]), choices.active, choices.auto], [[["ForwardLit", 4], ["ShadowCaster", 11]], 0, true]);
  const { shader: host, subShader, pass, name } = choices.choices[1];
  const picked = { shader: host, subShader, pass, name };
  preview.apply({ kind: "host", projectRoot: project.root, file: header, host: picked });
  assert.deepEqual([(await context(lib)).pass, (await context(lib)).host], ["ShadowCaster", "chosen"]);
  // The pass moved: its name finds it. It is gone: the server picks again, and says so.
  open(project, shader, MAIN.replace("SubShader {", 'SubShader { Pass { Name "First"\nHLSLPROGRAM\nfloat a;\nENDHLSL\n}'));
  assert.deepEqual([(await context(lib)).pass, (await context(lib)).host], ["ShadowCaster", "chosen"]);
  open(project, shader, MAIN.replace("ShadowCaster", "Other"));
  assert.deepEqual([(await context(lib)).pass, (await context(lib)).host], ["ForwardLit", "chosen-unavailable"]);
  preview.apply({ kind: "host", projectRoot: project.root, file: header, host: null });
  assert.equal((await context(lib)).host, "auto");
});

test("a compute shader is read as its first kernel or the one the user picks, and the check on saving reads the others", async (t) => {
  const compute = "Assets/Two.compute";
  const text = (first: string, second: string) => [first, second, '#include "Two.hlsl"', "RWStructuredBuffer<float> r;",
    "#ifdef WIDE", "[numthreads(8, 1, 1)] void Wide(uint id : SV_GroupIndex) { r[id] = Used(1); r[id] = nothere; }",
    "#else", "[numthreads(1, 1, 1)] void Narrow(uint id : SV_GroupIndex) { r[id] = 1; }", "#endif"].join("\n");
  const [narrow, wide] = ["#pragma kernel Narrow", "#pragma kernel Wide WIDE"];
  const project = testProject(t, { [`Project/${compute}`]: text(narrow, wide), "Project/Assets/Two.hlsl": "float Used(float x) { return x; }\n" });
  const { preview, analyses, open, context } = server(t, [project], new IndexWorker(fileURLToPath(new URL("../src/indexing/index-worker.ts", import.meta.url))));
  const uri = open(project, compute, text(narrow, wide));
  const found = async () => (await analyses.documentView(uri))!.view!.diagnostics!.map(({ code, line }) => [code, line]);
  assert.equal((await context(uri)).pass, "Narrow");
  assert.deepEqual(await found(), []);
  const { choices, active, auto } = (await analyses.hostChoices(uri))!;
  assert.deepEqual([choices.map(({ label }) => label), active, auto], [["Narrow", "Wide"], 0, true]);

  // What only the other kernel compiles is in the index and in the check.
  const header = open(project, "Assets/Two.hlsl", "float Used(float x) { return x; }\n");
  assert.ok(await analyses.projectIndex(project.root));
  const { locations } = await projectReferences(analyses, header, { line: 0, character: 7 }, false, new AbortController().signal, () => true);
  assert.deepEqual(locations.map(({ uri: at, range }) => [at, range.start.line]), [[uri, 5]]);
  const documentContext = (await analyses.documentContext(uri))!;
  const report = await analyses.checkVariants(documentContext, true, new AbortController().signal);
  const [finding, ...rest] = report!.findings;
  assert.deepEqual([finding.pass, finding.line, finding.found.code, rest], ["Wide", 2, "HLSL_UNRESOLVED", []]);
  assert.match(String(variantDiagnostic(documentContext, finding, "warning")!.message), /nothere.* Seen in the kernel Wide \(Assets\/Two\.compute\)\.$/);

  const { shader: host, subShader, pass, name } = choices[1];
  preview.apply({ kind: "host", projectRoot: project.root, file: compute, host: { shader: host, subShader, pass, name } });
  assert.deepEqual([(await context(uri)).pass, await found()], ["Wide", [["HLSL_UNRESOLVED", 6]]]);
  // The kernel moved: its name finds it.
  open(project, compute, text(wide, narrow));
  assert.equal((await context(uri)).pass, "Wide");
});

test("a header can be analyzed as if a pass that does not include it did, until that pass includes it", async (t) => {
  const project = testProject(t, FILES);
  const { preview, analyses, open, context } = server(t, [project], new IndexWorker(fileURLToPath(new URL("../src/indexing/index-worker.ts", import.meta.url))));
  await analyses.projectIndex(project.root);
  const text = ["#if defined(_DETAIL)", "float Pick() { return on; }", "#else", "float Pick() { return off; }", "#endif"].join("\n");
  const added = "Assets/New.hlsl";
  const uri = open(project, added, text);
  const main = open(project, shader, MAIN);
  const state = async () => { const { shader: host, pass, host: picked } = await context(uri); return [host, pass, picked]; };
  const none = (await analyses.hostChoices(uri))!;
  assert.deepEqual([none.choices, none.auto, none.assumable], [[], true, true]);
  assert.equal((await analyses.hostChoices(main))!.assumable, false);

  const passes = await analyses.shaderPasses(project.root, shader);
  assert.deepEqual(passes.map(({ name }) => name), ["ForwardLit", "ShadowCaster"]);
  assert.deepEqual(await analyses.shaderPasses(project.root, added), []);
  const { label: _, ...forward } = passes[0];
  const choose = (host: PreviewChange & { kind: "host" }) => assert.ok(preview.apply(host));
  // Without the assumption such a pass is not used.
  choose({ kind: "host", projectRoot: project.root, file: added, host: forward });
  assert.deepEqual(await state(), [null, null, "chosen-unavailable"]);
  choose({ kind: "host", projectRoot: project.root, file: added, host: { ...forward, assumed: true } });
  assert.deepEqual(await state(), [shader, "ForwardLit", "assumed"]);
  assert.deepEqual((({ active, auto }) => [active, auto])((await analyses.hostChoices(uri))!), [null, false]);
  const definitionOf = async (line: number) => (await definition((await analyses.documentContext(uri))!, { line, character: 22 }, () => true)).map(({ uri: target }) => target);
  assert.deepEqual(await definitionOf(3), [uriOf(project, header)]);

  // The shader's keywords and material are previewed, and the client hands the choice back.
  assert.deepEqual((await context(uri)).keywords.map(({ options }) => options.join(" ")), ["_ _DETAIL _DETAIL_HIGH", "_ _NORMAL"]);
  preview.apply({ kind: "keywords", projectRoot: project.root, shader, selections: [detail("_DETAIL")], follow: [] });
  assert.deepEqual(await definitionOf(1), [uriOf(project, header)]);
  const restored = new PreviewStore(process.platform);
  restored.restore(JSON.parse(JSON.stringify(preview.state())));
  assert.deepEqual(restored.state(), preview.state());

  // The check under other keywords and a rename keep to what Unity compiles.
  assert.ok(await analyses.projectIndex(project.root));
  const report = await analyses.checkVariants((await analyses.documentContext(uri))!, true, new AbortController().signal);
  assert.ok(report && !JSON.stringify(report).includes("ForwardLit"));
  assert.equal(await prepareRename(analyses, (await analyses.documentContext(uri))!, { line: 1, character: 22 }, true, () => true), null);

  open(project, shader, MAIN.replace('#include "Lib.hlsl"', '#include "Lib.hlsl"\n#include "New.hlsl"'));
  assert.deepEqual(await state(), [shader, "ForwardLit", "chosen"]);
  open(project, shader, MAIN);
  assert.deepEqual(await state(), [shader, "ForwardLit", "assumed"]);
  open(project, shader, MAIN.replace("ForwardLit", "Other"));
  assert.deepEqual(await state(), [null, null, "chosen-unavailable"]);
});

test("a header entered from another file is analyzed in the shader and pass shown there", async (t) => {
  const other = "Assets/Other.shader";
  const deep = "Assets/Deep.hlsl";
  const extra = "Assets/Extra.hlsl";
  const lib = `#include "Deep.hlsl"\n${LIB}`;
  const project = testProject(t, { ...FILES, [`Project/${header}`]: lib, [`Project/${deep}`]: "float deep;\n", [`Project/${other}`]: MAIN.replace("Test/Main", "Test/Other"),
    "Project/Assets/Alone.shader": 'Shader "Test/Alone" { SubShader { Pass {\nHLSLPROGRAM\nfloat a;\nENDHLSL\n} } }' });
  const { preview, analyses, open, context } = server(t, [project], new IndexWorker(fileURLToPath(new URL("../src/indexing/index-worker.ts", import.meta.url))));
  await analyses.projectIndex(project.root);
  const [inLib, inDeep, inExtra] = [open(project, header, lib), open(project, deep, "float deep;\n"), open(project, extra, "float extra;\n")];
  const at = (fileId: string, line = 0) => ({ uri: uriOf(project, fileId), line });
  const hosted = async (uri: string) => { const { shader: host, pass, host: picked } = await context(uri); return [host, pass, picked]; };
  const [forward, shadow] = [3, 11];
  assert.deepEqual(await hosted(inLib), [shader, "ForwardLit", "auto"]);

  // A question asked before the pass is known waits for it.
  const entering = analyses.enter(inLib, at(other, shadow));
  assert.deepEqual(await hosted(inLib), [other, "ShadowCaster", "entered"]);
  await entering;
  await analyses.enter(inDeep, at(header));
  assert.deepEqual(await hosted(inDeep), [other, "ShadowCaster", "entered"]);
  // Only the header that is entered moves.
  await analyses.enter(inLib, at(shader, forward));
  assert.deepEqual([await hosted(inLib), await hosted(inDeep)], [[shader, "ForwardLit", "entered"], [other, "ShadowCaster", "entered"]]);

  // The pass does not include it: another one of that shader does.
  preview.apply({ kind: "keywords", projectRoot: project.root, shader: other, selections: [{ options: ["_NORMAL"], value: "_NORMAL" }], follow: [] });
  await analyses.enter(inExtra, at(other, shadow));
  assert.deepEqual(await hosted(inExtra), [other, "ForwardLit", "entered"]);

  // A chosen pass stays, and is what the next header is entered from.
  const passes = (await analyses.hostChoices(inLib))!.choices;
  const { line: _, ...picked } = passes.find((choice) => choice.shader === other && choice.name === "ShadowCaster")!;
  preview.apply({ kind: "host", projectRoot: project.root, file: header, host: picked });
  await analyses.enter(inLib, at(shader, forward));
  await analyses.enter(inDeep, at(header));
  assert.deepEqual([await hosted(inLib), await hosted(inDeep)], [[other, "ShadowCaster", "chosen"], [other, "ShadowCaster", "entered"]]);

  // Two headers entered from each other at once do not wait for each other.
  await Promise.all([analyses.enter(inLib, at(deep)), analyses.enter(inDeep, at(header))]);
  assert.deepEqual(await hosted(inDeep), [other, "ShadowCaster", "entered"]);

  // A shader that does not include it leaves the ranking.
  await analyses.enter(inDeep, at("Assets/Alone.shader", 2));
  assert.deepEqual(await hosted(inDeep), [shader, "ForwardLit", "auto"]);
});

test("every feature answers in a shared header as if its host were written with the previewed keyword", async (t) => {
  const shared = [
    "#if defined(_DETAIL)", '#include "Extra.hlsl"', "float3 Shade(float3 a, float b) { return a * b; }", "#else", "float Shade(float a) { return a; }", "#endif",
    "float Use() { return Shade(", "1", ", 1).x; }", "#if defined(_DETAIL_HIGH)", "float high;", "#endif",
  ].join("\n");
  const source = MAIN.replace("#if defined(_NORMAL)", "#if 0");
  // The first option of a multi_compile without "_" is on.
  const onByDefault = source.replace("shader_feature_local _ _DETAIL", "multi_compile_local _DETAIL");
  const other = "Assets/Other.shader";
  const files = { ...FILES, [`Project/${header}`]: shared, [`Project/${shader}`]: source, [`Project/${other}`]: source.replace("Test/Main", "Test/Other") };
  const written = testProject(t, { ...files, [`Project/${shader}`]: onByDefault });
  const previewed = testProject(t, files);
  const answers = async (project: UnityProject, prepare?: (preview: PreviewStore) => void) => {
    const { preview, analyses, open, context } = server(t, [project]);
    open(project, shader, project === written ? onByDefault : source);
    open(project, other, files[`Project/${other}`]);
    const uri = open(project, header, shared);
    // With its include the pass reads more files, and the server would pick the other shader.
    preview.apply({ kind: "host", projectRoot: project.root, file: header, host: { shader, subShader: 0, pass: 0, name: "ForwardLit" } });
    prepare?.(preview);
    const at = (await analyses.documentContext(uri))!;
    const call = { line: 6, character: 23 };
    const view = (await at.service.fileView(header, at.profile))!;
    const all = {
      definition: await definition(at, call), hover: await hover(at, call), signature: await signatureHelp(at, { line: 7, character: 1 }),
      completion: (await completion(at, { line: 7, character: 0 })).items.filter(({ label }) => label !== "_DETAIL"),
      tokens: await semanticTokens(at), symbols: await documentSymbols(at), diagnostics: documentDiagnostics(at, view, "warning"), inactive: inactiveCode(view),
    };
    const cursor = await hover(at, { line: 10, character: 7 });
    // A client that says itself what turns the line on gets only the declaration.
    assert.doesNotMatch(JSON.stringify(await hover(at, { line: 10, character: 7 }, { skippedShown: true })), /_DETAIL_HIGH/);
    return { text: JSON.stringify(all).replaceAll(pathToFileURL(project.root).href, "file:///project"), cursor, revision: preview.revision, keywords: (await context(uri)).keywords };
  };
  const expected = await answers(written);
  const off = await answers(previewed);
  const on = await answers(previewed, (preview) => {
    preview.apply({ kind: "keywords", projectRoot: previewed.root, shader, selections: [detail("_DETAIL")], follow: [] });
    // What another shader previews is its own.
    preview.apply({ kind: "keywords", projectRoot: previewed.root, shader: other, selections: [detail("_DETAIL_HIGH")], follow: [] });
  });
  assert.notEqual(off.text, expected.text);
  assert.deepEqual(JSON.parse(on.text), JSON.parse(expected.text));
  // The hover of the inactive branch tries its keyword for that answer only.
  assert.match(JSON.stringify(on.cursor), /_DETAIL_HIGH/);
  assert.equal(on.revision, 3);
  assert.equal(on.keywords[0].applied.value, "_DETAIL");
});

test("a previewed environment turns on an include of a closed shader, which then hosts the header", async (t) => {
  const project = testProject(t, { ...FILES, [`Project/${shader}`]: MAIN.replace("#if defined(_NORMAL)", "#if defined(SHADER_API_VULKAN)") });
  const { preview, analyses, open, context } = server(t, [project], new IndexWorker(fileURLToPath(new URL("../src/indexing/index-worker.ts", import.meta.url))));
  await analyses.projectIndex(project.root);
  const extra = open(project, "Assets/Extra.hlsl", "float extra;\n");
  await analyses.projectIndex(project.root);
  assert.equal((await context(extra)).shader, null);
  preview.apply({ kind: "environment", projectRoot: project.root, set: { platform: "vulkan-windows" } });
  assert.equal((await context(extra)).shader, shader);
  assert.deepEqual((await analyses.hostChoices(extra))?.choices.map(({ name }) => name), ["ForwardLit"]);
  preview.apply({ kind: "resetAll" });
  assert.equal((await context(extra)).shader, null);
});

test("include suggestions use the shader's preview and stay when its pass is picked", async (t) => {
  const text = MAIN.replace('#include "Lib.hlsl"', "").replace("#if defined(_NORMAL)", "#if 1").replace("ENDHLSL", "float a() { return Extr; }\nENDHLSL").replace('#include "Extra.hlsl"', "");
  const conditional = "#if defined(_DETAIL)\nfloat ExtraValue;\n#endif\n";
  const project = testProject(t, { ...FILES, [`Project/${shader}`]: text, "Project/Assets/Extra.hlsl": conditional,
    "Project/Assets/Uses.shader": MAIN.replace("Test/Main", "Test/Uses").replace("#pragma shader_feature_local _ _DETAIL _DETAIL_HIGH", "#define _DETAIL 1").replace("#if defined(_NORMAL)", "#if 1") });
  const { preview, analyses, open } = server(t, [project], new IndexWorker(fileURLToPath(new URL("../src/indexing/index-worker.ts", import.meta.url))));
  const uri = open(project, shader, text);
  await analyses.projectIndex(project.root);
  const line = text.split("\n").findIndex((row) => row.includes("Extr;"));
  const character = text.split("\n")[line].indexOf("Extr;") + 4;
  const offered = async () => (await projectCompletion(analyses, (await analyses.documentContext(uri))!, { line, character }, text.split("\n")[line].slice(0, character),
    () => true, new AbortController().signal)).items.some(({ label }) => label === "ExtraValue");
  assert.equal(await offered(), false);
  preview.apply({ kind: "keywords", projectRoot: project.root, shader, selections: [detail("_DETAIL")], follow: [] });
  assert.equal(await offered(), true);
  preview.apply({ kind: "host", projectRoot: project.root, file: shader, host: { shader, subShader: 0, pass: 1, name: "ShadowCaster" } });
  assert.equal(await offered(), true);
});

test("a new material has its drawers' keywords, in the editor and in the index", async (t) => {
  const withProperties = (text: string, value: number, end = "") => text.replace("{ SubShader", `{ Properties { [Toggle(_NORMAL)] _N ("N", Float) = ${value} } ${end} SubShader`);
  const project = testProject(t, { ...FILES, [`Project/${shader}`]: withProperties(MAIN, 1) });
  const { analyses, open, context } = server(t, [project], new IndexWorker(fileURLToPath(new URL("../src/indexing/index-worker.ts", import.meta.url))));
  const extra = open(project, "Assets/Extra.hlsl", "float extra;\n");
  await analyses.projectIndex(project.root);
  // The index followed the include that the keyword turns on.
  assert.equal((await context(extra)).shader, shader);
  const uri = open(project, shader, withProperties(MAIN, 1));
  const normal = async () => {
    const { material, keywords } = await context(uri, 2);
    return [material?.keywords, material?.origin, keywords[1].applied.source];
  };
  assert.deepEqual(await normal(), [["_NORMAL"], { kind: "drawers", customEditor: null }, "material"]);
  analyses.setDocument(uri, withProperties(MAIN, 0, 'CustomEditor "MyGUI"'), 2);
  assert.deepEqual(await normal(), [[], { kind: "drawers", customEditor: "MyGUI" }, "default"]);
  assert.equal((await context(extra)).shader, null);
});

test("a preset turns on what Unity's inspector sets, and only for a shader that has it", async (t) => {
  const urp = "Packages/com.unity.render-pipelines.universal";
  const lit = `${urp}/Shaders/Lit.shader`;
  const text = MAIN.replace("_NORMAL\n", "_NORMALMAP\n");
  const tree = { ...FILES, [`Project/${lit}`]: text, [`Project/${lit.replace("/Shaders", "/ShaderLibrary")}`]: "" };
  const project = testProject(t, tree);
  project.packages = [{ name: "com.unity.render-pipelines.universal", version: "17.8.1", source: "embedded", path: path.join(project.root, ...urp.split("/")), readOnly: false }];
  const { preview, analyses, open, context } = server(t, [project]);
  const uri = open(project, lit, text);
  const slot = { kind: "preset", id: "normalMap" } as const;
  assert.deepEqual((await context(uri)).material?.origin, { kind: "urp", version: "17.7.0", exact: false });
  assert.ok((await context(uri)).material?.presets.includes("normalMap"));
  assert.equal(await analyses.findMaterial(project.root, shader, slot), null);
  assert.ok(await analyses.findMaterial(project.root, lit, slot));
  assert.ok(preview.apply({ kind: "material", projectRoot: project.root, shader: lit, material: slot }));
  const { material, keywords, changes } = await context(uri, 2);
  assert.deepEqual([material?.slot, material?.keywords, keywords[1].applied, changes],
    [slot, ["_NORMALMAP"], { value: "_NORMALMAP", source: "material", displaced: [] }, 0]);
  assert.ok(!preview.apply({ kind: "material", projectRoot: project.root, shader: lit, material: { kind: "preset", id: "gone" as "normalMap" } }));
});

test("choices saved under a name are the shader's base, over which a preview starts empty", async (t) => {
  const project = testProject(t, FILES);
  const { preview, open, context, analyses } = server(t, [project]);
  const uri = open(project, shader, MAIN);
  const material = { kind: "saved" as const, id: "1", name: "Mine", keywords: ["_NORMAL"], selections: [detail("_DETAIL_HIGH")] };
  assert.ok(await analyses.findMaterial(project.root, shader, material));
  assert.ok(preview.apply({ kind: "material", projectRoot: project.root, shader, material }));
  const shown = await context(uri, 2);
  assert.deepEqual([shown.material?.slot, shown.changes, shown.passLines], [material, 0, [0, 9]]);
  assert.deepEqual(shown.keywords.map(({ base }) => [base.value, base.source]), [["_DETAIL_HIGH", "material"], ["_NORMAL", "material"]]);
  assert.ok(!preview.apply({ kind: "material", projectRoot: project.root, shader, material: { ...material, selections: [{ options: ["_A"], value: "_B" }] } }));
  const restored = new PreviewStore(process.platform);
  restored.restore(JSON.parse(JSON.stringify(preview.state())));
  assert.deepEqual(restored.state(), preview.state());
  // A project without URP has a platform to choose and the Player settings.
  const form = (await analyses.environmentForm(project.root))!;
  assert.deepEqual([form.sections.map(({ id }) => id), form.platform.applied], [["player"], shown.platform.id]);
});

test("a chosen material gives its keywords, follows its file and is dropped with it", async (t) => {
  const guid = "a".repeat(32);
  const material = (keyword: string) => ["%YAML 1.1", "--- !u!21 &2100000", "Material:", "  m_Name: Sample",
    `  m_Shader: {fileID: 4800000, guid: ${"b".repeat(32)}, type: 3}`, "  m_ValidKeywords:", `  - ${keyword}`, "  m_InvalidKeywords: []"].join("\n");
  const project = testProject(t, { ...FILES, [`Project/${shader}.meta`]: `guid: ${"b".repeat(32)}`,
    "Project/Assets/M.mat": material("_DETAIL"), "Project/Assets/M.mat.meta": `guid: ${guid}` });
  const { preview, analyses, open, context, dropped } = server(t, [project],
    new IndexWorker(fileURLToPath(new URL("../src/indexing/index-worker.ts", import.meta.url))));
  await analyses.projectIndex(project.root);
  const uri = open(project, shader, MAIN);
  const slot = { kind: "project" as const, guid, fileId: "2100000", name: "Sample" };
  assert.equal(await analyses.findMaterial(project.root, shader, { ...slot, guid: "c".repeat(32) }), null);
  assert.equal(await analyses.findMaterial(project.root, "Assets/Another.shader", slot), null);
  (await analyses.findMaterial(project.root, shader, slot))!();
  assert.ok(preview.apply({ kind: "material", projectRoot: project.root, shader, material: slot }));
  const shown = async () => {
    const { material: found, keywords: [group] } = await context(uri, 2);
    return [found?.status, group.applied.value, group.applied.source];
  };
  assert.deepEqual(await shown(), ["resolved", "_DETAIL", "material"]);

  const file = path.join(project.root, "Assets/M.mat");
  writeFileSync(file, material("_DETAIL_HIGH"));
  analyses.fileChanged(pathToFileURL(file).href);
  // Its last keywords stay until the new index answers.
  assert.deepEqual(await shown(), ["resolved", "_DETAIL", "material"]);
  const reindexed = async () => {
    const { revision } = preview;
    await analyses.projectIndex(project.root);
    while (preview.revision === revision) await new Promise((resolve) => setTimeout(resolve, 5));
  };
  await reindexed();
  assert.deepEqual(await shown(), ["resolved", "_DETAIL_HIGH", "material"]);
  rmSync(file);
  analyses.fileChanged(pathToFileURL(file).href);
  await reindexed();
  assert.deepEqual(await shown(), ["resolved", null, "default"]);
  assert.deepEqual(dropped, [{ projectRoot: project.root, shader, name: "Sample", reason: "missing" }]);
});

test("the previewed environment replaces single values of the project's, for every shader", async (t) => {
  const root = path.join(fixtureTree(t, { ...unityProject("Project"), ...FILES }), "Project");
  cpSync(fileURLToPath(new URL("./fixtures/urp-settings", import.meta.url)), root, { recursive: true });
  const urp = [{ name: "com.unity.render-pipelines.universal", version: "17.7.0", source: "builtin", path: null, readOnly: true }];
  const project: UnityProject = { root, editorVersion: null, editorPath: null, packages: urp, rendering: readProjectRendering(root, urp, { setting: "auto", os: "win32" }) };
  const { preview, analyses, open, context } = server(t, [project]);
  const uri = open(project, shader, MAIN);
  const keywords = async () => new Set((await analyses.documentContext(uri))!.profile.keywords);
  const set = (value: Extract<PreviewChange, { kind: "environment" }>["set"]) => preview.apply({ kind: "environment", projectRoot: root, set: value });
  assert.ok((await keywords()).has("_SCREEN_SPACE_OCCLUSION@forward"));
  assert.ok(set({ settings: { ssao: false }, platform: "vulkan-android" }));
  assert.ok(set({ platform: "metal-ios" }));
  const applied = await keywords();
  assert.ok(!applied.has("_SCREEN_SPACE_OCCLUSION@forward") && applied.has("@platform:metal-ios"));
  const other = open(project, "Assets/Other.shader", MAIN.replace("Test/Main", "Test/Other"));
  assert.ok((await analyses.documentContext(other))!.profile.keywords.includes("@platform:metal-ios"));
  const shown = await context(uri);
  assert.deepEqual(shown.environment, [
    { key: "platform", base: "d3d12", applied: "metal-ios" },
    { key: "settings.ssao", base: true, applied: false },
  ]);
  assert.deepEqual([shown.changes, shown.platform], [2, { id: "metal-ios", source: "preview" }]);
  const form = (await analyses.environmentForm(root))!;
  const field = (key: string) => form.sections.flatMap(({ fields }) => fields).find((candidate) => candidate.key === key);
  assert.deepEqual([form.platform, form.quality.previewed], [{ key: "platform", base: "d3d12", applied: "metal-ios", previewed: true }, false]);
  assert.deepEqual(field("settings.ssao"), { key: "settings.ssao", base: true, applied: false, previewed: true, label: "Screen Space Ambient Occlusion", options: null });
  // A level is summed up by its own values, whatever is previewed.
  assert.deepEqual(form.qualityLevels.find(({ name }) => name === project.rendering.qualityLevels[project.rendering.quality!])?.summary,
    { renderingPath: "Forward+", shadowCascades: 4, softShadows: true, ssao: true });
  assert.equal(form.qualityLevels.find(({ name }) => name === "Built-in")?.summary, null);
  // It would say nothing while the occlusion is off.
  assert.equal(field("scene.ssao"), undefined);
  assert.deepEqual(field("settings.cascadeCount")?.options?.[1], [2, "2"]);
  assert.ok(field("scene.fog") && form.qualityLevels.some(({ name }) => name === "Deferred") && form.platforms.includes("metal-ios"));
  // Each place names the project's file with its settings, and a level brings its own.
  const files = async () => Object.fromEntries((await analyses.environmentForm(root))!.sections.map(({ id, file }) => [id, file?.id ?? null]));
  assert.deepEqual(await files(), {
    platform: null, urpAsset: "Assets/Settings/PC_RPAsset.asset", renderer: "Assets/Settings/PC_Renderer.asset", rendererFeatures: null, quality: "ProjectSettings/QualitySettings.asset",
    graphics: "Assets/Settings/UniversalRenderPipelineGlobalSettings.asset", player: "ProjectSettings/ProjectSettings.asset", lights: null, volumes: "Assets/Settings/SampleSceneProfile.asset",
  });
  // The Player settings too, by the previewed platform; without a value of its own the project's holds.
  const player = () => form.sections.find(({ id }) => id === "player")!.fields.map(({ key, applied }) => [key, applied]);
  assert.deepEqual(player(), [["engine.colorSpace", "gamma"], ["engine.lightmapEncoding", "low"], ["engine.normalMapEncoding", "dxt5nm"], ["engine.shaderPrecision", "unified"]]);
  assert.ok(applied.has("@setting:normalMapEncoding=dxt5nm"));
  assert.ok(set({ engine: { colorSpace: "linear", normalMapEncoding: "xyz" } }));
  assert.ok(![...await keywords()].some((token) => /colorSpace|normalMapEncoding/.test(token)));
  assert.deepEqual((await context(uri)).environment.at(-1), { key: "engine.normalMapEncoding", base: "dxt5nm", applied: "xyz" });
  assert.ok(preview.apply({ kind: "revert", projectRoot: root, environment: ["engine.colorSpace", "engine.normalMapEncoding"] }));
  // Another level brings its own settings; those previewed stay over them.
  assert.ok(set({ quality: "Deferred" }));
  assert.equal((await context(uri)).rendering.quality, "Deferred");
  assert.notEqual((await context(uri)).rendering.pipelineAsset, project.rendering.pipelineAsset);
  assert.equal((await files()).renderer, "Assets/Settings/Deferred_Renderer.asset");
  assert.ok(preview.apply({ kind: "revert", projectRoot: root, environment: ["platform", "quality"] }));
  assert.deepEqual((await context(uri)).environment.map(({ key }) => key), ["settings.ssao"]);
  assert.ok(preview.apply({ kind: "resetAll" }));
  assert.deepEqual((await context(uri)).environment, []);
  // A Volume Profile of the scene lies over the level's, and a value over the profile's.
  assert.deepEqual(await analyses.volumeProfiles(root), ["DefaultVolumeProfile", "Deferred_Profile", "SampleSceneProfile", "Scene_Profile"].map((name) => `Assets/Settings/${name}.asset`));
  const profile = "Assets/Settings/Scene_Profile.asset";
  assert.ok(set({ volumeProfile: profile }));
  assert.ok(!(await keywords()).has("_SCREEN_SPACE_OCCLUSION@forward"));
  assert.equal((await files()).volumes, profile);
  assert.ok(set({ scene: { ssao: "before-opaque" } }));
  assert.ok((await keywords()).has("_SCREEN_SPACE_OCCLUSION@forward"));
  assert.deepEqual((await context(uri)).environment, [{ key: "volumeProfile", base: null, applied: profile }, { key: "scene.ssao", base: "none", applied: "before-opaque" }]);
  // One that is not there changes nothing.
  assert.ok(set({ volumeProfile: "Assets/Settings/Gone.asset" }));
  assert.deepEqual((await context(uri)).environment.map(({ key, base }) => [key, base]), [["scene.ssao", "before-opaque"]]);
});

test("a keyword of the environment says which setting has it on or would turn it on, in the pass and unless a preview decides it", async (t) => {
  const root = path.join(fixtureTree(t, { ...unityProject("Project"), ...FILES }), "Project");
  cpSync(fileURLToPath(new URL("./fixtures/urp-settings", import.meta.url)), root, { recursive: true });
  const project: UnityProject = { root, editorVersion: null, editorPath: null, packages: [], rendering: readProjectRendering(root, [], { setting: "auto", os: "win32" }) };
  const { preview, open, context } = server(t, [project]);
  const text = MAIN.replace("_ _DETAIL _DETAIL_HIGH", "_ _DETAIL _DETAIL_HIGH\n#pragma multi_compile _ _SHADOWS_SOFT\n#pragma multi_compile _ _LIGHT_COOKIES");
  const uri = open(project, shader, text);
  const reasons = async () => (await context(uri, 3)).keywords.filter(({ owner }) => owner === "environment").map(({ options, reasons: found }) => [options[1], ...found.map(({ key }) => key)]);
  assert.deepEqual(await reasons(), [["_SHADOWS_SOFT", "settings.softShadows", "scene.mainLightSoftShadows"], ["_LIGHT_COOKIES", "scene.cookieLights"]]);
  assert.ok(preview.apply({ kind: "keywords", projectRoot: root, shader, selections: [{ options: ["_SHADOWS_SOFT"], value: null }], follow: [] }));
  assert.deepEqual((await reasons())[0], ["_SHADOWS_SOFT"]);
});

test("a change or a stored state with values a preview cannot have is refused or cleaned", () => {
  const reached: PreviewReach[] = [];
  const store = new PreviewStore("win32", (reach) => reached.push(reach));
  const projectRoot = "C:\\Game";
  const refused: PreviewChange[] = [
    { kind: "keywords", projectRoot, shader: header, selections: [detail("_DETAIL")], follow: [] },
    { kind: "keywords", projectRoot, shader, selections: [{ options: ["_A"], value: "_B" }], follow: [] },
    { kind: "keywords", projectRoot, shader, selections: [{ options: ["@platform:d3d12"], value: null }], follow: [] },
    { kind: "environment", projectRoot, set: { platform: "gamecube" } },
    { kind: "environment", projectRoot, set: { settings: { cascadeCount: 9 } as never } },
    { kind: "environment", projectRoot, set: { engine: { colorSpace: "srgb" } as never } },
    { kind: "material", projectRoot, shader, material: { kind: "project", guid: "x", fileId: "1", name: "M" } },
    { kind: "host", projectRoot, file: header, host: { shader: header, subShader: 0, pass: 0, name: null } },
    { kind: "defines", projectRoot, file: header, set: {} },
    { kind: "defines", projectRoot, file: header, set: { "A B": "1" } },
    { kind: "defines", projectRoot, file: header, set: { QUALITY: "1\n#define OTHER" } },
    { kind: "defines", projectRoot, file: "Lib.hlsl", set: { QUALITY: "1" } },
  ];
  for (const change of refused) assert.equal(store.apply(change), false, JSON.stringify(change));
  assert.deepEqual([store.revision, reached.length], [0, 0]);

  assert.ok(store.apply({ kind: "keywords", projectRoot, shader, selections: [detail("_DETAIL")], follow: [] }));
  assert.ok(store.apply({ kind: "defines", projectRoot, file: header, set: { QUALITY: "2", EMPTY: "" } }));
  const saved = store.state();
  const restored = new PreviewStore("win32");
  restored.restore({ projects: [...saved.projects, { root: "C:\\Other", shaders: { [shader]: { keywords: [{ options: [], value: null }] } }, hosts: { [header]: 1 }, defines: { [header]: { QUALITY: 2 }, x: { A: "1" } } }, 3] });
  assert.deepEqual(restored.state(), saved);
  // Windows folders do not differ by case.
  assert.equal(restored.project("c:\\game").shaders[shader].keywords?.length, 1);
  for (const damaged of [undefined, null, 1, { projects: {} }]) assert.doesNotThrow(() => new PreviewStore("win32").restore(damaged));
  // What says nothing is not kept.
  assert.ok(store.apply({ kind: "resetShader", projectRoot, shader }));
  assert.ok(store.apply({ kind: "defines", projectRoot, file: header, set: { QUALITY: null, EMPTY: null } }));
  assert.deepEqual(store.state(), { projects: [] });
});

test("resource usage tells the caches and the index apart and starts no build", async (t) => {
  const project = testProject(t, FILES);
  const directory = path.join(project.root, ".index-tests");
  const { analyses, views, open } = server(t, [project], new IndexWorker(fileURLToPath(new URL("../src/indexing/index-worker.ts", import.meta.url)), directory));
  assert.deepEqual([analyses.resourceUsage().indexHeap, analyses.resourceUsage().projects[0].index], [null, null]);
  await analyses.projectIndex(project.root);
  const uri = open(project, shader, MAIN);
  await views.settled();
  const { indexHeap, projects: [usage] } = analyses.resourceUsage();
  assert.ok(indexHeap && indexHeap.bytes > 0 && indexHeap.limit! > indexHeap.bytes);
  assert.ok(usage.analysisCache.bytes > 0 && usage.analysisCache.limit! > usage.analysisCache.bytes);
  const { completedAt, file, ...index } = usage.index!;
  assert.deepEqual(index, { sourceFiles: 3, assetFiles: 0, unreadableFiles: 0, units: 3, reusedUnits: 0, origin: "rebuilt" });
  assert.ok(file && file.bytes > 100 && completedAt > 0);
  analyses.setDocument(uri, MAIN.replace("ENDHLSL", "float more;\nENDHLSL"), 2);
  await analyses.projectIndex(project.root);
  const later = analyses.resourceUsage().projects[0].index!;
  // The edited shader's two passes are analyzed again; an unsaved text is not written.
  assert.deepEqual([later.reusedUnits, later.file], [1, file]);
  const { analyses: next } = server(t, [project], new IndexWorker(fileURLToPath(new URL("../src/indexing/index-worker.ts", import.meta.url)), directory));
  await next.projectIndex(project.root);
  const restored = next.resourceUsage().projects[0].index!;
  assert.deepEqual([restored.origin, restored.reusedUnits, restored.file?.bytes], ["restored", 3, file.bytes]);
});

test("clearing the analyses frees them in every project, and the next question analyzes again", async (t) => {
  const project = testProject(t, FILES);
  const { analyses, views, open } = server(t, [project]);
  const uri = open(project, shader, MAIN);
  await views.settled();
  const { analysisCache } = analyses.resourceUsage().projects[0];
  const before = (await analyses.documentView(uri))?.view;
  assert.equal(analyses.clearAnalyses(), analysisCache.bytes);
  assert.equal(analyses.resourceUsage().projects[0].analysisCache.bytes, 0);
  assert.deepEqual((await analyses.documentView(uri))?.view, before);
  assert.equal(analyses.resourceUsage().projects[0].analysisCache.bytes, analysisCache.bytes);
});
