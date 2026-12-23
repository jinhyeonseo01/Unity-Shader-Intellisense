import assert from "node:assert/strict";
import { test } from "node:test";
import { TextDocument } from "vscode-languageserver-textdocument";
import { colorPresentations, documentColors } from "../src/features/colors";

const TEXT = ['Shader "Test/Colors"', "{", "    Properties", "    {",
  '        _Tint ("Tint (main)", Color) = (1, 0.5, 0, 0.25) // (0, 0, 0, 0)',
  '        _Rim ("Rim", Color) = ( 0,1,0 )',
  '        [HDR] _Glow ("Glow", Color) = (1, 1, 1, 1)',
  '        _Bright ("Bright", Color) = (2, 1, 1, 1)',
  '        _Offset ("Offset", Vector) = (1, 0, 0, 0)',
  '        _Bad ("Bad", Color) = (1, 0', "    }", "}"].join("\r\n");

test("the Color defaults a picker can show are colors, before any pass compiles", () => {
  const document = TextDocument.create("file:///Colors.shader", "shaderlab", 1, TEXT);
  const found = documentColors(document);
  assert.deepEqual(found.map(({ range, color }) => [document.getText(range), Object.values(color)]), [
    ["(1, 0.5, 0, 0.25)", [1, 0.5, 0, 0.25]],
    ["( 0,1,0 )", [0, 1, 0, 1]],
  ]);
  const label = (at: number, alpha: number) => colorPresentations(document, { red: 1 / 3, green: 0, blue: 1, alpha }, found[at].range).map((shown) => shown.label);
  assert.deepEqual(label(0, 1), ["(0.333, 0, 1, 1)"]);
  // One without an alpha gets it only when it is not opaque.
  assert.deepEqual(label(1, 1), ["(0.333, 0, 1)"]);
  assert.deepEqual(label(1, 0.5), ["(0.333, 0, 1, 0.5)"]);
  assert.deepEqual(documentColors(TextDocument.create("file:///Colors.hlsl", "hlsl", 1, TEXT)), []);
});
