import assert from "node:assert/strict";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { Diagnostic } from "vscode-languageserver/node";
import { TextDocument } from "vscode-languageserver-textdocument";
import { DocumentViews } from "../src/document-views";
import { runIndexJob } from "../src/indexing/index-job";
import { searchIndex } from "../src/indexing/index-search";
import { IndexWorker } from "../src/indexing/index-worker-client";
import type { VariantQuery } from "../src/indexing/variant-check";
import { ProjectAnalyses } from "../src/project/project-analyses";
import type { UnityAnswer, UnityVariantRequest } from "../src/project/unity-bridge";
import type { UnityProject, VariantCheck } from "../src/protocol";
import { VariantChecks, type VariantSetting } from "../src/variant-checks";
import type { CompiledMessage } from "../src/unity-messages";
import { testProject, writeFile } from "./fixture-tree";

const SHADER = "Assets/Two.shader";
const HEADER = "Assets/Two.hlsl";
const GUID = "a".repeat(32);

const shader = (body: string, name = "Two") => [
  `Shader "Test/${name}" { SubShader {`,
  'Pass { Name "Main"',
  "HLSLPROGRAM",
  "#pragma shader_feature _A",
  "#pragma shader_feature _B",
  "#pragma shader_feature _C",
  '#include "Two.hlsl"',
  body,
  "ENDHLSL",
  "} } }",
].join("\n");
const BOTH = "#if defined(_A) && defined(_B)\nfloat both() { return Missing(1); }\n#endif";

function material(name: string, guid: string, shaderGuid: string, keywords: string[]): Record<string, string> {
  return {
    [`Project/Assets/${name}.mat.meta`]: "guid: " + guid,
    [`Project/Assets/${name}.mat`]: ["%YAML 1.1", "--- !u!21 &2100000", "Material:", "  m_Name: " + name,
      `  m_Shader: {fileID: 4800000, guid: ${shaderGuid}, type: 3}`, "  m_Parent: {fileID: 0}",
      ...(keywords.length ? ["  m_ValidKeywords:", ...keywords.map((keyword) => "  - " + keyword)] : ["  m_ValidKeywords: []"]),
      "  m_InvalidKeywords: []", ""].join("\n"),
  };
}

const projectFiles = (body = BOTH) => ({
  "Project/Assets/Two.hlsl.meta": "guid: " + "e".repeat(32),
  "Project/Assets/Two.hlsl": "float helper() { return 1; }\n",
  "Project/Assets/Two.shader.meta": "guid: " + GUID,
  "Project/Assets/Two.shader": shader(body),
  ...material("Plain", "b".repeat(32), GUID, []),
  ...material("Both", "c".repeat(32), GUID, ["_A", "_B"]),
});

/** An editor over a project with its index: what a save publishes and tells. */
async function editor(t: TestContext, project: UnityProject, setting: VariantSetting = "onSave") {
  const open = new Map<string, TextDocument>();
  const published = new Map<string, Diagnostic[]>();
  const states: VariantCheck[] = [];
  const log: string[] = [];
  const during: { checking?: () => void } = {};
  const said: CompiledMessage[] = [];
  const unsaved: string[] = [];
  const analyses = new ProjectAnalyses<unknown>([project], process.platform, undefined, {
    runner: new IndexWorker(fileURLToPath(new URL("../src/indexing/index-worker.ts", import.meta.url))),
    status: ({ state }, previous) => { if (state !== previous) checks.indexChanged(); },
  });
  const checks = new VariantChecks(async () => analyses, {
    found: (uris) => void views.foundElsewhere(uris),
    status: (check) => {
      states.push(check);
      if (check.state !== "checking") return;
      during.checking?.();
      during.checking = undefined;
    },
    log: (line) => log.push(line), error: (message) => assert.fail(message),
  }, { delayMs: 0, setting: async () => setting, unity: () => said, unsaved: () => unsaved });
  const views = new DocumentViews(async () => analyses, { get: (uri) => open.get(uri), all: () => [...open.values()] }, {
    diagnostics: ({ uri, diagnostics }) => published.set(uri, diagnostics), fileView: () => undefined,
    refresh: () => undefined, error: (message) => assert.fail(message),
  }, { fileView: true, delayMs: 0, unresolved: async () => "error", variants: (...args) => checks.diagnostics(...args) });
  t.after(() => { checks.dispose(); analyses.dispose(); });
  const uriOf = (fileId: string) => pathToFileURL(path.join(project.root, fileId)).href;
  const write = (fileId: string, text: string) => {
    const uri = uriOf(fileId);
    const known = open.get(uri);
    open.set(uri, TextDocument.create(uri, "hlsl", (known?.version ?? 0) + 1, text));
    analyses.setDocument(uri, text, open.get(uri)!.version);
    views.changed(uri, !known);
    if (known) checks.edited(uri);
  };
  analyses.startIndexing();
  return {
    checks, states, log, during, said, unsaved, write, analyses, uriOf,
    save: (fileId: string) => {
      writeFile(path.join(project.root, fileId), open.get(uriOf(fileId))!.getText());
      checks.saved(uriOf(fileId));
    },
    close: (fileId: string) => {
      const uri = uriOf(fileId);
      open.delete(uri);
      analyses.closeDocument(uri);
      views.closed(uri);
      checks.closed(uri, false);
    },
    /** Waits for the state of a check, then for what follows it to be sent. */
    async until(state: VariantCheck["state"]): Promise<VariantCheck> {
      for (;;) {
        const at = states.findIndex((check) => check.state === state);
        if (at >= 0) {
          await checks.settled();
          await views.settled();
          return states.splice(0, at + 1).at(-1)!;
        }
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
    },
    async settled() {
      await views.settled();
      await checks.settled();
    },
    messages: (fileId: string) => (published.get(uriOf(fileId)) ?? []).map(({ message }) => message),
    diagnostics: (fileId: string) => published.get(uriOf(fileId)) ?? [],
  };
}

test("a save finds the error only a material with two keywords compiles, until it is fixed", { timeout: 60_000 }, async (t) => {
  const project = testProject(t, projectFiles());
  const ide = await editor(t, project);
  ide.write(SHADER, shader(BOTH));
  await ide.settled();
  assert.deepEqual(ide.messages(SHADER), []);
  ide.save(SHADER);
  const done = await ide.until("done");
  assert.equal(done.platform, project.rendering.platform.id);
  assert.equal(done.problems, 1);
  // Shown and Plain.mat and a new material are the same combination; then Both.mat, and one keyword each.
  assert.deepEqual(done.count, { checked: 5, total: 5, passes: 1, totalPasses: 1, limit: null, materials: { known: 2, unknown: 0, complete: true } });
  const [found, ...others] = ide.diagnostics(SHADER);
  assert.deepEqual(others, []);
  assert.equal(found.message, "'Missing' is not declared in this unit. Seen with _A, _B, as in Assets/Both.mat.");
  assert.equal(found.range.start.line, 8);
  assert.deepEqual(found.relatedInformation?.map(({ location, message }) => [location.uri === ide.uriOf(SHADER), location.range.start.line, message]), [
    [true, 3, "_A is declared here."], [true, 4, "_B is declared here."], [true, 1, "The pass Main (Assets/Two.shader) is here."]]);
  assert.match(ide.log.join("\n"), /5 keyword combinations checked, passes: 1[^]*Assets\/Both\.mat \[_A _B\]/);

  // The same text is not checked again.
  ide.states.length = 0;
  ide.save(SHADER);
  await ide.settled();
  assert.deepEqual(ide.states, []);

  ide.write(SHADER, shader(BOTH.replace("Missing(1)", "helper()")));
  assert.equal((await ide.until("cleared")).count, null);
  assert.deepEqual(ide.messages(SHADER), []);
  ide.save(SHADER);
  assert.equal((await ide.until("done")).problems, 0);
  assert.deepEqual(ide.messages(SHADER), []);
});

test("a saved header is checked in every pass that includes it, and its hosts' problems are shown where they are", { timeout: 60_000 }, async (t) => {
  const project = testProject(t, {
    ...projectFiles("#if defined(_C)\nfloat third() { return helper(); }\n#endif"),
    "Project/Assets/Other.shader.meta": "guid: " + "d".repeat(32),
    "Project/Assets/Other.shader": shader("float used() { return helper(); }", "Other"),
  });
  const ide = await editor(t, project);
  ide.write(HEADER, "float renamed() { return 1; }\n");
  ide.save(HEADER);
  const done = await ide.until("done");
  assert.deepEqual([done.count?.totalPasses, done.problems], [2, 2]);
  assert.deepEqual(ide.messages(SHADER), ["'helper' is not declared in this unit. Seen with _C."]);
  assert.deepEqual(ide.messages("Assets/Other.shader"), ["'helper' is not declared in this unit. Seen in the pass Main (Assets/Other.shader)."]);

  // The view of an opened shader has its own, once.
  ide.write("Assets/Other.shader", shader("float used() { return helper(); }", "Other"));
  await ide.settled();
  assert.deepEqual(ide.messages("Assets/Other.shader"), ["'helper' is not declared in this unit."]);
  ide.close(HEADER);
  await ide.settled();
  assert.deepEqual(ide.messages(SHADER), []);
});

test("an edit during a check stops it, and only the last save's result stays", { timeout: 60_000 }, async (t) => {
  const project = testProject(t, projectFiles());
  const ide = await editor(t, project);
  ide.write(SHADER, shader(BOTH));
  ide.during.checking = () => ide.write(SHADER, shader(BOTH.replace("Missing", "Changed")));
  ide.save(SHADER);
  await ide.until("stopped");
  assert.deepEqual(ide.messages(SHADER), []);
  ide.save(SHADER);
  ide.save(SHADER);
  await ide.until("done");
  assert.deepEqual(ide.messages(SHADER), ["'Changed' is not declared in this unit. Seen with _A, _B, as in Assets/Both.mat."]);

  // Another file the check reads makes it out of date as well.
  ide.write(HEADER, "float Changed(float x) { return x; }\n");
  await ide.settled();
  ide.write(HEADER, "float Changed(float y) { return y; }\n");
  await ide.until("cleared");
  assert.deepEqual(ide.messages(SHADER), []);
});

test("the setting turns the checks off or starts them after an edit, and a project without an index says so", { timeout: 60_000 }, async (t) => {
  const project = testProject(t, projectFiles());
  const off = await editor(t, project, "off");
  off.write(SHADER, shader(BOTH));
  off.save(SHADER);
  await off.settled();
  assert.deepEqual(off.states, []);

  const background = await editor(t, project, "background");
  background.write(SHADER, shader(BOTH));
  background.write(SHADER, shader(BOTH + "\n"));
  assert.equal((await background.until("done")).problems, 1);

  const unindexed = await editor(t, { ...project, indexEnabled: false });
  unindexed.write(SHADER, shader(BOTH));
  unindexed.save(SHADER);
  await unindexed.until("noIndex");
  assert.deepEqual(unindexed.messages(SHADER), []);
});

test("a check out of budget says what it left out, and goes on from there", { timeout: 60_000 }, async (t) => {
  const project = testProject(t, projectFiles());
  const index = await runIndexJob({ project, platform: process.platform, openDocuments: new Map() }, null, () => true);
  assert.ok(index);
  const [platform] = project.rendering.keywords;
  const none = { shown: [platform], initial: [platform], environment: [platform] };
  const check = async (query: Partial<VariantQuery>) => {
    const answer = await searchIndex(index, project, process.platform, { kind: "variants", fileId: SHADER, hosts: [], samples: true,
      tokens: new Map([[SHADER, none]]), openDocuments: new Map([[SHADER, shader(BOTH)]]), ...query }, () => true);
    assert.ok(answer.kind === "variants" && answer.report);
    return answer.report;
  };
  const first = await check({ budget: { analyses: 2 } });
  assert.deepEqual([first.checked, first.total, first.limit], [2, 5, "analyses"]);
  const [pass] = first.checkedPasses;
  assert.deepEqual(pass.combinations.map(({ source, materials, keywords, problems }) => [source, materials, keywords, problems]),
    [["shown", ["Assets/Plain.mat"], [], []], ["material", ["Assets/Both.mat"], ["_A", "_B"], [0]]]);
  assert.deepEqual([pass.skipped, pass.observed, first.problems.length], [3, 2, 1]);
  assert.equal(first.findings.length, 1);
  const second = await check({ budget: { analyses: 2 } });
  assert.deepEqual([second.checked, second.total], [4, 5]);
  assert.deepEqual([(await check({ budget: { ms: 0 } })).limit, (await check({})).limit], ["time", null]);
  // Another text is analyzed again.
  assert.equal((await check({ budget: { analyses: 1 }, openDocuments: new Map([[SHADER, shader("")]]) })).checked, 1);
});

test("a report tells the numbers of each pass and which combination has a problem, until a change", { timeout: 60_000 }, async (t) => {
  const text = shader(BOTH).replace("HLSLPROGRAM", "HLSLPROGRAM\n#pragma vertex v\n#pragma fragment f\n#pragma multi_compile_fragment _ _M _N\n#pragma multi_compile_fwdbase")
    .replace("ENDHLSL", "void v() {}\nvoid f() {}\nENDHLSL");
  // Two materials with the same keywords, and one whose parent is not there.
  const lost = Object.fromEntries(Object.entries(material("Lost", "f".repeat(32), GUID, ["_C"]))
    .map(([file, content]) => [file, content.replace("m_Parent: {fileID: 0}", `m_Parent: {fileID: 2100000, guid: ${"9".repeat(32)}, type: 2}`)]));
  const project = testProject(t, { ...projectFiles(), ...material("Copy", "d".repeat(32), GUID, ["_B", "_A"]), ...lost });
  const ide = await editor(t, project, "off");
  ide.write(SHADER, text);
  await ide.settled();
  assert.equal(ide.checks.report(ide.uriOf(SHADER), "warning"), null);
  // Asking for it checks the file even when the setting does not.
  ide.checks.request(ide.uriOf(SHADER));
  const { report: id } = await ide.until("done");
  const report = ide.checks.report(ide.uriOf(SHADER), "warning")!;
  assert.deepEqual([report.id, report.done, report.fileId, report.count.materials], [id, true, SHADER, { known: 3, unknown: 1, complete: true }]);
  const [pass] = report.passes;
  assert.deepEqual(pass.stages, [{ stage: "vertex", declared: "8", estimate: "2" }, { stage: "fragment", declared: "24", estimate: "6" }]);
  assert.deepEqual([pass.observed, pass.uncounted, pass.line], [2, ["multi_compile_fwdbase"], 1]);
  const both = pass.combinations.find(({ keywords }) => keywords.join() === "_A,_B")!;
  assert.deepEqual([both.source, both.materialCount, [...both.materials].sort()], ["material", 2, ["Assets/Both.mat", "Assets/Copy.mat"]]);
  assert.deepEqual(both.problems.map((at) => report.problems[at]).map(({ fileId, code, line }) => [fileId, code, text.split("\n")[line].includes("Missing(1)")]),
    [[SHADER, "HLSL_UNRESOLVED", true]]);
  assert.deepEqual(pass.combinations.filter(({ problems }) => problems.length).length, 1);
  assert.deepEqual(ide.diagnostics(SHADER).map(({ data }) => data), [{ variantOf: ide.uriOf(SHADER), shader: SHADER, pass: pass.pass, keywords: ["_A", "_B"] }]);
  // The setting for unresolved names holds for the report too.
  assert.deepEqual(ide.checks.report(ide.uriOf(SHADER), "off")!.passes[0].combinations.flatMap(({ problems }) => problems), []);

  // What Unity says comes with the same result, whose numbers it leaves alone.
  assert.deepEqual(pass.unity, []);
  ide.said.push({ fileId: SHADER, uri: ide.uriOf(SHADER), range: { start: { line: 9, character: 0 }, end: { line: 9, character: 1 } }, message: {
    shader: SHADER, file: SHADER, line: 10, severity: "Error", message: "wrong", platforms: ["D3D12"],
    variants: ["Compiling Subshader: 0, Pass: Main, Fragment program with _A _B", "Compiling Subshader: 0, Pass: Else, Fragment program with _A _B"],
  } });
  ide.states.length = 0;
  ide.checks.unityChanged();
  assert.deepEqual(ide.states.map(({ state, report: told }) => [state, told]), [["done", id]]);
  const told = ide.checks.report(ide.uriOf(SHADER), "warning")!;
  assert.deepEqual(told.passes[0].unity.map(({ message, variants }) => [message, variants]),
    [["wrong", [{ stage: "Fragment", keywords: ["_A", "_B"], combination: pass.combinations.indexOf(both) }]]]);
  assert.deepEqual([told.count, told.problems], [report.count, report.problems]);

  // So does what a build kept.
  assert.deepEqual([report.build, pass.built], [null, []]);
  const variantName = "Main (ScriptableRenderPipeline) (SubShader: 0) (ShaderType: Vertex)";
  writeFile(path.join(project.root, "Temp", "shader-stripping.json"),
    JSON.stringify({ shaders: [{ name: "Test/Two", pipelines: [{ variants: [{ variantName, inputVariants: 8, outputVariants: 2 }] }] }] }));
  const built = ide.checks.report(ide.uriOf(SHADER), "warning")!;
  assert.deepEqual([built.build?.readable, built.build?.changed, built.passes[0].built], [true, false, [{ stage: "vertex", before: 8, after: 2 }]]);
  assert.deepEqual(built.passes[0].stages, pass.stages);
  ide.states.length = 0;

  ide.write(SHADER, shader(""));
  await ide.until("cleared");
  assert.equal(ide.checks.report(ide.uriOf(SHADER), "warning"), null);
  ide.checks.request(ide.uriOf(SHADER));
  assert.notEqual((await ide.until("done")).report, id);
});

test("Unity compiles a checked combination when asked, and what it made goes with the result", { timeout: 60_000 }, async (t) => {
  const text = shader(BOTH).replace("HLSLPROGRAM", "HLSLPROGRAM\n#pragma vertex v\n#pragma fragment f").replace("ENDHLSL", "void v() {}\nvoid f() {}\nENDHLSL");
  const project = testProject(t, projectFiles());
  const ide = await editor(t, project);
  const uri = ide.uriOf(SHADER);
  ide.write(SHADER, text);
  ide.save(SHADER);
  const id = (await ide.until("done")).report!;
  const report = () => ide.checks.report(uri, "warning");
  const [{ combinations, compilable }] = report()!.passes;
  assert.deepEqual([compilable, combinations.map(({ compiled }) => compiled)], [true, combinations.map(() => null)]);
  const combination = combinations.findIndex(({ keywords }) => keywords.join() === "_A,_B");
  const asked: UnityVariantRequest[] = [];
  const said = { shader: SHADER, file: SHADER, line: 9, severity: "Error", message: "undeclared", variants: [], platforms: [] };
  const answers: Record<string, unknown>[] = [
    { success: false, size: 0, constantBuffers: [], bindings: [{ kind: "Buffer", name: "_Data", slot: 1, sampler: -1, writable: true }], messages: [said] },
    // As on Vulkan, whose compiler takes both stages with the first one.
    { success: true, size: 0, constantBuffers: [], bindings: [], messages: [] },
  ];
  const compile = (of: number, answer: (at: number) => UnityAnswer) => ide.checks.compile({ uri, report: of, pass: 0, combination }, async (_root, stage) => answer(asked.push(stage) - 1));

  // A refusal, and a report that is no longer the last, change nothing.
  assert.equal(await compile(id, () => ({ content: null, error: "unread" })), "unread");
  asked.length = 0;
  assert.equal(await compile(id - 1, () => assert.fail()), null);
  ide.states.length = 0;
  assert.equal(await compile(id, (at) => ({ content: answers[at], error: null })), null);
  assert.deepEqual(asked.map(({ asset, subShader, pass, passName, stage, keywords }) => [asset, subShader, pass, passName, stage, keywords.join()]),
    [[SHADER, 0, 0, "Main", "vertex", "_A,_B"], [SHADER, 0, 0, "Main", "fragment", "_A,_B"]]);
  assert.deepEqual(ide.states.map(({ state, report: told }) => [state, told]), [["done", id]]);
  assert.deepEqual(report()!.passes[0].combinations[combination].compiled, [{
    stages: ["vertex", "fragment"], success: false, size: 0, constantBuffers: [], bindings: [{ kind: "Buffer", name: "_Data", slot: 1, sampler: null, writable: true }],
    messages: [{ fileId: SHADER, uri, line: 8, severity: "error", message: "undeclared" }],
  }]);

  ide.unsaved.push(ide.uriOf("Assets/Else.hlsl"));
  assert.equal(await compile(id, () => ({ content: null, error: "closed" })), "closed");
  ide.unsaved.push(uri);
  assert.equal(await compile(id, () => assert.fail()), "unsaved");
  ide.unsaved.length = 0;
  // The answer is about a text that is no longer there.
  assert.equal(await compile(id, () => {
    ide.write(SHADER, `${text}\n`);
    return { content: answers[1], error: null };
  }), null);
  assert.equal(report(), null);
});

test("changes that come before a check has chosen its document break nothing", { timeout: 60_000 }, async (t) => {
  const project = testProject(t, projectFiles());
  const ide = await editor(t, project);
  ide.write(SHADER, shader(BOTH));
  await ide.analyses.projectIndex(project.root);
  ide.save(SHADER);
  ide.checks.diskChanged(ide.uriOf(HEADER));
  ide.checks.contextChanged(null);
  ide.checks.edited("untitled:Untitled-1.shader");
  assert.equal((await ide.until("done")).problems, 1);

  // One that comes later stops the check, and one on disk starts it again.
  ide.write(SHADER, shader(BOTH + "\n"));
  ide.during.checking = () => ide.checks.diskChanged(ide.uriOf(HEADER));
  ide.save(SHADER);
  await ide.until("stopped");
  assert.equal((await ide.until("done")).problems, 1);
});

test("a change while a check finds the document's context does not lose the check", { timeout: 60_000 }, async (t) => {
  const project = testProject(t, projectFiles());
  const ide = await editor(t, project);
  ide.write(SHADER, shader(BOTH));
  await ide.analyses.projectIndex(project.root);
  const uri = ide.uriOf(SHADER);
  const find = ide.analyses.documentContext.bind(ide.analyses);
  // As when the index is ready and with it the new keywords of a previewed material.
  t.mock.method(ide.analyses, "documentContext", async (...args: Parameters<typeof find>) => {
    const context = await find(...args);
    ide.checks.contextChanged([uri]);
    return context;
  }, { times: 1 });
  ide.checks.saved(uri);
  await ide.settled();
  assert.equal(ide.states.at(-1)?.state, "done");
});
