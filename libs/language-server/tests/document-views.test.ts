import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DiagnosticSeverity, DiagnosticTag, type Diagnostic } from "vscode-languageserver/node";
import { TextDocument } from "vscode-languageserver-textdocument";
import { DocumentViews } from "../src/document-views";
import type { UnresolvedSeverity } from "../src/features/file-view";
import { graphUri } from "../src/project/graph-shaders";
import { ProjectAnalyses } from "../src/project/project-analyses";
import type { FileViewParams, UnityProject } from "../src/protocol";
import { MAIN_SHADER, testProject } from "./fixture-tree";

const LIB = "float Scaled(float x) { return x * SCALE; }";
const OTHER = ["#if defined(NEVER)", "float a;", "#endif", '#include "Disk.hlsl"', "float b = DISK;"].join("\n");

// An editor over one project: the documents it has open and what the server
// sent it. Files are named by their path in the project (or an absolute path).
function editor(project: UnityProject, fileView: boolean, unresolved: UnresolvedSeverity = "warning") {
  const analyses = new ProjectAnalyses([project], process.platform);
  const open = new Map<string, TextDocument>();
  const diagnostics = new Map<string, Diagnostic[]>();
  const fileViews = new Map<string, FileViewParams>();
  let sent = new Set<string>();
  let refreshes = 0;
  const views = new DocumentViews(
    async () => analyses,
    { get: (uri) => open.get(uri), all: () => [...open.values()] },
    {
      diagnostics: ({ uri, diagnostics: list }) => diagnostics.set(uri, list),
      fileView: (params) => {
        fileViews.set(params.uri, params);
        sent.add(params.uri);
      },
      refresh: () => refreshes++,
      error: (message) => assert.fail(message),
    },
    { fileView, delayMs: 0, unresolved: async () => unresolved },
  );
  const uriOf = (file: string) => pathToFileURL(path.resolve(project.root, file)).href;
  const nameOf = (uri: string) => path.relative(project.root, fileURLToPath(uri)).split(path.sep).join("/");
  const write = (fileId: string, text: string, version: number) => {
    const uri = uriOf(fileId);
    open.set(uri, TextDocument.create(uri, "hlsl", version, text));
    analyses.setDocument(uri, text, version);
    return uri;
  };
  return {
    open: (fileId: string, text: string) => views.changed(write(fileId, text, 1), true),
    edit: (fileId: string, text: string) => views.changed(write(fileId, text, open.get(uriOf(fileId))!.version + 1)),
    close: (fileId: string) => {
      const uri = uriOf(fileId);
      open.delete(uri);
      analyses.closeDocument(uri);
      views.closed(uri);
    },
    /** The shader Unity makes of a graph, which is in no file. */
    closeGraph: (graph: string) => views.closed(graphUri(path.join(project.root, `${graph}.shader`))),
    changedOnDisk: (fileId: string, text: string) => {
      fs.writeFileSync(path.join(project.root, ...fileId.split("/")), text);
      analyses.fileChanged(uriOf(fileId));
      views.changed(uriOf(fileId));
    },
    /** The file ids whose views were sent since the last call, sorted, once every change is sent. */
    async sent(): Promise<string[]> {
      await views.settled();
      const ids = [...sent].map(nameOf).sort();
      sent = new Set();
      return ids;
    },
    diagnostics: (fileId: string) => diagnostics.get(uriOf(fileId)),
    fileView: (fileId: string) => fileViews.get(uriOf(fileId)),
    refreshes: () => refreshes,
  };
}

const codes = (list: Diagnostic[] | undefined) => (list ?? []).map((d) => `${d.code} ${d.range.start.line + 1}:${d.range.start.character + 1}`);

test("a view in flight when the project changes is discarded and retried", async (t) => {
  const project = testProject(t, {});
  const analyses = new ProjectAnalyses([project], process.platform);
  const uri = pathToFileURL(path.join(project.root, "Assets", "Live.hlsl")).href;
  const document = TextDocument.create(uri, "hlsl", 1, "float live;");
  analyses.setDocument(uri, document.getText(), document.version);
  const published: number[] = [];
  const views = new DocumentViews(
    async () => analyses,
    { get: () => document, all: () => [document] },
    { diagnostics: () => {}, fileView: ({ version }) => published.push(version), refresh: () => {}, error: assert.fail },
    { fileView: true, delayMs: 0, unresolved: async () => "warning" },
  );
  const view = analyses.documentView.bind(analyses);
  let ran = 0;
  t.mock.method(analyses, "documentView", async (...args: Parameters<typeof view>) => {
    const old = await view(...args);
    if (++ran === 1) views.projectsChanged();
    return old;
  });
  views.changed(uri);
  await views.settled();
  assert.equal(ran, 2);
  assert.deepEqual(published, [1]);
});

test("a discarded view still schedules the header it reached before another edit", async (t) => {
  const project = testProject(t, {});
  const analyses = new ProjectAnalyses([project], process.platform);
  const open = ["Main", "Header"].map((name) =>
    TextDocument.create(pathToFileURL(path.join(project.root, "Assets", name + ".hlsl")).href, "hlsl", 1, "float value;"));
  const [main, header] = open;
  const published: string[] = [];
  const views = new DocumentViews(
    async () => analyses,
    { get: (uri) => open.find((document) => document.uri === uri), all: () => open },
    { diagnostics: () => {}, fileView: ({ uri }) => published.push(uri), refresh: () => {}, error: assert.fail },
    { fileView: true, delayMs: 0, unresolved: async () => "warning" },
  );
  const view = analyses.documentView.bind(analyses);
  let first = true;
  t.mock.method(analyses, "documentView", async (...args: Parameters<typeof view>) => {
    const result = (await view(...args))!;
    if (!first) return result;
    first = false;
    views.changed(pathToFileURL(path.join(project.root, "Assets", "Unrelated.hlsl")).href);
    return { ...result, reaches: [header.uri] };
  });
  views.changed(main.uri);
  await views.settled();
  assert.deepEqual(published, [main.uri, header.uri]);
});

test("opening a missing include only refreshes documents that tried its path", async (t) => {
  const at = editor(testProject(t, {}), true);
  at.open("Assets/A.hlsl", '#include "Missing.hlsl"');
  at.open("Assets/B.hlsl", '#include "Absent.hlsl"');
  await at.sent();
  at.open("Assets/Missing.hlsl", "");
  assert.deepEqual(await at.sent(), ["Assets/A.hlsl", "Assets/Missing.hlsl"]);
  assert.deepEqual(codes(at.diagnostics("Assets/A.hlsl")), []);
});

test("a local header shadowing a built-in refreshes the including document's diagnostics", async (t) => {
  const resources = process.platform === "darwin" ? "Unity.app/Contents/Resources" : "Editor/Data/Resources";
  const project = testProject(t, { [`Editor/${resources}/CGIncludes/Lib.hlsl`]: "#define VALUE 1" });
  project.editorPath = path.resolve(project.root, "../Editor");
  const at = editor(project, true);
  const main = "Assets/Main.hlsl";
  at.open(main, '#include "Lib.hlsl"\nfloat x = VALUE;');
  await at.sent();
  assert.deepEqual(codes(at.diagnostics(main)), []);
  at.open("Assets/Lib.hlsl", "float other;");
  assert.deepEqual(await at.sent(), ["Assets/Lib.hlsl", main]);
  assert.deepEqual(codes(at.diagnostics(main)), ["HLSL_UNRESOLVED 2:11"]);
  at.close("Assets/Lib.hlsl");
  assert.deepEqual(await at.sent(), [main]);
  assert.deepEqual(codes(at.diagnostics(main)), []);
});

test("a change sends views to the open documents it reaches, and only to those", async (t) => {
  const files = { "Project/Assets/Main.shader": MAIN_SHADER, "Project/Assets/Lib.hlsl": LIB, "Project/Assets/Other.hlsl": OTHER };
  const at = editor(testProject(t, { ...files, "Project/Assets/Disk.hlsl": "#define DISK 1" }), true);

  at.open("Assets/Lib.hlsl", LIB);
  assert.deepEqual(await at.sent(), ["Assets/Lib.hlsl"]);
  assert.deepEqual(codes(at.diagnostics("Assets/Lib.hlsl")), ["HLSL_UNRESOLVED 1:36"], "alone, the header misses its pass's SCALE");

  // A shader that includes the header becomes its host.
  at.open("Assets/Main.shader", MAIN_SHADER);
  assert.deepEqual(await at.sent(), ["Assets/Lib.hlsl", "Assets/Main.shader"]);
  assert.deepEqual(codes(at.diagnostics("Assets/Lib.hlsl")), []);
  assert.equal(at.refreshes(), 1, "the header's tokens changed without an edit of it");

  at.open("Assets/Other.hlsl", OTHER);
  assert.deepEqual(await at.sent(), ["Assets/Other.hlsl"]);
  const { uri: _, keywords, ...view } = at.fileView("Assets/Other.hlsl")!;
  assert.deepEqual([keywords?.shader, keywords?.groups], [null, []]);
  const never = { start: { line: 0, character: 12 }, end: { line: 0, character: 17 } }; // defined nowhere
  assert.deepEqual(view, { version: 1, inactiveLines: [[1, 1]], inactiveSpans: [], disabledNames: [never], passes: [] });

  // The shader reads the header; the other header reads neither.
  at.edit("Assets/Lib.hlsl", `${LIB}\n`);
  assert.deepEqual(await at.sent(), ["Assets/Lib.hlsl", "Assets/Main.shader"]);
  assert.equal(at.refreshes(), 2);

  // An edit of a shader also reaches the headers that have no host: it may now include them.
  at.edit("Assets/Main.shader", MAIN_SHADER.replace("#define SCALE 2", ""));
  assert.deepEqual(await at.sent(), ["Assets/Lib.hlsl", "Assets/Main.shader", "Assets/Other.hlsl"]);
  assert.deepEqual(codes(at.diagnostics("Assets/Lib.hlsl")), ["HLSL_UNRESOLVED 1:36"]);

  at.changedOnDisk("Assets/Disk.hlsl", "#define DISK_RENAMED 1");
  assert.deepEqual(await at.sent(), ["Assets/Other.hlsl"]);
  assert.deepEqual(codes(at.diagnostics("Assets/Other.hlsl")), ["HLSL_UNRESOLVED 5:11"]);

  // Closing the shader takes its diagnostics, and the header's host.
  at.edit("Assets/Main.shader", MAIN_SHADER);
  await at.sent();
  at.close("Assets/Main.shader");
  assert.deepEqual(await at.sent(), ["Assets/Lib.hlsl", "Assets/Other.hlsl"]);
  assert.deepEqual(at.diagnostics("Assets/Main.shader"), []);
  assert.deepEqual(codes(at.diagnostics("Assets/Lib.hlsl")), ["HLSL_UNRESOLVED 1:36"]);
});

test("a shader that starts including an open header can become its host", async (t) => {
  const second = MAIN_SHADER.replace("Test/Main", "Test/Second");
  const alone = MAIN_SHADER.replace('            #include "Lib.hlsl"\n', "").replace("Scaled(1)", "1");
  const files = { "Project/Assets/Main.shader": alone, "Project/Assets/Second.shader": second, "Project/Assets/Lib.hlsl": LIB };
  const at = editor(testProject(t, files), true);
  at.open("Assets/Lib.hlsl", LIB);
  at.open("Assets/Second.shader", second);
  at.open("Assets/Main.shader", alone);
  await at.sent();
  assert.deepEqual(codes(at.diagnostics("Assets/Lib.hlsl")), [], "in Second's pass, which defines SCALE");

  // Main now includes the header without SCALE, and its path sorts first, so it hosts the header.
  at.edit("Assets/Main.shader", MAIN_SHADER.replace("#define SCALE 2", ""));
  assert.deepEqual(await at.sent(), ["Assets/Lib.hlsl", "Assets/Main.shader"]);
  assert.deepEqual(codes(at.diagnostics("Assets/Lib.hlsl")), ["HLSL_UNRESOLVED 1:36"]);
});

test("each pass has the number of variants its pragmas allow, by stage", async (t) => {
  const pass = (...lines: string[]) => ["Pass {", "HLSLPROGRAM", "#pragma vertex v", "#pragma fragment f", ...lines, "void v() {}", "void f() {}", "ENDHLSL", "}"];
  const shader = ['Shader "Test/Count" { SubShader {', ...pass("#pragma multi_compile _ _A _B", "#pragma shader_feature_fragment _ _C", "#pragma dynamic_branch _ _D"),
    ...pass("#pragma multi_compile_fwdbase"), "} }"].join("\n");
  const at = editor(testProject(t, { "Project/Assets/Count.shader": shader }), true);
  at.open("Assets/Count.shader", shader);
  await at.sent();
  const stages = (vertex: string, fragment: string) => [{ stage: "vertex", count: vertex }, { stage: "fragment", count: fragment }];
  assert.deepEqual(at.fileView("Assets/Count.shader")!.passes.map(({ line, variants }) => [line, variants]),
    [[1, { stages: stages("3", "6"), partial: false }], [12, { stages: stages("1", "1"), partial: true }]]);
});

test("the name of a keyword that is off is dimmed where a directive tests it", async (t) => {
  const shader = [
    'Shader "Test/Keywords" { SubShader { Pass {',
    "HLSLPROGRAM",
    "#pragma multi_compile _ _FIRST",
    "#pragma shader_feature _SECOND",
    "#if defined(_FIRST)",
    "float a;",
    "#elif defined(_SECOND)",
    "float b;",
    "#endif",
    "ENDHLSL",
    "} } }",
  ].join("\n");
  const at = editor(testProject(t, { "Project/Assets/Keywords.shader": shader }), true);
  at.open("Assets/Keywords.shader", shader);
  await at.sent();
  const { inactiveLines, disabledNames, passes, keywords } = at.fileView("Assets/Keywords.shader")!;
  assert.deepEqual(inactiveLines, [[5, 7]]);
  assert.deepEqual(passes, [{ line: 0, label: "Pass 0", variants: null }]);
  assert.deepEqual(keywords?.names.map(({ name, range }) => [name, range.start.line]), [["_FIRST", 2], ["_SECOND", 3], ["_FIRST", 4], ["_SECOND", 6]]);
  // `_SECOND` is on a skipped line, which is dimmed whole.
  assert.deepEqual(disabledNames, [{ start: { line: 4, character: 12 }, end: { line: 4, character: 18 } }]);
});

test("native ray tracing and unified compute sources are analyzed", async (t) => {
  const text = "float x = UNKNOWN;";
  const files = Object.fromEntries(["Trace.raytrace", "Unified.urtshader", "Effect.fx"].map((name) => [`Project/Assets/${name}`, text]));
  const at = editor(testProject(t, files), true);
  for (const name of ["Trace.raytrace", "Unified.urtshader", "Effect.fx"]) at.open(`Assets/${name}`, text);
  assert.equal((await at.sent()).length, 3);
  assert.deepEqual(at.diagnostics("Assets/Effect.fx"), []);
  assert.ok(at.diagnostics("Assets/Trace.raytrace")?.some(({ code }) => code === "HLSL_UNRESOLVED"));
  assert.ok(at.diagnostics("Assets/Unified.urtshader")?.some(({ code }) => code === "URT_RAYGEN_HEADER"));
});

test("a name with no declaration is reported as the setting says", async (t) => {
  const NAMED = 'Shader "Test/Named" { SubShader { Pass {\nHLSLPROGRAM\nfloat Read() { return MISSING; }\nENDHLSL\n} } }';
  for (const [setting, severity] of [["error", DiagnosticSeverity.Error], ["hint", DiagnosticSeverity.Hint], ["off", undefined]] as const) {
    const at = editor(testProject(t, { "Project/Assets/Named.shader": NAMED }), true, setting);
    at.open("Assets/Named.shader", NAMED);
    await at.sent();
    assert.deepEqual(at.diagnostics("Assets/Named.shader")!.map((d) => [d.code, d.severity]), severity ? [["HLSL_UNRESOLVED", severity]] : [], setting);
  }
});

test("a client that does not draw inactive code gets it as Unnecessary hints", async (t) => {
  const at = editor(testProject(t, { "Project/Assets/Other.hlsl": OTHER, "Project/Assets/Disk.hlsl": "#define DISK 1" }), false);
  at.open("Assets/Other.hlsl", OTHER);
  await at.sent();
  assert.equal(at.fileView("Assets/Other.hlsl"), undefined);
  const [hint, ...others] = at.diagnostics("Assets/Other.hlsl")!;
  assert.deepEqual(others, []);
  assert.deepEqual(hint.range, { start: { line: 1, character: 0 }, end: { line: 1, character: 8 } });
  assert.equal(hint.severity, DiagnosticSeverity.Hint);
  assert.deepEqual(hint.tags, [DiagnosticTag.Unnecessary]);
});

test("files Unity keeps have their inactive code but no diagnostics", async (t) => {
  const broken = ["#if defined(NEVER)", "float a;", "#endif", "Surface p;"].join("\n");
  const packages = (readOnly: boolean): UnityProject["packages"] => [
    { name: "com.example.kept", version: "1.0.0", source: readOnly ? "registry" : "local", path: "", readOnly },
  ];
  for (const readOnly of [false, true]) {
    const files = { "Project/Library/PackageCache/com.example.kept/Broken.hlsl": broken };
    const kept = testProject(t, files, packages(readOnly));
    kept.packages![0].path = path.join(kept.root, "Library", "PackageCache", "com.example.kept");
    const at = editor(kept, true);
    const uri = pathToFileURL(path.join(kept.packages![0].path, "Broken.hlsl")).href;
    const fileId = path.relative(kept.root, fileURLToPath(uri)).split(path.sep).join("/");
    at.open(fileId, broken);
    await at.sent();
    assert.deepEqual(codes(at.diagnostics(fileId)), readOnly ? [] : ["HLSL_UNKNOWN_TYPE 4:1"]);
    assert.deepEqual(at.fileView(fileId)?.inactiveLines, [[1, 1]]);
  }
});

test("Unity's URP shaders, open as files of a package the user edits, have no errors", async (t) => {
  const repository = path.resolve(fileURLToPath(import.meta.url), "../../../..");
  const packages = ["com.unity.render-pipelines.universal", "com.unity.render-pipelines.core"].map((name) => ({
    name,
    version: `file:${name}`,
    source: "local",
    path: path.join(repository, "Packages", name),
    readOnly: false,
  }));
  const urp = testProject(t, {}, packages);
  const at = editor(urp, true);
  const opened = ["Shaders/Lit.shader", "ShaderLibrary/Lighting.hlsl"].map((file) => path.join(packages[0].path, ...file.split("/")));
  for (const file of opened) at.open(file, fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  assert.equal((await at.sent()).length, 2);
  for (const file of opened) {
    const errors = at.diagnostics(file)!.filter((d) => d.severity === DiagnosticSeverity.Error);
    assert.deepEqual(codes(errors), [], file);
  }
  assert.ok(at.fileView(opened[1])!.inactiveLines.length > 0, "the header is analyzed: some of its branches are off");
});

test("a header reports a name it does not know as an error only in a shader that includes it", async (t) => {
  const header = "Varyings Pack(float2 uv);\nfloat Read() { return MISSING; }";
  const shader = 'Shader "Test/Main" { SubShader { Pass {\nHLSLPROGRAM\n#include "Alone.hlsl"\nENDHLSL\n} } }';
  for (const unresolved of ["warning", "hint"] as const) {
    const at = editor(testProject(t, { "Project/Assets/Alone.hlsl": header }), true, unresolved);
    const named = unresolved === "hint" ? DiagnosticSeverity.Hint : DiagnosticSeverity.Warning;
    const severities = async () => {
      await at.sent();
      return Object.fromEntries(at.diagnostics("Assets/Alone.hlsl")!.map(({ code, severity }) => [code, severity]));
    };
    at.open("Assets/Alone.hlsl", header);
    assert.deepEqual(await severities(), { HLSL_UNKNOWN_TYPE: DiagnosticSeverity.Warning, HLSL_UNRESOLVED: named });
    at.open("Assets/Main.shader", shader);
    assert.deepEqual(await severities(), { HLSL_UNKNOWN_TYPE: DiagnosticSeverity.Error, HLSL_UNRESOLVED: named });
  }
});

test("the code of a Shader Graph can be closed while a file is open", async (t) => {
  const shown = editor(testProject(t, { "Assets/Shaders/Main.shader": MAIN_SHADER, "Assets/Shaders/Lib.hlsl": LIB }), true);
  shown.open("Assets/Shaders/Lib.hlsl", LIB);
  await shown.sent();
  shown.closeGraph("Assets/Ripple.shadergraph");
  await shown.sent();
});
