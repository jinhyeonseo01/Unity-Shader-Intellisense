import { test } from "node:test";
import assert from "node:assert/strict";
import { docCommentAbove } from "../src/text/doc-comment";

const lineOf = (text: string, needle: string) => text.slice(0, text.indexOf(needle)).split("\n").length;

test("doc comment: `//` lines right above, markers and rule lines dropped", () => {
  const text = [
    "// ----------------------------",
    "// Mixes the fog color in.",
    "//   fogFactor: from ComputeFogFactor",
    "/// third-slash style too",
    "half3 MixFog(half3 c, half f);",
  ].join("\n");
  assert.equal(docCommentAbove(text, lineOf(text, "half3 MixFog")), "Mixes the fog color in.\n  fogFactor: from ComputeFogFactor\nthird-slash style too");
});

test("doc comment: a block comment ending on the line above", () => {
  const text = "/*\n * Packs a normal.\n * Two lines.\n */\nfloat2 Pack(float3 n);";
  assert.equal(docCommentAbove(text, 5), "Packs a normal.\nTwo lines.");
  assert.equal(docCommentAbove("/* one line */\nfloat F();", 2), "one line");
});

test("doc comment: nothing across a blank line, code, a directive, or at the top", () => {
  assert.equal(docCommentAbove("// banner\n\nfloat F();", 3), null);
  assert.equal(docCommentAbove("///////////////\n//  Lighting //\n///////////////\nfloat F();", 4), null);
  assert.equal(docCommentAbove("float x; // trailing\nfloat F();", 2), null);
  assert.equal(docCommentAbove("// about the branch\n#if defined(X)\nfloat F();", 3), null);
  assert.equal(docCommentAbove("float F();", 1), null);
  assert.equal(docCommentAbove("// ======\nfloat F();", 2), null);
});
