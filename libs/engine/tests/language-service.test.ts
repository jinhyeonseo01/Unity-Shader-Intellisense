import { test } from "node:test";
import assert from "node:assert/strict";
import { LanguageService, type LanguageServiceHost } from "../src/language-service/language-service";
import { resolveProfile } from "../src/language-service/profile";
import type { PackageContext } from "../src/unit/package-units";
import { UNITY_GENERATED_FILE_ID } from "../src/unit/unity-pass-unit";

const SHADER = [
  'Shader "Test/Main"',
  "{",
  "    SubShader",
  "    {",
  "        Pass",
  "        {",
  '            Name "Forward"',
  "            HLSLPROGRAM",
  '            #include "Lib.hlsl"',
  "            float4 frag() : SV_Target { return Tint(1); }",
  "            ENDHLSL",
  "        }",
  "    }",
  "}",
].join("\n");

const SHADER_ID = "Assets/Main.shader";
const LIB_ID = "Assets/Lib.hlsl";
const PACKAGE_ID = "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Pkg.hlsl";

function service(packages: Record<string, { text: string; context: PackageContext }> = {}) {
  const fetched: string[] = [];
  const host: LanguageServiceHost = {
    fetchSource: async (fileId) => {
      fetched.push(fileId);
      return packages[fileId]?.text ?? null;
    },
    exists: (fileId) => fileId in packages,
    declarations: () => null,
    packageContext: async (fileId) => packages[fileId]?.context ?? null,
    ready: async () => undefined,
  };
  return { service: new LanguageService(host), fetched };
}

const noProfile = { keywords: [], host: null };
const at = (text: string, line: number, word: string) => ({ line, col: text.split("\n")[line - 1].indexOf(word) + 1 });

test("language service: documents answer through their includes", async () => {
  const { service: ls } = service();
  ls.setDocument(LIB_ID, "float4 Tint(float x) { return x; }", 1);
  ls.setDocument(SHADER_ID, SHADER, 1);
  const found = await ls.definition(SHADER_ID, at(SHADER, 10, "Tint"), noProfile);
  assert.deepEqual(found, [{ fileId: LIB_ID, line: 1, col: 8, length: 4 }]);
  assert.equal((await ls.hover(SHADER_ID, at(SHADER, 10, "Tint"), noProfile))?.title, "float4 Tint(float x)");
  const references = await ls.references(LIB_ID, { line: 1, col: 8 }, noProfile);
  assert.deepEqual(references.locations.map((l) => `${l.fileId}:${l.line}`), [`${LIB_ID}:1`]);
  const rows = await ls.documentSymbols(SHADER_ID, noProfile);
  assert.deepEqual(rows.map((r) => `${r.kind} ${r.name}`), ["subshader SubShader 0", "pass Forward", "function frag"]);
  const completion = await ls.completion(SHADER_ID, { line: 10, col: at(SHADER, 10, "Tint").col + 2 }, noProfile);
  assert.ok(completion.some((c) => c.label === "Tint" && c.kind === "function"));
});

test("language service: a change to an included document reaches the documents including it", async () => {
  const { service: ls } = service();
  ls.setDocument(LIB_ID, "float4 Tint(float x) { return x; }", 1);
  ls.setDocument(SHADER_ID, SHADER, 1);
  const before = await ls.hover(SHADER_ID, at(SHADER, 10, "Tint"), noProfile);
  assert.equal(before?.title, "float4 Tint(float x)");
  ls.setDocument(LIB_ID, "half4 Tint(half x) { return x; }", 2);
  const after = await ls.hover(SHADER_ID, at(SHADER, 10, "Tint"), noProfile);
  assert.equal(after?.title, "half4 Tint(half x)");
  // The same version again is the same document: nothing changes.
  ls.setDocument(LIB_ID, "float Unused;", 2);
  assert.equal((await ls.hover(SHADER_ID, at(SHADER, 10, "Tint"), noProfile))?.title, "half4 Tint(half x)");
  ls.removeDocument(LIB_ID);
  assert.deepEqual(await ls.definition(SHADER_ID, at(SHADER, 10, "Tint"), noProfile), []);
});

test("language service: a host file that changed, appeared or went away is read again", async () => {
  // The project's files on disk, which the test changes between queries.
  const disk = new Map<string, string>();
  const ls = new LanguageService({
    fetchSource: async (fileId) => disk.get(fileId) ?? null,
    exists: (fileId) => disk.has(fileId),
    declarations: () => null,
    packageContext: async () => null,
    ready: async () => undefined,
  });
  ls.setDocument(SHADER_ID, SHADER, 1);
  // A pass also reads the include Unity adds to every program.
  const UNITY_FILE = UNITY_GENERATED_FILE_ID;
  assert.deepEqual(await ls.unitFiles(SHADER_ID, noProfile), { files: [SHADER_ID, UNITY_FILE], unresolved: ["Lib.hlsl"] });

  disk.set(LIB_ID, "float4 Tint(float x) { return x; }");
  ls.hostFileChanged(LIB_ID);
  assert.deepEqual(await ls.unitFiles(SHADER_ID, noProfile), { files: [SHADER_ID, UNITY_FILE, LIB_ID], unresolved: [] });
  assert.deepEqual(await ls.definition(SHADER_ID, at(SHADER, 10, "Tint"), noProfile), [{ fileId: LIB_ID, line: 1, col: 8, length: 4 }]);

  disk.set(LIB_ID, "\nfloat4 Tint(float x) { return x; }");
  ls.hostFileChanged(LIB_ID);
  assert.deepEqual(await ls.definition(SHADER_ID, at(SHADER, 10, "Tint"), noProfile), [{ fileId: LIB_ID, line: 2, col: 8, length: 4 }]);

  // An open document stands over the file until it is closed.
  ls.setDocument(LIB_ID, "float4 Tint(float x) { return x; }", 1);
  ls.hostFileChanged(LIB_ID);
  assert.deepEqual(await ls.definition(SHADER_ID, at(SHADER, 10, "Tint"), noProfile), [{ fileId: LIB_ID, line: 1, col: 8, length: 4 }]);
  ls.removeDocument(LIB_ID);
  assert.deepEqual(await ls.definition(SHADER_ID, at(SHADER, 10, "Tint"), noProfile), [{ fileId: LIB_ID, line: 2, col: 8, length: 4 }]);

  disk.delete(LIB_ID);
  ls.hostFileChanged(LIB_ID);
  assert.deepEqual(await ls.unitFiles(SHADER_ID, noProfile), { files: [SHADER_ID, UNITY_FILE], unresolved: ["Lib.hlsl"] });
});

test("language service: a document's file view carries its diagnostics; a package file's does not", async () => {
  const { service: ls } = service({ [PACKAGE_ID]: { text: "float Missing() { return Nowhere; }", context: { kind: "standalone" } } });
  ls.setDocument(LIB_ID, "float Missing() { return Nowhere; }", 1);
  const document = await ls.fileView(LIB_ID, noProfile);
  assert.deepEqual(document?.diagnostics?.map((d) => [d.code, d.line, d.col]), [["HLSL_UNRESOLVED", 1, 26]]);
  const packageFile = await ls.fileView(PACKAGE_ID, noProfile);
  assert.ok(packageFile && packageFile.tokens.length > 0);
  assert.equal(packageFile?.diagnostics, undefined);
  // A package file the index does not know has no view.
  assert.equal(await ls.fileView("Packages/com.unity.render-pipelines.universal/ShaderLibrary/Unknown.hlsl", noProfile), null);
});

test("language service: a .shader document is its own analysis host", async () => {
  const { service: ls } = service();
  ls.setDocument(LIB_ID, "float4 Tint(float x) { return x; }", 1);
  ls.setDocument(SHADER_ID, SHADER, 1);
  assert.deepEqual(await ls.analysisHost(SHADER_ID, noProfile), {
    indexShader: SHADER_ID, shader: SHADER_ID, choices: [{ subShader: 0, pass: 0, label: "Forward" }],
    auto: { subShader: 0, pass: 0 }, active: { subShader: 0, pass: 0 },
  });
  // A workspace header is analyzed alone, in no host pass.
  assert.equal(await ls.analysisHost(LIB_ID, noProfile), false);
});

test("profile: the index answers only the profile it holds", () => {
  const none = { keywords: [], hostShader: null, hostPass: null };
  const header = { context: { kind: "host", shader: "Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader" } };
  // A document is always analyzed.
  assert.equal(resolveProfile(LIB_ID, none, null).source, "analysis");
  // A package header under no keywords and its own host: the index.
  assert.deepEqual(resolveProfile(PACKAGE_ID, none, header), { keywords: [], host: null, source: "index" });
  // Keywords (sorted, once each) or another host: an analysis.
  assert.deepEqual(resolveProfile(PACKAGE_ID, { ...none, keywords: ["B", "A", "B"] }, header), { keywords: ["A", "B"], host: null, source: "analysis" });
  const otherHost = resolveProfile(PACKAGE_ID, { ...none, hostShader: "Packages/com.unity.render-pipelines.universal/Shaders/SimpleLit.shader" }, header);
  assert.deepEqual([otherHost.source, otherHost.host], ["analysis", { shader: "Packages/com.unity.render-pipelines.universal/Shaders/SimpleLit.shader", pass: null }]);
  // Naming the index's own host shader without a pass is the index's own profile.
  assert.equal(resolveProfile(PACKAGE_ID, { ...none, hostShader: "Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader" }, header).source, "index");
  // A file the index analyzed in no context has only the index.
  assert.equal(resolveProfile(PACKAGE_ID, { ...none, keywords: ["A"] }, { context: null }).source, "index");
  // A .shader's chosen view pass is a host of its own.
  const shader = "Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader";
  const view = resolveProfile(shader, { ...none, hostShader: shader, hostPass: { subShader: 0, pass: 2 } }, { context: { kind: "own-passes" } });
  assert.deepEqual([view.source, view.host], ["analysis", { shader, pass: { subShader: 0, pass: 2 } }]);
});
