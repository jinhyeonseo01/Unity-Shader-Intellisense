// The text a hover shows for a name, by the language of the page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { hoverDescription } from "../src/scripts/shader-ide/bootstrap/hover-descriptions";
import type { CoreHover } from "../src/scripts/shader-ide/bootstrap/index-v6-bridge";
import KOREAN_BUILTINS from "@clerin/shader-engine/data/builtin-descriptions.ko.json" with { type: "json" };
import SYMBOLS from "@clerin/shader-engine/data/symbol-descriptions.json" with { type: "json" };
import KOREAN_SYMBOLS from "@clerin/shader-engine/data/symbol-descriptions.ko.json" with { type: "json" };

const hoverOf = (kind: string, name: string, fileId: string | null, more: Partial<CoreHover> = {}): CoreHover => ({
  name, kind, title: name, titleTypes: [], location: fileId ? { fileId, line: 1, col: 1, length: name.length } : null, ...more,
});
const unitys = "Packages/com.unity.render-pipelines.core/ShaderLibrary/SpaceTransforms.hlsl";

test("a hover describes HLSL's and Unity's names in the page's language, else in English", async () => {
  const saturate = hoverOf("function", "saturate", null, { doc: "What the analyzer says", describedAs: "saturate" });
  assert.deepEqual(await hoverDescription(saturate, "ko"), { description: KOREAN_BUILTINS.saturate, comment: null });
  assert.deepEqual(await hoverDescription(saturate, "de"), { description: "What the analyzer says", comment: null });
  const transform = hoverOf("function", "TransformObjectToHClip", unitys, { global: true });
  assert.deepEqual(await hoverDescription(transform, "ko"), { description: KOREAN_SYMBOLS.TransformObjectToHClip, comment: null });
  assert.deepEqual(await hoverDescription(transform, "de"), { description: SYMBOLS.TransformObjectToHClip, comment: null });
});

test("a comment in the source is shown with the description, and another declaration of the name gets no description", async () => {
  const name = "TransformObjectToHClip";
  assert.deepEqual(await hoverDescription(hoverOf("function", name, unitys, { global: true, doc: "Its comment" }), "ko"), { description: KOREAN_SYMBOLS[name], comment: "Its comment" });
  assert.deepEqual(await hoverDescription(hoverOf("function", name, "Assets/Own.hlsl", { global: true, doc: "Its comment" }), "ko"), { description: null, comment: "Its comment" });
  assert.deepEqual(await hoverDescription(hoverOf("variable", "unity_ObjectToWorld", unitys), "ko"), { description: null, comment: null });
});
