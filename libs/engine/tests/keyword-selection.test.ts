// Keyword toggles: one option per keyword group.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createKeywordCatalog, toggleKeyword } from "../../src/analysis-core/profile/keyword-selection";

const catalog = createKeywordCatalog([
  ["_DBUFFER_MRT1", ["multi_compile_fragment"], 8, ["_DBUFFER_MRT2", "_DBUFFER_MRT3"]],
  ["_DBUFFER_MRT2", ["multi_compile_fragment"], 8, ["_DBUFFER_MRT1", "_DBUFFER_MRT3"]],
  ["_DBUFFER_MRT3", ["multi_compile_fragment"], 8, ["_DBUFFER_MRT1", "_DBUFFER_MRT2"]],
  ["LIGHTMAP_ON", ["multi_compile"], 10, []],
]);

test("enabling a keyword turns off the other options of its group", () => {
  const on = toggleKeyword(["_DBUFFER_MRT1", "LIGHTMAP_ON"], "_DBUFFER_MRT3", catalog);
  assert.deepEqual([...on].sort(), ["LIGHTMAP_ON", "_DBUFFER_MRT3"]);
  const off = toggleKeyword(on, "_DBUFFER_MRT3", catalog);
  assert.deepEqual([...off], ["LIGHTMAP_ON"]);
  // unknown keywords (custom) toggle freely
  assert.deepEqual([...toggleKeyword([], "MY_KEYWORD", catalog)], ["MY_KEYWORD"]);
  assert.deepEqual([...toggleKeyword(["_DBUFFER_MRT1"], "_DBUFFER_MRT2", null)].sort(), ["_DBUFFER_MRT1", "_DBUFFER_MRT2"]);
});

