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
  assert.equal(await hoverDescription(saturate, "ko"), KOREAN_BUILTINS.saturate);
  assert.equal(await hoverDescription(saturate, "de"), "What the analyzer says");
  const transform = hoverOf("function", "TransformObjectToHClip", unitys, { global: true });
  assert.equal(await hoverDescription(transform, "ko"), KOREAN_SYMBOLS.TransformObjectToHClip);
  assert.equal(await hoverDescription(transform, "de"), SYMBOLS.TransformObjectToHClip);
});

test("a comment in the source comes first, and another declaration of the name gets no description", async () => {
  const name = "TransformObjectToHClip";
  assert.equal(await hoverDescription(hoverOf("function", name, unitys, { global: true, doc: "Its comment" }), "ko"), "Its comment");
  assert.equal(await hoverDescription(hoverOf("function", name, "Assets/Own.hlsl", { global: true }), "ko"), null);
  assert.equal(await hoverDescription(hoverOf("variable", "unity_ObjectToWorld", unitys), "ko"), null);
});
