// Where the messages of Unity's shader compiler are shown, and until when.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DiagnosticSeverity, type Diagnostic } from "vscode-languageserver/node";
import { ProjectFiles } from "../src/project/project-files";
import type { CompileMessage, CompileMessages } from "../src/project/unity-bridge";
import { messagesOfPass, UnityMessages } from "../src/unity-messages";
import { testProject, writeFile } from "./fixture-tree";

const HEADER = ["float Shared;", "float Bad()", "{", "    return missing;", "}", ""];
const SHADER = 'Shader "S"\n{\n}\n';
const DETAILS = "Compiling Subshader: 0, Pass: Lit, Fragment program with _A";

function compiler(t: TestContext) {
  const project = testProject(t, { "Project/Assets/Bad.hlsl": HEADER.join("\r\n"), "Project/Assets/S.shader": SHADER });
  const files = new ProjectFiles(project, process.platform);
  const changed: string[][] = [];
  const log: string[] = [];
  let says: CompileMessages | null = null;
  const messages = new UnityMessages(process.platform, () => says, { changed: (uris) => changed.push(uris), log: (line) => log.push(line) });
  const file = (id: string) => path.join(project.root, id);
  const uri = (id: string) => pathToFileURL(file(id)).href;
  const hash = (id: string) => createHash("sha256").update(fs.readFileSync(file(id))).digest("hex");
  const sources = ["Assets/Bad.hlsl", "Assets/S.shader"].map((id) => ({ file: id, sha256: hash(id) }));
  const told = (...list: Partial<CompileMessage>[]) => ({
    sources,
    messages: list.map((message): CompileMessage => ({
      shader: "Assets/S.shader", file: "Assets/Bad.hlsl", line: 4, severity: "Error", message: "undeclared identifier 'missing'", variants: [DETAILS], platforms: ["D3D12"], ...message,
    })),
  });
  const compiled = { root: project.root, files };
  const say = (now: CompileMessages | null) => {
    says = now;
    return messages.update(compiled);
  };
  const tell = (...list: Partial<CompileMessage>[]) => say(told(...list));
  const shown = (id: string, text: string | null = null, own: Diagnostic[] = []) => messages.merged(uri(id), own, text);
  return { project, compiled, messages, changed, log, file, uri, say, tell, shown };
}

test("a message is shown at the name it quotes, once for all shaders that have it", async (t) => {
  const { changed, uri, tell, shown } = compiler(t);
  await tell({}, { shader: "Assets/Other.shader", variants: [], platforms: [] });
  assert.deepEqual(changed, [[uri("Assets/Bad.hlsl")]]);
  assert.deepEqual(shown("Assets/Bad.hlsl"), [{
    range: { start: { line: 3, character: 11 }, end: { line: 3, character: 18 } },
    severity: DiagnosticSeverity.Error,
    source: "unity",
    message: `undeclared identifier 'missing'\nAssets/S.shader ${DETAILS} (D3D12)\nAssets/Other.shader`,
  }]);
  assert.deepEqual(shown("Assets/S.shader"), []);
  // The same told again changes nothing.
  await tell({}, { shader: "Assets/Other.shader", variants: [], platforms: [] });
  assert.equal(changed.length, 1);
});

test("a message moves with its line while the document is edited, and goes with it", async (t) => {
  const { tell, shown } = compiler(t);
  await tell({});
  const line = (lines: string[]) => shown("Assets/Bad.hlsl", lines.join("\n"))[0]?.range.start.line;
  assert.equal(line(HEADER), 3);
  assert.equal(line(["// one", "// two", ...HEADER]), 5);
  assert.equal(line([...HEADER, "float after;"]), 3);
  assert.equal(line(HEADER.map((text) => text.replace("missing", "Shared"))), undefined);
});

test("a file saved since it was compiled has no messages until Unity compiles it again", async (t) => {
  const { compiled, messages, file, uri, tell, changed, shown } = compiler(t);
  await tell({});
  writeFile(file("Assets/Bad.hlsl"), HEADER.join("\n").replace("missing", "Shared"));
  await messages.fileChanged([compiled], file("Assets/Else.hlsl"));
  assert.equal(shown("Assets/Bad.hlsl").length, 1);
  await messages.fileChanged([compiled], file("Assets/Bad.hlsl"));
  assert.deepEqual(shown("Assets/Bad.hlsl"), []);
  assert.deepEqual(changed.at(-1), [uri("Assets/Bad.hlsl")]);
});

test("the messages go with the editor, and with their project", async (t) => {
  const { compiled, messages, uri, changed, say, tell, shown } = compiler(t);
  await tell({});
  await say(null);
  assert.deepEqual(shown("Assets/Bad.hlsl"), []);
  assert.deepEqual(changed, [[uri("Assets/Bad.hlsl")], [uri("Assets/Bad.hlsl")]]);
  await tell({});
  await messages.follow([compiled]);
  assert.equal(shown("Assets/Bad.hlsl").length, 1);
  await messages.follow([]);
  assert.deepEqual(shown("Assets/Bad.hlsl"), []);
});

test("a message is one of a checked pass when Unity names the pass, with the combination its stage has", async (t) => {
  const { project, messages, tell } = compiler(t);
  const variant = (pass: string, stage: string, keywords: string) => `Compiling Subshader: 1, Pass: ${pass}, ${stage} program with ${keywords}`;
  await tell(
    { variants: [variant("Lit pass", "Vertex", "_A"), variant("Lit pass", "Fragment", "_A _F"), variant("Lit pass", "Fragment", "<no keywords>"), variant("Lit pass", "Fragment", "_A INSTANCING_ON")] },
    { message: "'Bad': unnamed", variants: [variant("<Unnamed Pass 2>", "Vertex", "<no keywords>")] },
    { message: "'Bad': of another", shader: "Assets/Other.shader", variants: [variant("Lit pass", "Vertex", "_A")] },
    { message: "'Bad': of no pass", variants: [] },
  );
  const group = (stage: "all" | "fragment", ...options: string[]) => ({ directive: "multi_compile", options, fileId: "Assets/S.shader", line: 1, stage });
  const combination = (...keywords: string[]) => ({ source: "sample" as const, keywords, materials: [], materialCount: 0, problems: [] });
  const pass = {
    shader: "Assets/S.shader", id: { subShader: 1, pass: 0 }, name: "LIT PASS", groups: [group("all", "_", "_A"), group("fragment", "_", "_F")],
    combinations: [combination(), combination("_A"), combination("_A", "_F")],
  };
  const said = messages.compiled(project.root);
  const [found, ...others] = messagesOfPass(pass, said);
  assert.deepEqual(others, []);
  assert.deepEqual([found.fileId, found.line, found.character, found.severity, found.platforms], ["Assets/Bad.hlsl", 3, 11, "error", ["D3D12"]]);
  // The vertex stage is the same with and without the fragment stage's keyword.
  assert.deepEqual(found.variants, [
    { stage: "Vertex", keywords: ["_A"], combination: 1 }, { stage: "Fragment", keywords: ["_A", "_F"], combination: 2 },
    { stage: "Fragment", keywords: [], combination: 0 }, { stage: "Fragment", keywords: ["INSTANCING_ON", "_A"], combination: null },
  ]);
  assert.deepEqual(messagesOfPass({ ...pass, id: { subShader: 1, pass: 2 }, name: null }, said).map(({ message }) => message), ["'Bad': unnamed"]);
  assert.deepEqual(messagesOfPass({ ...pass, id: { subShader: 0, pass: 0 } }, said), []);
});

test("a name the analyzer does not know either is told once", async (t) => {
  const { tell, shown } = compiler(t);
  await tell({}, { message: "'Bad': function must return a value" });
  const own: Diagnostic = {
    range: { start: { line: 3, character: 11 }, end: { line: 3, character: 18 } },
    severity: DiagnosticSeverity.Warning, source: "unity-shader", code: "HLSL_UNRESOLVED", message: "'missing' is not declared in this unit.",
  };
  const merged = shown("Assets/Bad.hlsl", null, [own]);
  assert.deepEqual(merged[0], { ...own, severity: DiagnosticSeverity.Error });
  assert.deepEqual(merged.slice(1).map(({ message, range }) => [String(message).split("\n")[0], range.start.character]), [["'Bad': function must return a value", 4]]);
});

test("a message without a place is logged once", async (t) => {
  const { log, tell, shown } = compiler(t);
  await tell({ file: "UnityCG.cginc", line: 20 }, { file: "Assets/S.shader", line: 0, message: "Couldn't open include file 'No.hlsl'." });
  await tell({ file: "UnityCG.cginc", line: 20 }, { file: "Assets/S.shader", line: 0, message: "Couldn't open include file 'No.hlsl'." }, {});
  assert.deepEqual(log.map((line) => line.split("\n")[0]), [
    "Unity error: UnityCG.cginc(20): undeclared identifier 'missing'", "Unity error: Assets/S.shader(0): Couldn't open include file 'No.hlsl'.",
  ]);
  assert.equal(shown("Assets/Bad.hlsl").length, 1);
});

test("warnings about a package that Unity keeps are left out", async (t) => {
  const folder = path.dirname(fileURLToPath(import.meta.url));
  const packages = [{ name: "com.example.kept", version: "1.0.0", source: "registry" as const, path: folder, readOnly: true }];
  const project = testProject(t, {}, packages);
  const name = path.basename(fileURLToPath(import.meta.url));
  const messages = new UnityMessages(process.platform, () => ({
    sources: [], messages: [{ shader: "Assets/S.shader", file: `Packages/com.example.kept/${name}`, line: 1, severity: "Warning", message: "w", variants: [], platforms: [] }],
  }), { changed: () => undefined, log: (line) => assert.fail(line) });
  await messages.update({ root: project.root, files: new ProjectFiles(project, process.platform) });
  assert.deepEqual(messages.merged(import.meta.url, [], null), []);
});
