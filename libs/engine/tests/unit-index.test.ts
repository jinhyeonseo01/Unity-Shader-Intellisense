import assert from "node:assert/strict";
import { test } from "node:test";
import { collectStaticIncludes, hasUnmodeledIncludes } from "../src/index/static-includes";
import { collectUnitFileIndex } from "../src/index/unit-index";
import { createIncludeResolver } from "../src/preprocess/include-resolver";
import { macroDeclarationTable, scanMacroDeclarations } from "../src/profile/macro-declarations";
import type { ProjectHost } from "../src/project/project-host";
import { ROLE_CODE } from "../src/services/file-view";
import { SourceFile } from "../src/text/source-file";
import { WorkspaceAnalyzer } from "../src/unit/workspace-analyzer";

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
    { line: 1, col: 11, literal: "Value.hlsl", targetFileId: header.fileId, withPragmas: false },
    { line: 3, col: 24, literal: "Missing.hlsl", targetFileId: null, withPragmas: true },
    { line: 6, col: 11, literal: "include", targetFileId: null, withPragmas: false },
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
