// The text that a hover and parameter hints show for a name, by the language of the page.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { NameFacts } from "@clerin/shader-engine/services/described-symbols";
import { nameDescription } from "../src/scripts/shader-ide/bootstrap/name-descriptions";
import KOREAN_BUILTINS from "@clerin/shader-engine/data/builtin-descriptions.ko.json" with { type: "json" };
import SYMBOLS from "@clerin/shader-engine/data/symbol-descriptions.json" with { type: "json" };
import KOREAN_SYMBOLS from "@clerin/shader-engine/data/symbol-descriptions.ko.json" with { type: "json" };

const unitys = "Packages/com.unity.render-pipelines.core/ShaderLibrary/SpaceTransforms.hlsl";

test("HLSL's and Unity's names are described in the page's language, else in English", async () => {
  const saturate: NameFacts = { kind: "function", name: "saturate", doc: "What the analyzer says", describedAs: "saturate" };
  assert.deepEqual(await nameDescription(saturate, null, "ko"), { description: KOREAN_BUILTINS.saturate, comment: null });
  assert.deepEqual(await nameDescription(saturate, null, "de"), { description: "What the analyzer says", comment: null });
  const transform: NameFacts = { kind: "function", name: "TransformObjectToHClip", global: true };
  assert.deepEqual(await nameDescription(transform, unitys, "ko"), { description: KOREAN_SYMBOLS.TransformObjectToHClip, comment: null });
  assert.deepEqual(await nameDescription(transform, unitys, "de"), { description: SYMBOLS.TransformObjectToHClip, comment: null });
});

test("a comment in the source is shown with the description, and another declaration of the name gets no description", async () => {
  const name = "TransformObjectToHClip";
  const commented: NameFacts = { kind: "function", name, global: true, doc: "Its comment" };
  assert.deepEqual(await nameDescription(commented, unitys, "ko"), { description: KOREAN_SYMBOLS[name], comment: "Its comment" });
  assert.deepEqual(await nameDescription(commented, "Assets/Own.hlsl", "ko"), { description: null, comment: "Its comment" });
  assert.deepEqual(await nameDescription({ kind: "variable", name: "unity_ObjectToWorld" }, unitys, "ko"), { description: null, comment: null });
});
