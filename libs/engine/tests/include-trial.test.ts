import assert from "node:assert/strict";
import { test } from "node:test";
import { includeEditSite } from "../src/language-service/include-trial";
import { SourceFile } from "../src/text/source-file";

test("automatic includes stay outside a conditional and inside the cursor's own program", () => {
  const file = new SourceFile("Assets/Example.shader", [
    'Shader "Test/Example" { SubShader {',
    "HLSLINCLUDE", "float Shared() { return Missing(); }", "ENDHLSL",
    "Pass {", "HLSLPROGRAM",
    '#include "Core.hlsl"',
    "#if ON", '#include "Conditional.hlsl"', "#endif",
    "float Value() { return Missing(); }", "ENDHLSL", "}", "} }",
  ].join("\n"));
  const site = (line: number) => includeEditSite(file, { line, col: file.lineText(line).indexOf("Missing") + 8 });
  assert.equal(site(3), null);
  const own = site(11);
  assert.deepEqual(own?.pass, { subShader: 0, pass: 0 });
  assert.deepEqual(file.positionOf(own!.insert), { line: 8, col: 1 });
});
