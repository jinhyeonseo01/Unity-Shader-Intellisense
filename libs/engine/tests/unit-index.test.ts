import assert from "node:assert/strict";
import { test } from "node:test";
import { collectStaticIncludes, hasUnmodeledIncludes } from "../src/index/static-includes";
import { collectUnitDeclarations, collectUnitFileIndex } from "../src/index/unit-index";
import { createIncludeResolver } from "../src/preprocess/include-resolver";
import { macroDeclarationTable, scanMacroDeclarations, scanMacroDeclarationsCooperatively } from "../src/profile/macro-declarations";
import type { ProjectHost } from "../src/project/project-host";
import { ROLE_CODE } from "../src/services/file-view";
import { SourceFile } from "../src/text/source-file";
import { WorkspaceAnalyzer } from "../src/unit/workspace-analyzer";

test("interactive macro scans preserve cross-file declarations and discard cancelled batches", async () => {
  const files = Array.from({ length: 64 }, (_, i) => new SourceFile(i + ".hlsl",
    i === 0 ? "#define FIRST 1\n#pragma shader_feature _ SECOND" : "#if FIRST && SECOND\n#endif"));
  const expected = scanMacroDeclarations(files);
  assert.deepEqual(expected.map(({ name }) => name), ["FIRST", "SECOND"]);
  let pauses = 0;
  const pause = async () => { pauses++; };
  assert.deepEqual(await scanMacroDeclarationsCooperatively(files, pause, () => false), expected);
  assert.ok(pauses > 0);
  pauses = 0;
  assert.equal(await scanMacroDeclarationsCooperatively(files, pause, () => pauses > 0), null);
  assert.equal(pauses, 1);
});

test("index projection accepts a project's live unit and retains inactive include candidates", async () => {
  const file = new SourceFile("Assets/Main.hlsl", [
    '#include "Value.hlsl"',
    "#if defined(EXTERNAL_SWITCH)",
    "#include_with_pragmas <Missing.hlsl>",
    "#endif",
    "float Entry() { return ReadValue(); }",
    '#include "include"',
  ].join("\r\n"));
  const header = new SourceFile("Assets/Value.hlsl", "float ReadValue() { return 1; }");
  const external = new SourceFile("Assets/Options.hlsl", "#define EXTERNAL_SWITCH 1");
  const sources = new Map([file, header, external].map((source) => [source.fileId, source]));
  const host: ProjectHost = {
    exists: (fileId) => sources.has(fileId),
    fetchSource: async (fileId) => sources.get(fileId)?.text ?? null,
  };
  const analyzer = new WorkspaceAnalyzer({
    ...host,
    declarations: () => macroDeclarationTable(scanMacroDeclarations([file, external])),
  });
  const analyzed = await analyzer.analyze(file.fileId);
  assert.ok(analyzed);
  const index = collectUnitFileIndex(analyzed.services, file, (fileId) => sources.get(fileId) ?? null, true);
  const headerIndex = collectUnitFileIndex(analyzed.services, header, (fileId) => sources.get(fileId) ?? null, true);
  const declared = headerIndex.symbols.find(([, , symbol]) => symbol[2] === "ReadValue");
  assert.ok(declared);
  assert.ok(index.occurrences.some(([, , line, , , symbolId, role]) =>
    line === 5 && symbolId === declared[1] && role === ROLE_CODE.call));
  const off = index.macroOccurrences.find((occurrence) => occurrence.role === ROLE_CODE.off);
  assert.equal(off?.external?.[0], external.fileId);
  assert.equal(off?.external?.[3][2], "EXTERNAL_SWITCH");
  assert.deepEqual(index.inactive, [[3, 3]]);
  assert.deepEqual(collectStaticIncludes(file, createIncludeResolver(host)), [
    { line: 1, col: 11, literal: "Value.hlsl", targetFileId: header.fileId, angled: false, withPragmas: false },
    { line: 3, col: 24, literal: "Missing.hlsl", targetFileId: null, angled: true, withPragmas: true },
    { line: 6, col: 11, literal: "include", targetFileId: null, angled: false, withPragmas: false },
  ]);
});

test("the literal graph marks macro includes and spliced directives as unknown", () => {
  const literal = new SourceFile("Main.hlsl", '#include "Lib.hlsl"\n');
  const macro = new SourceFile("Main.hlsl", '#define PATH "Lib.hlsl"\n#include PATH\n');
  const spliced = new SourceFile("Main.hlsl", '#include \\\n "Lib.hlsl"\n');
  const resolve = (name: string) => name;
  assert.equal(hasUnmodeledIncludes(literal, collectStaticIncludes(literal, resolve)), false);
  assert.equal(hasUnmodeledIncludes(macro, collectStaticIncludes(macro, resolve)), true);
  assert.equal(hasUnmodeledIncludes(spliced, collectStaticIncludes(spliced, resolve)), true);
});

test("project declaration rows keep the web index's spelling and omit locals and references", async () => {
  const file = new SourceFile("Assets/Main.hlsl", [
    "#define DECLARE(name) float name;",
    "DECLARE(MacroWritten)",
    "float Entry() { float local = MacroWritten; return local; }",
  ].join("\n"));
  const analyzer = new WorkspaceAnalyzer({ exists: (id) => id === file.fileId,
    fetchSource: async (id) => id === file.fileId ? file.text : null });
  const analyzed = await analyzer.analyze(file.fileId);
  assert.ok(analyzed);
  const full = collectUnitFileIndex(analyzed.services, file, () => null, true);
  const names = collectUnitDeclarations(analyzed.services).get(file.fileId);
  assert.ok(full.symbols.some(([, , row]) => row[2] === "local"));
  assert.ok(full.occurrences.length > names!.length);
  assert.deepEqual(names, [
    { fileId: file.fileId, name: "MacroWritten", kind: "variable", line: 2, col: 9, length: 12, title: "float MacroWritten" },
    { fileId: file.fileId, name: "Entry", kind: "function", line: 3, col: 7, length: 5, title: "float Entry()" },
    { fileId: file.fileId, name: "DECLARE", kind: "macro", line: 1, col: 9, length: 7, title: "#define DECLARE(...)" },
  ]);
});
