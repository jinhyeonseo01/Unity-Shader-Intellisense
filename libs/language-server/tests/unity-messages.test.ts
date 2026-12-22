// Where the messages of Unity's shader compiler are shown, and until when.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DiagnosticSeverity, type Diagnostic } from "vscode-languageserver/node";
import { ProjectFiles } from "../src/project/project-files";
import type { CompileMessage } from "../src/project/unity-bridge";
import { UnityMessages } from "../src/unity-messages";
import { testProject, writeFile } from "./fixture-tree";

const HEADER = ["float Shared;", "float Bad()", "{", "    return missing;", "}", ""];
const SHADER = 'Shader "S"\n{\n}\n';
const DETAILS = "Compiling Subshader: 0, Pass: Lit, Fragment program with _A";

function compiler(t: TestContext) {
  const project = testProject(t, { "Project/Assets/Bad.hlsl": HEADER.join("\r\n"), "Project/Assets/S.shader": SHADER });
  const files = new ProjectFiles(project, process.platform);
  const changed: string[][] = [];
  const log: string[] = [];
  const messages = new UnityMessages(process.platform, { changed: (uris) => changed.push(uris), log: (line) => log.push(line) });
  const file = (id: string) => path.join(project.root, id);
  const uri = (id: string) => pathToFileURL(file(id)).href;
  const hash = (id: string) => createHash("sha256").update(fs.readFileSync(file(id))).digest("hex");
  const sources = ["Assets/Bad.hlsl", "Assets/S.shader"].map((id) => ({ file: id, sha256: hash(id) }));
  const told = (...list: Partial<CompileMessage>[]) => ({
    sources,
    messages: list.map((message): CompileMessage => ({
      shader: "Assets/S.shader", file: "Assets/Bad.hlsl", line: 4, severity: "Error", message: "undeclared identifier 'missing'", details: DETAILS, platforms: ["D3D12"], ...message,
    })),
  });
  const tell = (...list: Partial<CompileMessage>[]) => messages.update(project.root, files, told(...list));
  const shown = (id: string, text: string | null = null, own: Diagnostic[] = []) => messages.merged(uri(id), own, text);
  return { project, files, messages, changed, log, file, uri, told, tell, shown };
}

test("a message is shown at the name it quotes, once for all shaders that have it", async (t) => {
  const { changed, uri, tell, shown } = compiler(t);
  await tell({}, { shader: "Assets/Other.shader", details: "", platforms: [] });
  assert.deepEqual(changed, [[uri("Assets/Bad.hlsl")]]);
  assert.deepEqual(shown("Assets/Bad.hlsl"), [{
    range: { start: { line: 3, character: 11 }, end: { line: 3, character: 18 } },
    severity: DiagnosticSeverity.Error,
    source: "unity",
    message: `undeclared identifier 'missing'\nAssets/S.shader ${DETAILS} (D3D12)\nAssets/Other.shader`,
  }]);
  assert.deepEqual(shown("Assets/S.shader"), []);
  // The same told again changes nothing.
  await tell({}, { shader: "Assets/Other.shader", details: "", platforms: [] });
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
  const { project, files, messages, file, uri, told, changed, shown } = compiler(t);
  const before = told({});
  await messages.update(project.root, files, before);
  assert.equal(messages.concerns(before, "Assets/Bad.hlsl"), true);
  assert.equal(messages.concerns(before, "Assets/Else.hlsl"), false);
  writeFile(file("Assets/Bad.hlsl"), HEADER.join("\n").replace("missing", "Shared"));
  await messages.update(project.root, files, before);
  assert.deepEqual(shown("Assets/Bad.hlsl"), []);
  assert.deepEqual(changed.at(-1), [uri("Assets/Bad.hlsl")]);
});

test("the messages go when the editor does", async (t) => {
  const { project, files, messages, uri, changed, tell, shown } = compiler(t);
  await tell({});
  await messages.update(project.root, files, null);
  assert.deepEqual(shown("Assets/Bad.hlsl"), []);
  assert.deepEqual(changed, [[uri("Assets/Bad.hlsl")], [uri("Assets/Bad.hlsl")]]);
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
  const messages = new UnityMessages(process.platform, { changed: () => undefined, log: (line) => assert.fail(line) });
  await messages.update(project.root, new ProjectFiles(project, process.platform), {
    sources: [], messages: [{ shader: "Assets/S.shader", file: `Packages/com.example.kept/${name}`, line: 1, severity: "Warning", message: "w", details: "", platforms: [] }],
  });
  assert.deepEqual(messages.merged(import.meta.url, [], null), []);
});
