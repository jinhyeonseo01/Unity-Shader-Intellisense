import assert from "node:assert/strict";
import { test } from "node:test";
import { conditionDependencies, lineConditions } from "../src/index/line-conditions";
import { SourceFile } from "../src/text/source-file";

const sorted = (names: Iterable<string>) => [...names].sort();

test("a line depends on the conditions around it and on the branches before its own", () => {
  const conditions = lineConditions(new SourceFile("Assets/A.hlsl", [
    "float a;",
    "#if defined(A) && \\",
    "    B",
    "float b;",
    "#elif C // D",
    "float c;",
    "#else",
    "#ifdef E",
    "float e;",
    "#endif",
    "float f;",
    "#endif",
    "float g;",
  ].join("\r\n")));
  const at = (line: number) => sorted(conditions.at(line)).filter((name) => name !== "defined");
  assert.deepEqual(at(1), []);
  assert.deepEqual(at(4), ["A", "B"]);
  assert.deepEqual(at(6), ["A", "B", "C"]);
  assert.deepEqual(at(9), ["A", "B", "C", "E"]);
  assert.deepEqual(at(11), ["A", "B", "C"]);
  assert.deepEqual(at(13), []);
  assert.deepEqual(sorted(conditions.all).filter((name) => name !== "defined"), ["A", "B", "C", "E"]);
});

test("a condition depends on what decides its macros in any file, and on the keywords that raise the shader target", () => {
  const files = [
    ["#if defined(KEYWORD)", "#define SWITCH VALUE", "#endif", "#define UNRELATED OTHER"].join("\n"),
    ["#ifdef GATE", "#undef VALUE", "#pragma multi_compile _ KEYWORD", "#endif"].join("\n"),
  ].map((text, i) => lineConditions(new SourceFile(`Assets/${i}.hlsl`, text)));
  assert.deepEqual(sorted(conditionDependencies(["SWITCH"], files)).filter((name) => name !== "defined"),
    ["GATE", "KEYWORD", "SWITCH", "VALUE"]);
  assert.ok(conditionDependencies(["SHADER_TARGET"], []).size > 1);
});
