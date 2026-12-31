import assert from "node:assert/strict";
import { test } from "node:test";
import { TextDocument } from "vscode-languageserver-textdocument";
import { documentFormatting } from "../src/features/formatting";

const options = { tabSize: 4, insertSpaces: true };
const open = (text: string, name = "A.hlsl") => TextDocument.create(`file:///c:/Some%20folder/${name}`, "hlsl", 1, text);

test("a document is formatted with its own line breaks, whole or only the lines selected", () => {
  const document = open("void f()\r\n{\r\na=1;\r\nb=2;   \r\n\r\n\r\nc=3;\r\n}");
  assert.equal(TextDocument.applyEdits(document, documentFormatting(document, options, 1)), "void f()\r\n{\r\n    a = 1;\r\n    b = 2;\r\n\r\n    c = 3;\r\n}\r\n");
  const lines = (line: number, endLine: number, endCharacter: number) =>
    TextDocument.applyEdits(document, documentFormatting(document, options, 1, { start: { line, character: 2 }, end: { line: endLine, character: endCharacter } }));
  assert.equal(lines(2, 3, 0), "void f()\r\n{\r\n    a = 1;\r\nb=2;   \r\n\r\n\r\nc=3;\r\n}");
  assert.equal(lines(3, 6, 1), "void f()\r\n{\r\na=1;\r\n    b = 2;\r\n\r\n    c = 3;\r\n}");
});

test("only shader files are formatted", () => {
  assert.deepEqual(documentFormatting(open("void F(){a=1;}", "A.cs"), options, 1), []);
  assert.deepEqual(documentFormatting(undefined, options, 1), []);
});
