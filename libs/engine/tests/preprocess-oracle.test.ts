import { test } from "node:test";
import assert from "node:assert/strict";
import { extractActiveLines } from "../../../tools/oracle/build-preprocess-oracle.mjs";

const shader = "Packages/com.unity.render-pipelines.core/Test.shader";

test("Unity's initial keyword constants do not mark blank source lines as active", () => {
  const output = [
    `#line 1 "${shader}"`,
    "static const int STEREO_INSTANCING_ON = 0;",
    "static const int UNITY_COLORSPACE_GAMMA = 1;",
    "#line 2",
    "",
    "static const int USER_VALUE = 0;",
    "#line 7",
    "float x;",
  ];
  assert.deepEqual([...extractActiveLines(output.join("\r\n")).get(shader)], [3, 7]);
});

test("ordinary source blocks keep user constants and the first line of code", () => {
  const output = [`#line 15 "${shader}"`, "static const int USER_VALUE = 0;", "float y;", "#line 20", "float z;"];
  assert.deepEqual([...extractActiveLines(output.join("\n")).get(shader)], [15, 16, 20]);
});
